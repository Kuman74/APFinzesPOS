"use strict";

// Shared by the server, admin preview and checkout. Only enumerated layout
// values can become CSS classes; ticket text is always escaped.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TicketLayout = api;
})(globalThis, function () {
  const choices = Object.freeze({
    paperWidth: Object.freeze([58, 80]),
    font: Object.freeze(["classic", "mono", "sans", "condensed"]),
    titleSize: Object.freeze([24, 28, 32, 36, 40, 44]),
    itemSize: Object.freeze([12, 14, 16, 18, 20, 22, 24]),
    detailsSize: Object.freeze([10, 12, 14, 16, 18, 20]),
    spacing: Object.freeze(["compact", "normal", "relaxed"]),
    boldItems: Object.freeze([false, true]),
    showTime: Object.freeze([false, true])
  });
  const defaults = Object.freeze({
    paperWidth: 80, font: "classic", titleSize: 44, itemSize: 18,
    detailsSize: 14, spacing: "normal", boldItems: false, showTime: true
  });

  function isValidLayout(value) {
    return !!value && typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).length === Object.keys(choices).length &&
      Object.entries(choices).every(([key, allowed]) =>
        Object.hasOwn(value, key) && allowed.includes(value[key]));
  }

  // Old installations/backups have no ticket_layout key. Invalid imported
  // settings also fall back safely without preventing operators from printing.
  function normalizeLayout(value) {
    return Object.fromEntries(Object.entries(choices).map(([key, allowed]) =>
      [key, allowed.includes(value?.[key]) ? value[key] : defaults[key]]));
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function renderTicketDocument(order, layout, { test = false } = {}) {
    const s = normalizeLayout(layout);
    const groups = new Map();
    for (const line of order.items) {
      if (!groups.has(line.station_name)) groups.set(line.station_name, []);
      groups.get(line.station_name).push(line);
    }
    const createdAt = new Date(order.created_at);
    const dateText = Number.isFinite(createdAt.getTime()) ? new Intl.DateTimeFormat("pt-PT", {
      hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Lisbon"
    }).format(createdAt) : "";
    const number = escapeHtml(String(order.order_number).padStart(3, "0"));
    const classes = ["ticket-page", "paper-" + s.paperWidth, "font-" + s.font,
      "title-" + s.titleSize, "item-" + s.itemSize, "details-" + s.detailsSize,
      "spacing-" + s.spacing, s.boldItems ? "bold-items" : ""].filter(Boolean).join(" ");
    const pages = [...groups.entries()].map(([station, lines], index, all) => {
      const rows = lines.map((line) => `
        <div class="item"><span class="quantity">${escapeHtml(Number(line.quantity))} ×</span>
        <span class="item-name">${escapeHtml(line.item_name)}</span></div>`).join("");
      return `<section class="ticket${index === all.length - 1 ? " ticket--last" : ""}">
        ${test ? '<p class="ticket-test">TALÃO DE TESTE — SEM VALOR</p>' : ""}
        ${order.ticketHeader ? `<div class="ticket-header">${escapeHtml(order.ticketHeader)}</div>` : ""}
        <h1>${escapeHtml(station)}</h1>
        <div class="details"><strong>Pedido #${number}</strong>${s.showTime ? `<time>${escapeHtml(dateText)}</time>` : ""}</div>
        <main>${rows}</main>
      </section>`;
    }).join("");
    return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/css/ticket.css?v=ticket-layout-1">
      <title>${test ? "Teste de impressão" : "Pedido #" + number}</title></head>
      <body class="${classes}">${pages}</body></html>`;
  }

  // The actual print and preview use identical markup and stylesheet, including
  // station separation. A test never calls the order API or changes stock.
  async function printTicketDocument(html) {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.id = "ticket-print-frame";
    const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    frame.srcdoc = html;
    document.getElementById(frame.id)?.remove();
    document.body.append(frame);
    await loaded;
    const printWindow = frame.contentWindow;
    if (!printWindow || typeof printWindow.print !== "function") throw new Error("Impressão indisponível.");
    if (frame.contentDocument.fonts) await frame.contentDocument.fonts.ready;
    printWindow.focus();
    printWindow.print();
  }

  function sampleOrder(header = "") {
    return {
      order_number: 1, created_at: new Date().toISOString(), ticketHeader: header,
      items: [
        { station_name: "Cozinha", quantity: 2, item_name: "Bifanas" },
        { station_name: "Cozinha", quantity: 1, item_name: "Caldo Verde" },
        { station_name: "Bebidas quentes", quantity: 1, item_name: "Chocolate Quente" },
        { station_name: "Bebidas quentes", quantity: 2, item_name: "Café" }
      ]
    };
  }
  return { choices, defaults, isValidLayout, normalizeLayout, renderTicketDocument, printTicketDocument, sampleOrder };
});
