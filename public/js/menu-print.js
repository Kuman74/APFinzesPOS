"use strict";

// Shared validation and rendering for the preview and print document.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MenuPrint = api;
})(globalThis, function () {
  const choices = Object.freeze({
    orientation: Object.freeze(["portrait", "landscape"]),
    columns: Object.freeze(["auto", "one", "two"]),
    font: Object.freeze(["sans", "serif", "condensed"]),
    palette: Object.freeze(["black", "burgundy", "forest", "navy", "terracotta"]),
    titleSize: Object.freeze([24, 30, 36, 42, 48]),
    categorySize: Object.freeze([14, 18, 22, 26]),
    itemSize: Object.freeze([11, 14, 17, 20, 23])
  });
  const defaults = Object.freeze({
    orientation: "portrait", columns: "auto", font: "sans", palette: "black",
    titleSize: 36, categorySize: 22, itemSize: 17
  });
  function isValidLayout(value) {
    return !!value && typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).length === Object.keys(choices).length &&
      Object.entries(choices).every(([key, allowed]) => Object.hasOwn(value, key) && allowed.includes(value[key]));
  }
  function normalizeLayout(value) {
    return Object.fromEntries(Object.entries(choices).map(([key, allowed]) =>
      [key, allowed.includes(value?.[key]) ? value[key] : defaults[key]]));
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }
  const formatPrice = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
  function activeGroups(menu) {
    return menu.categories.filter(category => category.active).map(category => ({
      name: category.name,
      items: menu.items.filter(item => item.active && String(item.category_id) === String(category.id))
    })).filter(group => group.items.length);
  }
  function renderMenuDocument(menu, layout, appName = "") {
    const s = normalizeLayout(layout);
    const groups = activeGroups(menu);
    const count = groups.reduce((sum, group) => sum + group.items.length, 0);
    const columns = s.columns === "auto" ? (count >= 10 ? "two" : "one") : s.columns;
    const title = String(menu.activeEvent?.name ?? "").trim() || "Menu";
    const classes = ["menu-page", "orientation-" + s.orientation, "columns-" + columns,
      "font-" + s.font, "palette-" + s.palette, "title-" + s.titleSize,
      "category-" + s.categorySize, "item-" + s.itemSize].join(" ");
    const body = groups.map(group => `<section class="menu-category${group.items.length <= 6 ? " menu-category--short" : ""}">
      <h2>${escapeHtml(group.name)}</h2><ul>${group.items.map(item => `<li>
        <span class="item-name">${escapeHtml(item.name)}</span><strong class="item-price">${escapeHtml(formatPrice.format(Number(item.price)))}</strong>
      </li>`).join("")}</ul></section>`).join("");
    return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/css/menu-print.css?v=1">
      <title>${escapeHtml(title)}</title></head><body class="${classes}">
      <header><h1>${escapeHtml(title)}</h1>${appName.trim() ? `<p>${escapeHtml(appName.trim())}</p>` : ""}</header>
      <main class="menu-groups">${body || '<p class="menu-empty">Ainda não há artigos para imprimir.</p>'}</main>
      </body></html>`;
  }
  async function printMenuDocument(html) {
    const frame = document.createElement("iframe");
    frame.id = "menu-document-print";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    const loaded = new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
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
  return { choices, defaults, isValidLayout, normalizeLayout, activeGroups, renderMenuDocument, printMenuDocument };
});
