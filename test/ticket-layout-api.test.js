"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
// Disposable, in-memory database boundary. Never contacts an existing database.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.SESSION_SECRET = "ticket-layout-test-only-secret-not-production";
const { pool } = require("../src/config/database");
const { app } = require("../src/app");
const { defaults } = require("../public/js/ticket-layout");

test("ticket settings API: old defaults, authentication/role/CSRF, persistence and isolation", async (t) => {
  let stored;
  let writes = 0;
  t.mock.method(pool, "query", async (sql, params = []) => {
    if (sql.includes("FROM sessions s LEFT JOIN users u")) {
      const role = params[0] === "admin" ? "administrator" : "operator";
      return {rowCount:1, rows:[{ sess:{csrfToken:"test-csrf"}, id:1,username:role, role, active:true }]};
    }
    if (sql === "SELECT key,value FROM settings") return {rows:[{key:"next_order_number",value:123}, ...(stored ? [{key:"ticket_layout",value:stored}] : [])]};
    if (sql === "SELECT value FROM settings WHERE key='ticket_layout'") return {rows:stored ? [{value:stored}] : []};
    if (sql.startsWith("INSERT INTO settings(key,value) VALUES ('ticket_layout'")) {
      stored = JSON.parse(params[0]); writes++; return {rowCount:1,rows:[]};
    }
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
  const put = (layout,sid,token="test-csrf",origin=base) => fetch(base+"/api/admin/ticket-layout",{
    method:"PUT",headers:{"Content-Type":"application/json", Origin:origin, Cookie:cookie(sid),"X-CSRF-Token":token},
    body:JSON.stringify({ticketLayout:layout})
  });
  assert.equal((await get("/api/catalog/ticket-layout")).status,401);
  assert.deepEqual(await (await get("/api/catalog/ticket-layout","operator")).json(),{ticketLayout:defaults});
  assert.equal((await get("/api/admin/settings","operator")).status,403);
  const oldSettings = await (await get("/api/admin/settings","admin")).json();
  assert.deepEqual(oldSettings.settings.ticket_layout, defaults);
  assert.equal(oldSettings.settings.next_order_number,123);
  const layout = {...defaults,paperWidth:58,itemSize:16,font:"sans",showTime:false};
  assert.equal((await put(layout,"operator")).status,403);
  assert.equal((await put(layout,"admin","wrong")).status,403);
  assert.equal((await put(layout,"admin","test-csrf","https://wrong.example")).status,403);
  assert.equal((await put({...layout,paperWidth:100},"admin")).status,400);
  assert.equal(writes,0);
  assert.deepEqual(await (await put(layout,"admin")).json(),{ticketLayout:layout});
  assert.deepEqual(await (await get("/api/catalog/ticket-layout","operator")).json(),{ticketLayout:layout});
  const saved = await (await get("/api/admin/settings","admin")).json();
  assert.deepEqual(saved.settings.ticket_layout,layout);
  assert.equal(saved.settings.next_order_number,123);
  assert.equal(writes,1);
  assert.equal((await put(defaults,"admin")).status,200);
  assert.deepEqual(await (await get("/api/catalog/ticket-layout","operator")).json(),{ticketLayout:defaults});
});
