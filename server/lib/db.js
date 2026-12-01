/**
 * Base de datos de pedidos.
 *
 * En producción usa Postgres (DATABASE_URL, Neon o Supabase).
 * Sin DATABASE_URL (pruebas en local) usa un archivo JSON local
 * (data/orders.json, que NO se sube a GitHub) con la misma forma.
 * Así la tienda se puede probar en el ordenador sin base de datos.
 */
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const JSON_PATH = path.join(__dirname, "..", "..", "data", "orders.json");

let pool = null;
function usePostgres() {
  return Boolean((process.env.DATABASE_URL || "").trim());
}

function getPool() {
  if (pool) return pool;
  // Se carga solo si hace falta, para que el modo local no necesite `pg`.
  const { Pool } = require("pg");
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    ssl: { rejectUnauthorized: false },
  });
  return pool;
}

async function ensureSchema() {
  if (!usePostgres()) {
    try {
      fs.mkdirSync(path.dirname(JSON_PATH), { recursive: true });
      if (!fs.existsSync(JSON_PATH)) fs.writeFileSync(JSON_PATH, "[]");
    } catch {
      // En serverless el disco puede ser de solo lectura: sigo sin archivo local.
    }
    return;
  }
  await getPool().query(`
    CREATE TABLE IF NOT EXISTS orders (
      id text PRIMARY KEY,
      product_id text NOT NULL,
      product_title text NOT NULL,
      currency text NOT NULL,
      amount_cents integer NOT NULL,
      full_name text NOT NULL,
      email text NOT NULL,
      payment_status text NOT NULL DEFAULT 'pending',
      download_token text,
      downloaded_at timestamptz,
      paid_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

function readJson() {
  try {
    return JSON.parse(fs.readFileSync(JSON_PATH, "utf8"));
  } catch {
    return [];
  }
}
function writeJson(rows) {
  fs.mkdirSync(path.dirname(JSON_PATH), { recursive: true });
  fs.writeFileSync(JSON_PATH, JSON.stringify(rows, null, 2));
}

function rowToOrder(row) {
  return {
    id: row.id,
    productId: row.product_id,
    productTitle: row.product_title,
    currency: row.currency,
    amountCents: row.amount_cents,
    fullName: row.full_name,
    email: row.email,
    paymentStatus: row.payment_status,
    downloadToken: row.download_token || null,
    downloadedAt: row.downloaded_at ? new Date(row.downloaded_at).toISOString() : null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

async function createOrder({ productId, productTitle, currency, amountCents, fullName, email }) {
  const id = randomUUID();
  if (!usePostgres()) {
    const rows = readJson();
    rows.push({
      id,
      product_id: productId,
      product_title: productTitle,
      currency,
      amount_cents: amountCents,
      full_name: fullName,
      email,
      payment_status: "pending",
      download_token: null,
      downloaded_at: null,
      paid_at: null,
      created_at: new Date().toISOString(),
    });
    writeJson(rows);
    return id;
  }
  await getPool().query(
    `INSERT INTO orders (id, product_id, product_title, currency, amount_cents, full_name, email)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, productId, productTitle, currency, amountCents, fullName, email],
  );
  return id;
}

async function getOrder(id) {
  if (!usePostgres()) {
    const row = readJson().find((r) => r.id === id);
    return row ? rowToOrder(row) : null;
  }
  const { rows } = await getPool().query("SELECT * FROM orders WHERE id = $1 LIMIT 1", [id]);
  return rows[0] ? rowToOrder(rows[0]) : null;
}

async function getOrderByToken(token) {
  if (!usePostgres()) {
    const row = readJson().find((r) => r.download_token === token);
    return row ? rowToOrder(row) : null;
  }
  const { rows } = await getPool().query(
    "SELECT * FROM orders WHERE download_token = $1 LIMIT 1",
    [token],
  );
  return rows[0] ? rowToOrder(rows[0]) : null;
}

async function listOrders() {
  if (!usePostgres()) {
    return readJson()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(rowToOrder);
  }
  const { rows } = await getPool().query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200");
  return rows.map(rowToOrder);
}

async function markPaid(id) {
  if (!usePostgres()) {
    const rows = readJson();
    const row = rows.find((r) => r.id === id);
    if (!row) return false;
    row.payment_status = "paid";
    row.paid_at = new Date().toISOString();
    writeJson(rows);
    return true;
  }
  const { rowCount } = await getPool().query(
    "UPDATE orders SET payment_status='paid', paid_at=now() WHERE id=$1",
    [id],
  );
  return rowCount > 0;
}

async function ensureDownloadToken(id) {
  const token = randomUUID();
  if (!usePostgres()) {
    const rows = readJson();
    const row = rows.find((r) => r.id === id);
    if (!row) return null;
    if (row.download_token) return row.download_token;
    row.download_token = token;
    writeJson(rows);
    return token;
  }
  const { rows } = await getPool().query(
    `UPDATE orders SET download_token = COALESCE(download_token, $2)
     WHERE id = $1 RETURNING download_token`,
    [id, token],
  );
  return rows[0] ? rows[0].download_token : null;
}

async function markDownloaded(id) {
  if (!usePostgres()) {
    const rows = readJson();
    const row = rows.find((r) => r.id === id);
    if (row && !row.downloaded_at) {
      row.downloaded_at = new Date().toISOString();
      writeJson(rows);
    }
    return;
  }
  await getPool().query(
    "UPDATE orders SET downloaded_at = COALESCE(downloaded_at, now()) WHERE id=$1",
    [id],
  );
}

module.exports = {
  ensureSchema,
  createOrder,
  getOrder,
  getOrderByToken,
  listOrders,
  markPaid,
  ensureDownloadToken,
  markDownloaded,
  usePostgres,
};
