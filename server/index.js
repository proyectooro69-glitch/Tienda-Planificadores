/** Arranque local / servidor Node normal. */
const app = require("./app");
const db = require("./lib/db");

const port = Number(process.env.PORT || 3000);

db.ensureSchema()
  .then(() => {
    app.listen(port, () => {
      console.log(`Tienda de planificadores en http://localhost:${port}`);
      console.log(`Base de datos: ${db.usePostgres() ? "Postgres" : "local (data/orders.json)"}`);
    });
  })
  .catch((error) => {
    console.error("No se pudo iniciar la tienda", error);
    process.exit(1);
  });
