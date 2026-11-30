# Publicar la tienda de planificadores en Stormkit (stormkit.dev)

Stormkit Cloud aloja la tienda como **archivos estáticos** (`.stormkit/public`)
y el servidor como **funciones serverless** (`.stormkit/api`, límite de 15 s
por petición). No incluye base de datos en la nube, así que se necesita un
Postgres externo (p. ej. **Neon** o **Supabase**, con plan gratuito sujeto a
sus límites). Es el mismo sistema que la tienda de cuentos de Clari.

> **Versiones:** Node 20 fijo. El `package.json` fija `engines: node 20.x`
> y hay `mise.toml` + `.node-version` con Node 20: sin esto, Stormkit
> instala Node 26 (latest) y el despliegue falla con
> `libatomic.so.1: cannot open shared object file`.

## 1) Base de datos
1. Crea un proyecto Postgres en Neon (o Supabase) y copia la cadena de
   conexión **con pooler**, terminada en `?sslmode=require`.
2. Esa cadena es `DATABASE_URL`. La tienda crea sola la tabla `orders` la
   primera vez que arranca.

## 2) Subir el código a GitHub
1. Crea un repositorio nuevo en GitHub (puede ser privado).
2. Sube esta carpeta `tienda-planificadores/` (todo, menos `.env`, `data/`
   y `node_modules/`, que están en `.gitignore`).
3. **Nunca subas el archivo `.env`**: ahí van las claves de Tropipay.

## 3) Crear la app en Stormkit
1. En Stormkit: **New app** → conecta tu GitHub y elige este repositorio
   (rama `main`).
2. En **Environments → Config** de tu entorno:
   - **Build command:** `npm run build:stormkit`
   - **Output folder:** `.stormkit`
     > **Importante — por qué /api daba 404:** si pones `.stormkit/public`
     > como Output folder, Stormkit solo despliega esa carpeta y **no ve**
     > `.stormkit/api`, así que todas las rutas `/api/*` (productos,
     > checkout, webhooks, descarga) dan 404, aunque la tienda se vea.
     > Con Output folder `.stormkit`, Stormkit despliega a la vez la tienda
     > (`.stormkit/public`) y las funciones (`.stormkit/api`). La tienda
     > además ya lleva las tarjetas de producto en el HTML, así que aunque
     > la API falle se ven los productos y los botones de compra.
3. En **Environment variables** añade:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la cadena de conexión de Neon/Supabase |
| `SESSION_SECRET` | texto largo y aleatorio (30+ caracteres). Es la clave del `/admin`. |
| `PAYMENT_WEBHOOK_SECRET` | texto largo y aleatorio (confirmación de pagos) |
| `STORE_URL` | la URL pública de la tienda, sin barra final (p. ej. `https://tu-tienda.stormkit.dev`) |
| `TROPIPAY_CLIENT_ID` | el client_id de tu cuenta Tropipay |
| `TROPIPAY_CLIENT_SECRET` | el client_secret de tu cuenta Tropipay |
| `TROPIPAY_SERVER` | `https://sandbox.tropipay.me` para pruebas, `https://www.tropipay.com` en producción |

4. Pulsa **Deploy now**. Cuando termine, abre la dirección `…stormkit.dev`.

## 4) Probar con el sandbox de Tropipay (antes de cobrar de verdad)
1. Deja `TROPIPAY_SERVER=https://sandbox.tropipay.me`.
2. Compra el planificador de Europa (34,99 €) con un correo tuyo y paga
   en el sandbox de Tropipay (pago de prueba, sin dinero real).
3. Tienes que volver a `/gracias?pedido=<id>` y ver el botón de descarga.
   Descarga el ZIP y comprueba que dentro van el PDF (468 páginas) y el Excel.
4. Repite con el de Latinoamérica ($34.99).
5. Prueba también el respaldo: en `/admin` entra con `SESSION_SECRET`,
   busca un pedido pendiente y pulsa **Confirmar pago**: tiene que liberarse
   la descarga.
6. Cuando todo funcione en sandbox, cambia `TROPIPAY_SERVER` a
   `https://www.tropipay.com` y vuelve a desplegar.

## 5) Tu dominio
1. Cuando la tienda de Stormkit funcione, en Stormkit ve a **Domains** y
   añade tu dominio (o cambia el destino de tu enlace corto a la dirección
   de Stormkit).
2. **Importante:** cuando cambies la dirección pública, cambia también
   `STORE_URL` a esa dirección y vuelve a desplegar. Si no, Tropipay
   avisará a la dirección vieja y la descarga no se liberará sola.

## Avisos importantes
- Cada petición dura como máximo 15 s; la creación del enlace de Tropipay
  espera hasta ~8 s.
- La primera visita tras un rato sin tráfico tarda un poco más (arranque en frío).
- La dirección del ZIP (`/libros/*.zip`) nunca aparece en el catálogo: solo
  se llega a ella con una clave de descarga válida y un pedido pagado.
- Si al recargar `/admin` o `/gracias` ves un 404, crea en Stormkit una regla
  de *Redirects and Path Rewrites* que envíe las rutas que no empiecen por
  `/api` a `/index.html`.
