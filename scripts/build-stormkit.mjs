// Prepara la tienda para Stormkit Cloud:
//   .stormkit/public → la tienda (archivos estáticos, con los ZIP y las imágenes)
//   .stormkit/api    → el servidor, como funciones serverless (una por ruta)
// Uso: npm run build:stormkit
// (Mismo patrón que la tienda de cuentos de Clari.)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, ".stormkit");
const apiOut = path.join(out, "api");
const { build } = createRequire(path.join(root, "package.json"))("esbuild");

rmSync(out, { recursive: true, force: true });
mkdirSync(apiOut, { recursive: true });

// 1) Frontend: ya es estático, solo se copia.
console.log("→ Copiando la tienda (frontend)…");
cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });

// 2) Servidor: un único paquete (_app.js; el "_" hace que Stormkit no lo trate como ruta).
console.log("→ Empaquetando el servidor (API)…");
await build({
  entryPoints: [path.join(root, "server", "serverless.js")],
  outfile: path.join(apiOut, "_app.js"),
  platform: "node",
  target: "node20",
  format: "cjs",
  bundle: true,
  logLevel: "warning",
  external: ["pg-native", "*.node"],
  banner: { js: 'process.env.NODE_ENV = process.env.NODE_ENV || "production";' },
});

// 3) Rutas de la API como funciones serverless.
const routes = [
  "/products",
  "/health",
  "/checkout",
  "/orders/[id]",
  "/descargar/[token]",
  "/webhooks/tropipay",
  "/webhooks/payment-confirmed",
  "/admin/orders",
  "/admin/orders/[id]/confirm",
];
for (const route of routes) {
  const segments = route.split("/").filter(Boolean);
  const dir = path.join(apiOut, ...segments);
  mkdirSync(dir, { recursive: true });
  const rel = path.relative(dir, path.join(apiOut, "_app.js")).split(path.sep).join("/");
  // El handler se exporta como module.exports y como .default (la tienda
  // de cuentos usa `export default`); la ruta reexporta ambas formas.
  writeFileSync(path.join(dir, "index.js"), `const h = require(${JSON.stringify(rel)});\nmodule.exports = h;\nmodule.exports.default = h;\n`);
}
console.log(`✔ Listo: ${routes.length} rutas de API + frontend en .stormkit/`);
console.log("  Recuerda: en Stormkit, pon Output folder = .stormkit (no .stormkit/public, o la API no se despliega) y las variables de entorno de .env.example.");
