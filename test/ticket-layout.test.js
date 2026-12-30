"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { choices, defaults, isValidLayout, normalizeLayout, renderTicketDocument, sampleOrder } = require("../public/js/ticket-layout");

test("old settings and invalid backup data fall back to the original layout", () => {
  assert.deepEqual(normalizeLayout(undefined), defaults);
  assert.deepEqual(normalizeLayout(null), defaults);
  assert.deepEqual(normalizeLayout({ paperWidth: 700, titleSize: "44", font: "evil", showTime: "true" }), defaults);
  assert.deepEqual(normalizeLayout({ paperWidth: 58, itemSize: 16 }), { ...defaults, paperWidth: 58, itemSize: 16 });
});

test("strict validation permits only documented choices and complete layouts", () => {
  assert.ok(isValidLayout(defaults));
  for (const [key, values] of Object.entries(choices)) {
    for (const value of values) assert.ok(isValidLayout({ ...defaults, [key]: value }));
  }
  assert.equal(isValidLayout({ ...defaults, paperWidth: 72 }), false);
  assert.equal(isValidLayout({ ...defaults, titleSize: "44" }), false);
  assert.equal(isValidLayout({ ...defaults, boldItems: 1 }), false);
  assert.equal(isValidLayout({ ...defaults, font: 'classic"><script>' }), false);
  assert.equal(isValidLayout({ ...defaults, extra: true }), false);
  assert.equal(isValidLayout({ paperWidth: 80 }), false);
});

const order = {
  order_number: 8, created_at: "2026-12-30T12:15:00Z", ticketHeader: "Festa & Feira",
  items: [
    { station_name: "Cozinha", quantity: 2, item_name: "Caldo Verde" },
    { station_name: "Bebidas quentes", quantity: 1, item_name: "Café" },
    { station_name: "Cozinha", quantity: 3, item_name: "Bifana" }
  ]
};

test("default renderer keeps station groups, order number, header, quantity, time and last-page class", () => {
  const html = renderTicketDocument(order, defaults);
  assert.match(html, /paper-80 font-classic title-44 item-18 details-14 spacing-normal/);
  assert.match(html, /Festa &amp; Feira/);
  assert.match(html, /Pedido #008/);
  assert.match(html, /<time>12:15<\/time>/);
  assert.match(html, /2 ×/);
  assert.match(html, /3 ×/);
  assert.match(html, /<h1>Cozinha<\/h1>[\s\S]*Caldo Verde[\s\S]*Bifana[\s\S]*<h1>Bebidas quentes<\/h1>[\s\S]*Café/);
  assert.equal((html.match(/<section class="ticket/g) || []).length, 2);
  assert.equal((html.match(/ticket--last/g) || []).length, 1);
  assert.doesNotMatch(html, /TALÃO DE TESTE/);
});

test("custom settings use only validated CSS classes and can suppress time", () => {
  const layout = { paperWidth: 58, font: "sans", titleSize: 28, itemSize: 16,
    detailsSize: 12, spacing: "compact", boldItems: true, showTime: false };
  const html = renderTicketDocument(order, layout);
  assert.match(html, /paper-58 font-sans title-28 item-16 details-12 spacing-compact bold-items/);
  assert.doesNotMatch(html, /<time>/);
  assert.match(html, /Pedido #008/);
  assert.match(html, /ticket\.css/);
});

test("sample receipt is explicitly marked as a test and safely escapes all user content", () => {
  const sample = sampleOrder('<img src=x onerror="alert(1)">');
  sample.items[0].station_name = "<script>alert(1)</script>";
  sample.items[0].item_name = "A & B <strong>";
  const html = renderTicketDocument(sample, { font: "x\" onload=\"bad" }, { test: true });
  assert.match(html, /TALÃO DE TESTE — SEM VALOR/);
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /A &amp; B &lt;strong&gt;/);
  assert.doesNotMatch(html, /<script>|<img src=|onload=/);
});
