/**
 * Tropipay API v3 (docs: doc.tropipay.com).
 * Portado a JavaScript desde la tienda de cuentos de Clari
 * (artifacts/api-server/src/lib/tropipay.ts) — mismo flujo, mismas fórmulas.
 *
 * Variables de entorno (las pone la dueña en Stormkit; nunca van en el código):
 *   TROPIPAY_CLIENT_ID, TROPIPAY_CLIENT_SECRET — credenciales de la aplicación.
 *   TROPIPAY_SERVER — https://sandbox.tropipay.me (pruebas)
 *     o https://www.tropipay.com (producción).
 *   STORE_URL — dirección pública de la tienda.
 *
 * Flujo automático:
 *   1) La tienda obtiene un token: POST {server}/access/token
 *      { grant_type: "client_credentials", client_id, client_secret }.
 *   2) Crea el enlace de pago: POST {server}/paymentcards con
 *      reference = nº de pedido, urlNotification = <STORE_URL>/api/webhooks/tropipay,
 *      urlSuccess = <STORE_URL>/gracias?pedido=<id>.
 *   3) Tropipay avisa a urlNotification con { status: "OK" | "KO", data } y lo
 *      firma: signatureV3 = sha256(bankOrderCode + clientId + sha1(clientSecret)
 *      + originalCurrencyAmount). La tienda verifica la firma antes de confirmar.
 */
const { createHash, timingSafeEqual } = require("node:crypto");

const TOKEN_TIMEOUT_MS = 8000;
const CARD_TIMEOUT_MS = 8000;

function tropipayConfig() {
  const clientId = (process.env.TROPIPAY_CLIENT_ID || "").trim();
  const clientSecret = (process.env.TROPIPAY_CLIENT_SECRET || "").trim();
  const server = (process.env.TROPIPAY_SERVER || "").trim();
  if (!clientId || !clientSecret || !server) return null;
  return { clientId, clientSecret, server };
}

function tropipayConfigured() {
  return tropipayConfig() !== null;
}

function tropipayApiBase(server) {
  const base = server.trim().replace(/\/+$/, "").replace(/\/api\/v3$/i, "");
  return `${base}/api/v3`;
}

async function postJson(url, body, headers, timeoutMs) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  return { status: response.status, json };
}

async function getAccessToken(config) {
  const { status, json } = await postJson(
    `${tropipayApiBase(config.server)}/access/token`,
    {
      grant_type: "client_credentials",
      client_id: config.clientId,
      client_secret: config.clientSecret,
    },
    {},
    TOKEN_TIMEOUT_MS,
  );
  const token = typeof json.access_token === "string" ? json.access_token : "";
  if (status < 200 || status >= 300 || !token) {
    throw new Error(`Tropipay no dio un token de acceso (HTTP ${status}).`);
  }
  return token;
}

/**
 * Crea un enlace de pago en Tropipay para un pedido. Devuelve la URL corta
 * (shortUrl) que se le muestra al cliente. Lanza un error si Tropipay no lo
 * crea; el llamador decide si usar un enlace manual como respaldo.
 */
async function createPaymentCard(config, input) {
  const token = await getAccessToken(config);
  const storeUrl = input.storeUrl.replace(/\/+$/, "");
  const { status, json } = await postJson(
    `${tropipayApiBase(config.server)}/paymentcards`,
    {
      reference: input.orderId,
      concept: input.bookTitle.slice(0, 100),
      description: `Planificador digital: ${input.bookTitle}`.slice(0, 200),
      amount: input.amountCents,
      currency: input.currency,
      singleUse: true,
      lang: "es",
      urlSuccess: `${storeUrl}/gracias?pedido=${input.orderId}`,
      urlFailed: `${storeUrl}/gracias?pedido=${input.orderId}&pago=fallido`,
      urlNotification: `${storeUrl}/api/webhooks/tropipay`,
      client: null,
    },
    { Authorization: `Bearer ${token}` },
    CARD_TIMEOUT_MS,
  );
  const shortUrl =
    typeof json.shortUrl === "string" && json.shortUrl
      ? json.shortUrl
      : typeof json.paymentUrl === "string" && json.paymentUrl
        ? json.paymentUrl
        : "";
  if (status < 200 || status >= 300 || !shortUrl) {
    // Nunca se registran secretos ni el token: solo el estado HTTP.
    console.warn({ status }, "Tropipay no creó el enlace de pago");
    throw new Error(`Tropipay no creó el enlace de pago (HTTP ${status}).`);
  }
  return shortUrl;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a).trim().toLowerCase(), "utf8");
  const right = Buffer.from(String(b).trim().toLowerCase(), "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Verifica la firma de un aviso de Tropipay a `urlNotification`.
 * signatureV3 = sha256(bankOrderCode + clientId + sha1(clientSecret)
 * + originalCurrencyAmount). Acepta el cuerpo entero ({ status, data }) o solo
 * `data`, y la firma como `signaturev3` o `signatureV3`.
 */
function verifyPaymentNotification(payload, config) {
  if (!payload || typeof payload !== "object") return false;
  const data =
    payload.data && typeof payload.data === "object" ? payload.data : payload;
  const received = data.signaturev3 ?? data.signatureV3;
  if (
    typeof received !== "string" ||
    !received ||
    data.bankOrderCode === undefined ||
    data.originalCurrencyAmount === undefined
  ) {
    return false;
  }
  const secretHash = createHash("sha1").update(config.clientSecret).digest("hex");
  const expected = createHash("sha256")
    .update(
      `${String(data.bankOrderCode)}${config.clientId}${secretHash}${String(data.originalCurrencyAmount)}`,
    )
    .digest("hex");
  return safeEqual(expected, received);
}

/** true cuando el aviso de Tropipay dice que el pedido se pagó ("OK"). */
function isPaymentSuccessful(payload) {
  return Boolean(payload && typeof payload === "object" && payload.status === "OK");
}

module.exports = {
  tropipayConfig,
  tropipayConfigured,
  tropipayApiBase,
  createPaymentCard,
  verifyPaymentNotification,
  isPaymentSuccessful,
};
