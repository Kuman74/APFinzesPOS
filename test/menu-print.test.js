"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { choices, defaults, isValidLayout, normalizeLayout, activeGroups, renderMenuDocument } = require("../public/js/menu-print");
const menu = {
  activeEvent: { name: "Festa & Feira" },
  categories: [{ id: 1, active: true, name: "Comidas" }, { id: 2, active: false, name: "OCULTA" }, { id: 3, active: true, name: "Vazia" }],
  items: [{ category_id: 1, active: true, name: "Bifana", price: "2.50" },
    { category_id: 2, active: true, name: "OCULTO", price: "1.00" },
    { category_id: 1, active: false, name: "INATIVO", price: "3.00" }]
};
test("menu print layout validation and fallback preserve only enumerated values", () => {
  assert.deepEqual(normalizeLayout(null), defaults);
  assert.deepEqual(normalizeLayout({ orientation: "landscape", font: "bad" }), { ...defaults, orientation: "landscape" });
  for (const [key, values] of Object.entries(choices)) for (const value of values) assert.ok(isValidLayout({...defaults, [key]: value}));
  assert.equal(isValidLayout({ ...defaults, itemSize: "17" }), false);
  assert.equal(isValidLayout({ ...defaults, palette: '"><script>' }), false);
  assert.equal(isValidLayout({ ...defaults, extra: 1 }), false);
  assert.equal(isValidLayout({ font: "serif" }), false);
});
test("customer menu uses active category and item data, proper currency, event heading and configured name", () => {
  assert.equal(activeGroups(menu).length, 1);
  const html = renderMenuDocument(menu, defaults, "Associação");
  assert.match(html, /orientation-portrait columns-one font-sans palette-black title-36 category-22 item-17/);
  assert.match(html, /<h1>Festa &amp; Feira<\/h1><p>Associação<\/p>/);
  assert.match(html, /<h2>Comidas<\/h2>/);
  assert.match(html, /Bifana/);
  assert.match(html, /2,50\s*€/);
  assert.doesNotMatch(html, /OCULTA|OCULTO|INATIVO|Vazia/);
});
test("automatic columns use long menus; explicit layout overrides auto; missing event/name cleanly defaults", () => {
  const long = { ...menu, activeEvent: null, items: Array.from({length: 10}, (_, i) =>
    ({ category_id: 1, active: true, name: "Item " + i, price: "1.00" })) };
  const auto = renderMenuDocument(long, defaults);
  assert.match(auto, /columns-two/);
  assert.match(auto, /<h1>Menu<\/h1><\/header>/);
  assert.match(renderMenuDocument(long, {...defaults, columns: "one", orientation: "landscape", palette: "forest", font: "serif"}), /orientation-landscape columns-one font-serif palette-forest/);
  assert.match(renderMenuDocument(menu,{...defaults, columns: "two"}), /columns-two/);
  assert.match(renderMenuDocument({...menu, items:[]}, defaults), /Ainda não há artigos/);
});
test("event, app, categories and item names are escaped in printable output", () => {
  const unsafe = { ...menu, activeEvent: {name:"<script>alert(1)</script>"}, categories:[{id:1, active:true,name:"<em>Comida</em>"}],
    items:[{category_id:1,active:true,name:"<img src=x onerror=alert(1)>",price:2}]};
  const html = renderMenuDocument(unsafe, {font:'" onload="bad'}, "<App>");
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;App&gt;/);
  assert.match(html, /&lt;em&gt;/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<script>|<img src=|onload=/);
});
