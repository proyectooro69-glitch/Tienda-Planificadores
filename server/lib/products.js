/**
 * Los 2 productos digitales de la tienda. Son fijos: no hay libros impresos,
 * no hay Gelato, no hay Stripe. Cada producto tiene UNA moneda:
 * Europa solo en euros, Latinoamérica solo en dólares, ambas a 34,99.
 *
 * digitalFileUrl es la URL del ZIP (PDF + Excel) y NUNCA se expone en el
 * catálogo público: el cliente solo llega a ella con su clave de descarga,
 * tras pagar. Es la misma idea que en la tienda de cuentos.
 */
const PRODUCTS = [
  {
    id: "europa",
    title: "Planificador Digital 2027 — Europa",
    shortTitle: "Europa",
    currency: "EUR",
    amountCents: 3499,
    priceLabel: "34,99 €",
    priceLabelShort: "34,99 €",
    paymentLink: "https://tppay.me/lEzvx3iM6tSTrBgEgCYJYq",
    region: "Europa",
    language: "Español de España",
    image: "/img/planificador-europa.png",
    imageAlt: "Planificador Digital 2027 en un iPad y un celular, con la página mensual de enero de 2027",
    file: "Planificador-2027-Europa.zip",
    digitalFileUrl: "/libros/Planificador-2027-Europa.zip",
    tagline: "Para GoodNotes, Notability y Xodo. Todos los importes en euros.",
    contents: [
      "468 páginas con enlaces: 12 meses, 53 semanas y los 365 días de 2027",
      "Presupuesto mensual en euros, con botón al presupuesto automático",
      "Hoja de presupuesto automático en Excel / Google Sheets (14 hojas, suma sola)",
      "Metas 2027, hábitos, comidas, lista de compras y limpieza",
      "Semana de lunes a domingo · Formato día/mes/año",
    ],
  },
  {
    id: "latinoamerica",
    title: "Planificador Digital 2027 — Latinoamérica",
    shortTitle: "Latinoamérica",
    currency: "USD",
    amountCents: 3499,
    priceLabel: "$34.99",
    priceLabelShort: "$34.99",
    paymentLink: "https://tppay.me/WTf8sigIuwviHQ5wDTPlE0",
    region: "Latinoamérica",
    language: "Español neutro",
    image: "/img/planificador-latinoamerica.png",
    imageAlt: "Planificador Digital 2027 en un iPad y un celular, con la página diaria y el calendario de enero de 2027",
    file: "Planificador-2027-Latinoamerica.zip",
    digitalFileUrl: "/libros/Planificador-2027-Latinoamerica.zip",
    tagline: "Para GoodNotes, Notability y Xodo. Todos los importes en dólares.",
    contents: [
      "468 páginas con enlaces: 12 meses, 53 semanas y los 365 días de 2027",
      "Presupuesto mensual en dólares, con botón al presupuesto automático",
      "Hoja de presupuesto automático en Excel / Google Sheets (14 hojas, suma sola)",
      "Metas 2027, hábitos, comidas, lista de compras y limpieza",
      "Semana de lunes a domingo · Formato día/mes/año",
    ],
  },
];

/** Lo que ve el público: sin digitalFileUrl ni nombre de archivo. */
function publicProducts() {
  return PRODUCTS.map((p) => {
    const { digitalFileUrl, file, ...pub } = p;
    return pub;
  });
}

function findProduct(id) {
  return PRODUCTS.find((p) => p.id === id) || null;
}

module.exports = { PRODUCTS, publicProducts, findProduct };
