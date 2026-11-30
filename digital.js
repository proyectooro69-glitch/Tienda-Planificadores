/**
 * Venta digital: claves de descarga y estado público del pedido.
 * Portado de la tienda de cuentos (lib/digital.ts).
 *
 * El enlace de descarga es `/api/descargar/<token>`; el token es un UUID que
 * solo existe cuando el pedido digital está pagado. La URL del ZIP del cliente
 * (digitalFileUrl) nunca se expone en el catálogo público: la descarga
 * redirige a ella tras comprobar el token y el pago.
 */
const { randomUUID } = require("node:crypto");
const db = require("./db");

function storeBaseUrl() {
  return (process.env.STORE_URL || "").trim().replace(/\/+$/, "");
}

function downloadUrlFor(token) {
  const base = storeBaseUrl();
  return base ? `${base}/api/descargar/${token}` : `/api/descargar/${token}`;
}

/**
 * Genera la clave de descarga de un pedido digital pagado. Idempotente: si ya
 * existe, la devuelve. Devuelve null si el pedido no existe o no está pagado.
 */
async function generateDownloadToken(orderId) {
  const order = await db.getOrder(orderId);
  if (!order || order.paymentStatus !== "paid") return null;
  if (order.downloadToken) return order.downloadToken;
  return db.ensureDownloadToken(orderId);
}

/** Marca el pedido como pagado y genera su clave de descarga. */
async function handlePaymentConfirmed(orderId) {
  const order = await db.getOrder(orderId);
  if (!order) return null;
  await db.markPaid(orderId);
  return generateDownloadToken(orderId);
}

/**
 * Estado público de un pedido: solo el estado del pago y, si es digital y está
 * pagado, su enlace de descarga. No revela datos personales.
 */
async function getOrderStatus(orderId) {
  const order = await db.getOrder(orderId);
  if (!order) return null;
  const status = {
    id: order.id,
    productTitle: order.productTitle,
    paymentStatus: order.paymentStatus,
    isDigital: true,
  };
  if (order.paymentStatus === "paid" && order.downloadToken) {
    status.downloadUrl = downloadUrlFor(order.downloadToken);
  }
  return status;
}

module.exports = {
  storeBaseUrl,
  downloadUrlFor,
  generateDownloadToken,
  handlePaymentConfirmed,
  getOrderStatus,
  randomUUID,
};
