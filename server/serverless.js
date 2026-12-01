/**
 * Entrada para funciones serverless (Stormkit Cloud).
 * Stormkit llama a `default(req, res)`; la petición se reinyecta en la app
 * de Express con `light-my-request` (mismo patrón que la tienda de cuentos).
 */
const inject = require("light-my-request");
const app = require("./app");
const db = require("./lib/db");

let ready = null;

function init() {
  if (!ready) {
    ready = db.ensureSchema().catch((error) => {
      // Sin base de datos (enlaces fijos de pago), la tienda sigue:
      // los productos y el checkout no necesitan guardar pedidos.
      if (db.usePostgres()) { ready = null; throw error; }
      console.warn("Sin base de datos local, sigo sin guardar pedidos:", error.message);
    });
  }
  return ready;
}

async function readBody(req) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;
  if (req.body) {
    if (typeof req.body === "string") return Buffer.from(req.body);
    if (Buffer.isBuffer(req.body)) return req.body;
    return Buffer.from(JSON.stringify(req.body));
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

module.exports = async function handler(req, res) {
  try {
    await init();
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "La tienda no pudo iniciarse. Revisa DATABASE_URL." }));
    return;
  }
  let url = req.url || "/";
  if (!url.startsWith("/api")) url = `/api${url.startsWith("/") ? "" : "/"}${url}`;
  const headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v !== undefined) headers[k] = v;
  }
  const response = await inject(app, {
    method: req.method || "GET",
    url,
    headers,
    payload: await readBody(req),
    remoteAddress: "127.0.0.1",
  });
  for (const [name, value] of Object.entries(response.headers || {})) {
    if (value === undefined || name.toLowerCase() === "content-length") continue;
    res.setHeader(name, value);
  }
  res.writeHead(response.statusCode);
  res.end(response.rawPayload);
};

// Stormkit llama a `default(req, res)` en la tienda de cuentos (export
// default); aquí se exporta el handler de las dos formas, para que el
// cargador de funciones lo encuentre sea cual sea la forma que busque.
module.exports.default = module.exports;
