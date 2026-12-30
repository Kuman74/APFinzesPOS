"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
// Disposable, in-memory database boundary. Never contacts an existing database.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.SESSION_SECRET = "menu-print-test-only-secret-not-production";
const { pool } = require("../src/config/database");
const { app } = require("../src/app");
const { defaults } = require("../public/js/menu-print");

test("menu printing API: old defaults, authentication/role/CSRF, persistence and isolation", async (t) => {
  let stored;
  let writes = 0;
  t.mock.method(pool, "query", async (sql, params = []) => {
    if (sql.includes("FROM sessions s LEFT JOIN users u")) {
      const role = params[0] === "admin" ? "administrator" : "operator";
      return {rowCount:1, rows:[{ sess:{csrfToken:"test-csrf"}, id:1,username:role, role, active:true }]};
    }
    if (sql === "SELECT key,value FROM settings") return {rows:[{key:"next_order_number",value:123},{key:"ticket_layout",value:{ paperWidth:58 }}, ...(stored ? [{key:"menu_print_layout",value:stored}] : [])]};
    if (sql === "SELECT value FROM settings WHERE key='menu_print_layout'") return {rows:stored ? [{value:stored}] : []};
    if (sql.startsWith("INSERT INTO settings(key,value) VALUES ('menu_print_layout'")) {
      stored = JSON.parse(params[0]); writes++; return {rowCount:1,rows:[]};
    }
    if (sql.startsWith("SELECT id, name, colour_class") || sql.startsWith("SELECT i.id, i.category_id") || sql.startsWith("SELECT id, name, sort_order") || sql.startsWith("SELECT name FROM events")) return {rows:[]};
    throw new Error("Unexpected SQL: " + sql);
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const cookie = (sid) => {
    const sig = crypto.createHmac("sha256", process.env.SESSION_SECRET).update(sid).digest("base64url");
    return "apfinzes.sid=" + sid + "." + sig;
  };
  const get = (path, sid) => fetch(base+path,{headers:sid?{cookie:cookie(sid)}:{}});
  const put = (layout,sid,token="test-csrf",origin=base) => fetch(base+"/api/admin/menu-print-layout",{
    method:"PUT",headers:{"Content-Type":"application/json", Origin:origin, Cookie:cookie(sid),"X-CSRF-Token":token},
    body:JSON.stringify({printLayout:layout})
  });
  assert.equal((await get("/api/admin/menu")).status,401);
  assert.deepEqual((await (await get("/api/admin/menu","admin")).json()).printLayout,defaults);
  assert.equal((await get("/api/admin/settings","operator")).status,403);
  const oldSettings = await (await get("/api/admin/settings","admin")).json();
  assert.deepEqual(oldSettings.settings.menu_print_layout, defaults);
  assert.equal(oldSettings.settings.next_order_number,123);
  const layout = {...defaults,orientation:"landscape",columns:"two",itemSize:20,palette:"forest"};
  assert.equal((await put(layout,"operator")).status,403);
  assert.equal((await put(layout,"admin","wrong")).status,403);
  assert.equal((await put(layout,"admin","test-csrf","https://wrong.example")).status,403);
  assert.equal((await put({...layout,orientation:"bad"},"admin")).status,400);
  assert.equal(writes,0);
  assert.deepEqual(await (await put(layout,"admin")).json(),{printLayout:layout});
  assert.deepEqual((await (await get("/api/admin/menu","admin")).json()).printLayout,layout);
  const saved = await (await get("/api/admin/settings","admin")).json();
  assert.deepEqual(saved.settings.menu_print_layout,layout);
  assert.equal(saved.settings.next_order_number,123);
  assert.equal(saved.settings.ticket_layout.paperWidth,58);
  assert.equal(writes,1);
  assert.equal((await put(defaults,"admin")).status,200);
  assert.deepEqual((await (await get("/api/admin/menu","admin")).json()).printLayout,defaults);
});
