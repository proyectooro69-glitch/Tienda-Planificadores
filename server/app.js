/**
 * Tienda de planificadores — app Express.
 * Reutiliza el flujo de la tienda de cuentos de Clari:
 * checkout crea el pedido → Tropipay crea el enlace de pago (reference = nº
 * de pedido) → Tropipay avisa por webhook → se marca pagado y se genera la
 * clave de descarga → /gracias muestra el botón de descarga → /api/descargar
 * redirige al ZIP tras comprobar la clave y el pago.
 */
const express = require("express");
const path = require("node:path");
const { createHash, timingSafeEqual } = require("node:crypto");

const db = require("./lib/db");
const { publicProducts, findProduct } = require("./lib/products");
const {
  tropipayConfig,
  createPaymentCard,
  verifyPaymentNotification,
  isPaymentSuccessful,
} = require("./lib/tropipay");
const {
  storeBaseUrl,
  downloadUrlFor,
  handlePaymentConfirmed,
  getOrderStatus,
} = require("./lib/digital");

const app = express();
app.use(express.json({ limit: "256kb" }));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

// ---------------------------------------------------------------- catálogo
app.get("/api/products", (_req, res) => {
  res.json({ products: publicProducts() });
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    tropipayConfigured: Boolean(tropipayConfig()),
    database: db.usePostgres() ? "postgres" : "local",
  });
});

// ---------------------------------------------------------------- checkout
app.post("/api/checkout", async (req, res) => {
  try {
    const { productId, fullName, email } = req.body || {};
    const product = findProduct(productId);
    if (!product) return res.status(404).json({ error: "No encontramos ese planificador." });
    if (!fullName || String(fullName).trim().length < 2) {
      return res.status(400).json({ error: "Escribe tu nombre." });
    }
    if (!validEmail(email)) {
      return res.status(400).json({ error: "Escribe un correo válido. Ahí te llegará la descarga." });
    }

    if (product.paymentLink) { return res.status(201).json({ redirectUrl: product.paymentLink }); }

    const orderId = await db.createOrder({
      productId: product.id,
      productTitle: product.title,
      currency: product.currency,
      amountCents: product.amountCents,
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
    });

    // Producto digital con Tropipay configurado: la tienda crea el enlace de
    // pago en Tropipay (reference = nº de pedido). Sin Tropipay, el pedido
    // queda pendiente y se confirma a mano desde /admin.
    const config = tropipayConfig();
    const storeUrl = storeBaseUrl();
    let redirectUrl = null;
    if (config && storeUrl) {
      try {
        redirectUrl = await createPaymentCard(config, {
          orderId,
          bookTitle: product.title,
          amountCents: product.amountCents,
          currency: product.currency,
          customerName: String(fullName).trim(),
          customerEmail: String(email).trim().toLowerCase(),
          storeUrl,
        });
      } catch (error) {
        console.warn({ orderId }, "No se pudo crear el enlace de Tropipay");
        redirectUrl = null;
      }
    }
    if (!redirectUrl) {
      // Sin pago automático disponible: el pedido existe y la dueña lo
      // confirma a mano en /admin → Pedidos → Confirmar pago.
      return res.status(201).json({
        orderId,
        redirectUrl: null,
        message:
          "Pedido creado. El pago automático no está disponible ahora mismo: la tienda lo confirmará a mano y te enviará la descarga por correo.",
      });
    }
    return res.status(201).json({ orderId, redirectUrl });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "No se pudo crear el pedido. Inténtalo de nuevo." });
  }
});

// ---------------------------------------------------------------- estado
app.get("/api/orders/:id", async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) return res.status(400).json({ error: "Pedido no válido." });
  const status = await getOrderStatus(id);
  if (!status) return res.status(404).json({ error: "No encontramos ese pedido." });
  return res.json(status);
});

// ---------------------------------------------------------------- descarga
app.get("/api/descargar/:token", async (req, res) => {
  const token = req.params.token;
  if (!UUID_RE.test(token)) return res.status(404).json({ error: "Descarga no disponible." });
  const order = await db.getOrderByToken(token);
  if (!order || order.paymentStatus !== "paid") {
    return res.status(404).json({ error: "Descarga no disponible." });
  }
  const product = findProduct(order.productId);
  if (!product) return res.status(404).json({ error: "Descarga no disponible." });
  await db.markDownloaded(order.id);
  // La URL del ZIP nunca se muestra en el catálogo: solo se llega a ella
  // con una clave válida y un pedido pagado.
  return res.redirect(302, product.digitalFileUrl);
});

// ---------------------------------------------------------------- webhooks
const SUCCESS_STATES = new Set([
  "paid", "completed", "complete", "success", "succeeded", "successful", "ok",
  "approved", "charged", "captured", "confirmed", "settled",
]);

/**
 * Tropipay (enlaces de pago creados por la tienda): aviso a `urlNotification`.
 *   POST /api/webhooks/tropipay
 *   Cuerpo: { status: "OK" | "KO", data: { reference, bankOrderCode,
 *     originalCurrencyAmount, signaturev3, ... } }
 * La firma se verifica con signatureV3 = sha256(bankOrderCode + clientId
 * + sha1(clientSecret) + originalCurrencyAmount). Sin firma válida: 401.
 * Con firma válida se responde siempre 200 para que Tropipay no reintente.
 */
app.post("/api/webhooks/tropipay", async (req, res) => {
  const config = tropipayConfig();
  if (!config) return res.status(503).json({ error: "Tropipay no está configurado." });
  if (!verifyPaymentNotification(req.body, config)) {
    console.warn("Aviso de Tropipay con firma no válida");
    return res.status(401).json({ error: "Firma no válida." });
  }
  if (!isPaymentSuccessful(req.body)) {
    return res.json({ received: true, ignored: "pago no completado" });
  }
  const data =
    req.body && typeof req.body === "object" && req.body.data && typeof req.body.data === "object"
      ? req.body.data
      : req.body;
  const reference = typeof data.reference === "string" ? data.reference : "";
  const result = await handlePaymentConfirmed(reference);
  if (!result) console.warn("Aviso de Tropipay con un pedido desconocido");
  return res.json({ received: true });
});

/**
 * Confirmación de pago GENÉRICA (respaldo): sirve para cualquier proveedor.
 *   POST /api/webhooks/payment-confirmed
 *   Secreto (PAYMENT_WEBHOOK_SECRET) en la cabecera Authorization: Bearer
 *   o x-webhook-secret, o en ?secret=. Cuerpo con orderId, o email + amount.
 */
app.post("/api/webhooks/payment-confirmed", async (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: "PAYMENT_WEBHOOK_SECRET no está configurado." });
  const bearer = (req.header("authorization") || "").replace(/^Bearer\s+/i, "");
  const provided = req.header("x-webhook-secret") || bearer || req.query.secret || "";
  if (!provided || !safeEqual(provided, secret)) {
    return res.status(401).json({ error: "No autorizado." });
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const reference = body.orderId || body.order_id || body.reference || "";
  if (typeof reference === "string" && UUID_RE.test(reference)) {
    await handlePaymentConfirmed(reference);
    return res.json({ received: true });
  }
  const state = String(body.status || body.state || body.payment_status || "").toLowerCase();
  if (state && !SUCCESS_STATES.has(state)) {
    return res.json({ received: true, ignored: "estado no pagado" });
  }
  return res.status(400).json({ error: "Envía orderId del pedido." });
});

// ---------------------------------------------------------------- admin
function adminAuth(req, res, next) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return res.status(503).json({ error: "SESSION_SECRET no está configurado." });
  const provided = req.header("x-admin-secret") || "";
  if (!provided || !safeEqual(provided, secret)) {
    return res.status(401).json({ error: "No autorizado." });
  }
  return next();
}

app.get("/api/admin/orders", adminAuth, async (_req, res) => {
  const orders = await db.listOrders();
  return res.json({ orders });
});

/**
 * Confirmar pago a mano (respaldo cuando el aviso de Tropipay no llega):
 * la dueña ve el cobro en Tropipay y pulsa el botón en Pedidos. El pedido
 * se marca pagado y la descarga se libera.
 */
app.post("/api/admin/orders/:id/confirm", adminAuth, async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) return res.status(400).json({ error: "Pedido no válido." });
  const token = await handlePaymentConfirmed(id);
  if (!token) return res.status(404).json({ error: "Pedido no encontrado." });
  return res.json({ received: true, downloadUrl: downloadUrlFor(token) });
});

// ---------------------------------------------------------------- frontend
const PUBLIC_DIR = path.join(__dirname, "..", "public");
app.use(express.static(PUBLIC_DIR));
// SPA: cualquier ruta que no sea /api sirve el index (tienda, /gracias, /admin).
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

module.exports = app;
