# Tienda de Planificadores Digitales 2027

Tienda bonita, solo para los 2 planificadores digitales 2027, con pago por
Tropipay y descarga automática del ZIP (PDF + Excel) tras el pago. Reutiliza
el sistema de la tienda de cuentos de Clari (mismo flujo Tropipay, mismo
webhook, misma descarga con clave).

## Productos

| Producto | Precio | ZIP que se descarga |
|---|---|---|
| Planificador Digital 2027 — Europa | 34,99 € | `Planificador-2027-Europa.zip` (PDF en € + Excel en €) |
| Planificador Digital 2027 — Latinoamérica | $34.99 | `Planificador-2027-Latinoamerica.zip` (PDF en $ + Excel en $) |

Cada planificador tiene 468 páginas con enlaces (12 meses, 53 semanas,
365 días), presupuesto mensual y hoja de presupuesto automático (14 hojas,
suma sola). La hoja de Google Sheets es una sola para todas las compradoras:
cada una hace su copia (Archivo > Hacer una copia) antes de usarla; el botón
“Presupuesto automático →” del PDF abre directamente esa pantalla.

## Cómo funciona el pago (lo que ya hace la tienda de cuentos)

1. La compradora elige su versión, pone nombre y correo, y pulsa comprar.
2. La tienda crea un pedido con un número único (UUID) y crea el enlace de
   pago en Tropipay (reference = nº de pedido).
3. La compradora paga en Tropipay. Tropipay avisa solo a la tienda
   (`/api/webhooks/tropipay`) y la tienda comprueba la firma
   (`signatureV3 = sha256(bankOrderCode + clientId + sha1(clientSecret) + originalCurrencyAmount)`).
4. Con la firma válida, el pedido se marca pagado y se genera una clave de
   descarga única (UUID).
5. La compradora vuelve a `/gracias?pedido=<id>`, la página pregunta el
   estado del pedido y, cuando está pagado, muestra el botón de descarga.
6. El botón va a `/api/descargar/<clave>`, que comprueba que el pedido está
   pagado y redirige (302) al ZIP. La dirección del ZIP nunca aparece en el
   catálogo público.
7. Si el aviso de Tropipay no llega, la dueña entra en `/admin`, ve el cobro
   en Tropipay y pulsa **Confirmar pago**: el pedido se marca pagado y la
   descarga se libera a mano.

## Probar en local (sin pagar nada)

```bash
cd tienda-planificadores
npm install
cp .env.example .env
# Deja DATABASE_URL vacío para probar sin base de datos:
# los pedidos se guardan en data/orders.json (no se sube a GitHub).
npm run dev
# Abre http://localhost:3000
```

Sin las claves de Tropipay, el checkout crea el pedido y te dice que el pago
automático no está disponible: entra en `/admin` con la clave de
`SESSION_SECRET` y pulsa **Confirmar pago** para ver la descarga.

## Publicar en Stormkit (resumen)

1. Sube esta carpeta a GitHub (ver `STORMKIT.md` para el paso a paso).
2. En Stormkit: **New app** → conecta tu GitHub y elige este repositorio.
3. **Build command:** `npm run build:stormkit`
4. **Output folder:** `.stormkit` (no `.stormkit/public`: con `.stormkit/public` Stormkit no despliega `.stormkit/api` y todas las rutas `/api/*` dan 404; ver `STORMKIT.md`).
5. En **Environment variables** pon las de `.env.example` (ver `STORMKIT.md`).
6. **Deploy now** y abre tu dirección `…stormkit.dev`.
7. Prueba primero con el sandbox de Tropipay (`TROPIPAY_SERVER=https://sandbox.tropipay.me`),
   con un pago de prueba. Cuando funcione, cambia a
   `https://www.tropipay.com` y vuelve a desplegar.
8. Pon tu dominio en Stormkit (ver `STORMKIT.md`).

## Archivos

- `public/index.html` — la tienda (bonita, para celular y ordenador)
- `public/img/planificador-europa.png` y `planificador-latinoamerica.png` — mockups
- `public/libros/*.zip` — los ZIP que se descargan (PDF + Excel)
- `server/app.js` — la app Express (catálogo, checkout, estado, descarga, webhooks, admin)
- `server/lib/tropipay.js` — Tropipay API v3 (token, enlace de pago, firma)
- `server/lib/digital.js` — claves de descarga y estado del pedido
- `server/lib/db.js` — pedidos en Postgres (o en local, `data/orders.json`)
- `server/lib/products.js` — los 2 productos fijos
- `server/serverless.js` — entrada para funciones serverless (Stormkit)
- `scripts/build-stormkit.mjs` — prepara `.stormkit/` para desplegar
