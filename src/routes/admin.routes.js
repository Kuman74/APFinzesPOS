const express = require("express");
const { pool } = require("../config/database");
const { cancelSale } = require("../services/cancel-sale");
const { isValidLayout, normalizeLayout } = require("../../public/js/ticket-layout");
const MenuPrint = require("../../public/js/menu-print");
const { requireAuth, requireRole, requireCsrf } = require("../middleware/session");

const router = express.Router();
const admin = [requireAuth, requireRole("administrator")];
const write = [...admin, requireCsrf];

function validName(value, max = 120) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}
function validPrice(value) {
  return Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 99999999;
}
function validStock(value) {
  return value === null || (Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 2147483647);
}
function validColour(value) {
  return ["food", "hot", "cold"].includes(value);
}
async function resolveStation(client, name) {
  const clean = String(name || "").trim().slice(0, 120);
  if (!clean) throw Object.assign(new Error("Indique um posto de preparação."), { status: 400 });
  const result = await client.query(
    "INSERT INTO stations (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET active = TRUE RETURNING id",
    [clean]
  );
  return result.rows[0].id;
}

// Menu and preparation stations
router.get("/menu", ...admin, async (_req, res, next) => {
  try {
    const [categories, items, stations, activeEvent, menuPrint] = await Promise.all([
      pool.query("SELECT id, name, colour_class, sort_order, active FROM categories ORDER BY sort_order, id"),
      pool.query("SELECT i.id, i.category_id, i.station_id, i.name, i.price, i.stock, i.sort_order, i.active, s.name AS station_name FROM items i JOIN stations s ON s.id=i.station_id ORDER BY i.category_id, i.sort_order, i.id"),
      pool.query("SELECT id, name, sort_order, active FROM stations ORDER BY sort_order, name"),
      pool.query("SELECT name FROM events WHERE status='active' LIMIT 1"),
      pool.query("SELECT value FROM settings WHERE key='menu_print_layout'")
    ]);
    res.json({
      categories: categories.rows,
      items: items.rows,
      stations: stations.rows,
      activeEvent: activeEvent.rows[0] || null,
      printLayout: MenuPrint.normalizeLayout(menuPrint.rows[0]?.value)
    });
  } catch (error) { next(error); }
});

router.post("/categories", ...write, async (req, res, next) => {
  const { name, colourClass = "food" } = req.body || {};
  if (!validName(name) || !validColour(colourClass)) return res.status(400).json({ error: "Dados de categoria inválidos." });
  try {
    const result = await pool.query(
      "INSERT INTO categories (name, colour_class, sort_order) VALUES ($1,$2,COALESCE((SELECT MAX(sort_order)+1 FROM categories),1)) RETURNING id,name,colour_class,sort_order,active",
      [name.trim(), colourClass]
    );
    res.status(201).json({ category: result.rows[0] });
  } catch (error) { next(error); }
});

router.put("/categories/order", ...write, async (req, res, next) => {
  const ids = req.body && req.body.ids;
  if (!Array.isArray(ids) || ids.length > 200 || ids.some((id) => !/^\d+$/.test(String(id)))) {
    return res.status(400).json({ error: "Ordem de categorias inválida." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < ids.length; i++) {
      await client.query("UPDATE categories SET sort_order=$1 WHERE id=$2", [i + 1, ids[i]]);
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.put("/categories/:id", ...write, async (req, res, next) => {
  const { name, colourClass } = req.body || {};
  if (!validName(name) || !validColour(colourClass)) return res.status(400).json({ error: "Dados de categoria inválidos." });
  try {
    const result = await pool.query(
      "UPDATE categories SET name=$1, colour_class=$2 WHERE id=$3 AND active=TRUE RETURNING id,name,colour_class,sort_order,active",
      [name.trim(), colourClass, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Categoria não encontrada." });
    res.json({ category: result.rows[0] });
  } catch (error) { next(error); }
});

router.delete("/categories/:id", ...write, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query("UPDATE categories SET active=FALSE WHERE id=$1 AND active=TRUE RETURNING id", [req.params.id]);
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Categoria não encontrada." });
    }
    await client.query("UPDATE items SET active=FALSE, updated_at=NOW() WHERE category_id=$1", [req.params.id]);
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});


router.post("/items", ...write, async (req, res, next) => {
  const { categoryId, name, price, stock = null, stationName, sortOrder = 0 } = req.body || {};
  if (!/^\d+$/.test(String(categoryId)) || !validName(name, 160) || !validPrice(price) || !validStock(stock) || !validName(stationName)) {
    return res.status(400).json({ error: "Dados de artigo inválidos." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const stationId = await resolveStation(client, stationName);
    const result = await client.query(
      "INSERT INTO items (category_id,station_id,name,price,stock,sort_order) SELECT $1,$2,$3,$4,$5,$6 WHERE EXISTS (SELECT 1 FROM categories WHERE id=$1 AND active=TRUE) RETURNING id,category_id,station_id,name,price,stock,sort_order,active",
      [categoryId, stationId, name.trim(), Number(price).toFixed(2), stock === null || stock === "" ? null : Number(stock), Number.isInteger(sortOrder) ? sortOrder : 0]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Categoria não encontrada ou inativa." });
    }
    await client.query("COMMIT");
    res.status(201).json({ item: { ...result.rows[0], station_name: String(stationName).trim() } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.put("/items/order", ...write, async (req, res, next) => {
  const { categoryId, ids } = req.body || {};
  if (!/^\d+$/.test(String(categoryId)) || !Array.isArray(ids) || ids.length > 500 ||
      ids.some((id) => !/^\d+$/.test(String(id)))) {
    return res.status(400).json({ error: "Ordem de artigos inválida." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < ids.length; i++) {
      await client.query("UPDATE items SET sort_order=$1,updated_at=NOW() WHERE id=$2 AND category_id=$3", [i + 1, ids[i], categoryId]);
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.put("/items/:id", ...write, async (req, res, next) => {
  const { categoryId, name, price, stock = null, stationName, sortOrder = 0, active = true } = req.body || {};
  if (!/^\d+$/.test(String(categoryId)) || !validName(name, 160) || !validPrice(price) || !validStock(stock) || !validName(stationName) || typeof active !== "boolean") {
    return res.status(400).json({ error: "Dados de artigo inválidos." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const stationId = await resolveStation(client, stationName);
    const result = await client.query(
      "UPDATE items SET category_id=$1,station_id=$2,name=$3,price=$4,stock=$5,sort_order=$6,active=$7,updated_at=NOW() WHERE id=$8 AND EXISTS (SELECT 1 FROM categories WHERE id=$1 AND active=TRUE) RETURNING id,category_id,station_id,name,price,stock,sort_order,active",
      [categoryId, stationId, name.trim(), Number(price).toFixed(2), stock === "" ? null : stock, Number.isInteger(sortOrder) ? sortOrder : 0, active, req.params.id]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Artigo ou categoria não encontrada." });
    }
    await client.query("COMMIT");
    res.json({ item: { ...result.rows[0], station_name: String(stationName).trim() } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.delete("/items/:id", ...write, async (req, res, next) => {
  try {
    const result = await pool.query("UPDATE items SET active=FALSE,updated_at=NOW() WHERE id=$1 AND active=TRUE RETURNING id", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Artigo não encontrado." });
    res.status(204).end();
  } catch (error) { next(error); }
});

// User management
router.get("/users", ...admin, async (_req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id,username,role,active,created_at,updated_at FROM users ORDER BY username"
    );
    res.json({ users: result.rows });
  } catch (error) { next(error); }
});

router.post("/users", ...write, async (req, res, next) => {
  const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const role = req.body?.role;
  if (!/^[a-z0-9._-]{3,80}$/.test(username) || password.length < 12 || password.length > 256 ||
      !["operator", "administrator"].includes(role)) {
    return res.status(400).json({ error: "Indique um utilizador válido, uma palavra-passe com 12 a 256 caracteres e um perfil válido." });
  }
  try {
    const crypto = require("node:crypto");
    const { promisify } = require("node:util");
    const scrypt = promisify(crypto.scrypt);
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64);
    const passwordHash = "scrypt$" + salt.toString("base64url") + "$" + hash.toString("base64url");
    const result = await pool.query(
      "INSERT INTO users(username,password_hash,role) VALUES($1,$2,$3) RETURNING id,username,role,active,created_at,updated_at",
      [username,passwordHash,role]
    );
    res.status(201).json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Este nome de utilizador já existe." });
    next(error);
  }
});

router.put("/users/:id", ...write, async (req, res, next) => {
  const role = req.body?.role;
  const active = req.body?.active;
  if (!["operator", "administrator"].includes(role) || typeof active !== "boolean" ||
      !/^\\d+$/.test(String(req.params.id))) {
    return res.status(400).json({ error: "Dados de utilizador inválidos." });
  }
  if (String(req.user.id) === String(req.params.id) && (role !== "administrator" || active !== true)) {
    return res.status(400).json({ error: "Não pode desativar ou retirar o perfil de administrador da sua própria conta." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize privilege changes so two administrators cannot simultaneously remove the final administrator.
    await client.query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");
    const current = await client.query("SELECT id,role,active FROM users WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Utilizador não encontrado." });
    }
    const wasAdmin = current.rows[0].role === "administrator" && current.rows[0].active;
    const remainsAdmin = role === "administrator" && active;
    if (wasAdmin && !remainsAdmin) {
      const count = await client.query("SELECT COUNT(*)::int AS total FROM users WHERE role='administrator' AND active=TRUE");
      if (count.rows[0].total <= 1) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Não é possível remover o último administrador ativo." });
      }
    }
    const updated = await client.query(
      "UPDATE users SET role=$1,active=$2,updated_at=NOW() WHERE id=$3 RETURNING id,username,role,active,created_at,updated_at",
      [role,active,req.params.id]
    );
    if (!active || role !== current.rows[0].role) {
      await client.query("DELETE FROM sessions WHERE sess->>'userId'=$1", [String(req.params.id)]);
    }
    await client.query("COMMIT");
    res.json({ user: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.post("/users/:id/password", ...write, async (req, res, next) => {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^\\d+$/.test(String(req.params.id)) || password.length < 12 || password.length > 256) {
    return res.status(400).json({ error: "A palavra-passe deve ter entre 12 e 256 caracteres." });
  }
  try {
    const crypto = require("node:crypto");
    const { promisify } = require("node:util");
    const scrypt = promisify(crypto.scrypt);
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64);
    const passwordHash = "scrypt$" + salt.toString("base64url") + "$" + hash.toString("base64url");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        "UPDATE users SET password_hash=$1,updated_at=NOW() WHERE id=$2 RETURNING id",
        [passwordHash,req.params.id]
      );
      if (!updated.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Utilizador não encontrado." });
      }
      await client.query("DELETE FROM sessions WHERE sess->>'userId'=$1", [String(req.params.id)]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
    res.json({ ok: true });
  } catch (error) { next(error); }
});

// Events and event-level sales metrics
router.get("/events", ...admin, async (_req, res, next) => {
  try {
    const [events, unassigned] = await Promise.all([
      pool.query(
        "SELECT e.id,e.name,e.start_date,e.end_date,e.status,e.created_at,e.closed_at," +
        "COUNT(o.id) FILTER (WHERE o.status='completed')::int AS order_count," +
        "COALESCE(SUM(o.total) FILTER (WHERE o.status='completed'),0) AS revenue," +
        "COALESCE((SELECT SUM(oi.quantity) FROM orders ox JOIN order_items oi ON oi.order_id=ox.id WHERE ox.event_id=e.id AND ox.status='completed'),0)::int AS items_sold " +
        "FROM events e LEFT JOIN orders o ON o.event_id=e.id GROUP BY e.id ORDER BY e.created_at DESC,e.id DESC"
      ),
      pool.query(
        "SELECT COUNT(*) FILTER (WHERE status='completed')::int AS order_count," +
        "COALESCE(SUM(total) FILTER (WHERE status='completed'),0) AS revenue " +
        "FROM orders WHERE event_id IS NULL"
      )
    ]);
    res.json({ events: events.rows, unassigned: unassigned.rows[0] });
  } catch (error) { next(error); }
});

router.post("/events", ...write, async (req, res, next) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const startDate = req.body?.startDate;
  const endDate = req.body?.endDate;
  const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value + "T00:00:00Z").toISOString().slice(0,10) === value;
  if (!name || name.length > 160 || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
    return res.status(400).json({ error: "Indique um nome e um intervalo de datas válido." });
  }
  try {
    const result = await pool.query(
      "INSERT INTO events(name,start_date,end_date) VALUES($1,$2,$3) RETURNING id,name,start_date,end_date,status,created_at,closed_at",
      [name,startDate,endDate]
    );
    res.status(201).json({ event: result.rows[0] });
  } catch (error) { next(error); }
});

router.post("/events/:id/activate", ...write, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE events IN SHARE ROW EXCLUSIVE MODE");
    const active = await client.query("SELECT id FROM events WHERE status='active'");
    if (active.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Já existe um evento ativo. Termine-o antes de iniciar outro." });
    }
    const result = await client.query(
      "UPDATE events SET status='active',closed_at=NULL WHERE id=$1 AND status='planned' RETURNING id,name,start_date,end_date,status",
      [req.params.id]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Evento não encontrado ou já terminado." });
    }
    await client.query("COMMIT");
    res.json({ event: result.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.post("/events/:id/close", ...write, async (req, res, next) => {
  try {
    const result = await pool.query(
      "UPDATE events SET status='closed',closed_at=NOW() WHERE id=$1 AND status='active' RETURNING id,name,status,closed_at",
      [req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Evento ativo não encontrado." });
    res.json({ event: result.rows[0] });
  } catch (error) { next(error); }
});

// Sales dashboard, aggregates and order history
function salesScope(query) {
  const { from, to, event } = query;
  const validDate = (value) => {
    if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if ((from !== undefined && !validDate(from)) || (to !== undefined && !validDate(to)) ||
      (from && to && from > to) ||
      (event !== undefined && event !== "none" &&
        (typeof event !== "string" || !/^[1-9]\d{0,18}$/.test(event) ||
          BigInt(event) > 9223372036854775807n))) {
    return null;
  }

  const values = [];
  const conditions = [];
  if (from) {
    values.push(from);
    conditions.push(`o.created_at >= ($${values.length}::date::timestamp AT TIME ZONE 'Europe/Lisbon')`);
  }
  if (to) {
    values.push(to);
    conditions.push(`o.created_at < ((($${values.length}::date + 1)::timestamp) AT TIME ZONE 'Europe/Lisbon')`);
  }
  if (event === "none") {
    conditions.push("o.event_id IS NULL");
  } else if (event) {
    values.push(event);
    conditions.push(`o.event_id = $${values.length}::bigint`);
  }
  const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
  const completed = " WHERE " + [...conditions, "o.status='completed'"].join(" AND ");
  return { values, where, completed };
}

router.get("/sales", ...admin, async (req, res, next) => {
  const scope = salesScope(req.query);
  if (!scope) return res.status(400).json({ error: "Filtros de vendas inválidos." });

  const breakdown = (column) => pool.query(
    `SELECT oi.${column} AS name, SUM(oi.quantity)::int AS quantity, SUM(oi.line_total) AS revenue ` +
    "FROM order_items oi JOIN orders o ON o.id=oi.order_id" + scope.completed +
    ` GROUP BY oi.${column} ORDER BY revenue DESC, name`,
    scope.values
  );
  try {
    const [stats, stock, byItem, byCategory, byStation, recent, events] = await Promise.all([
      pool.query(
        "WITH completed_orders AS (SELECT o.id,o.total,o.created_at FROM orders o" + scope.completed + ") " +
        "SELECT COALESCE(SUM(total),0) AS total_sales, COUNT(*) AS order_count, " +
        "COALESCE(SUM(total) FILTER (WHERE (created_at AT TIME ZONE 'Europe/Lisbon')::date=" +
        "(NOW() AT TIME ZONE 'Europe/Lisbon')::date),0) AS today_sales, " +
        "COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Europe/Lisbon')::date=" +
        "(NOW() AT TIME ZONE 'Europe/Lisbon')::date) AS today_orders, " +
        "COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN completed_orders o ON o.id=oi.order_id),0) AS items_sold, " +
        "COALESCE(AVG(total),0) AS average_order FROM completed_orders",
        scope.values
      ),
      pool.query("SELECT id,name,stock FROM items WHERE stock IS NOT NULL ORDER BY name"),
      breakdown("item_name"),
      breakdown("category_name"),
      breakdown("station_name"),
      pool.query(
        "SELECT o.id,o.order_number,o.status,o.total,o.created_at,e.name AS event_name,u.username," +
        "COALESCE(json_agg(json_build_object('name',oi.item_name,'quantity',oi.quantity) ORDER BY oi.id) " +
        "FILTER (WHERE oi.id IS NOT NULL),'[]') AS items FROM orders o " +
        "LEFT JOIN events e ON e.id=o.event_id LEFT JOIN users u ON u.id=o.created_by " +
        "LEFT JOIN order_items oi ON oi.order_id=o.id" + scope.where +
        " GROUP BY o.id,e.name,u.username ORDER BY o.created_at DESC,o.id DESC LIMIT 30",
        scope.values
      ),
      pool.query("SELECT id,name,start_date::text AS start_date FROM events ORDER BY start_date DESC,id DESC")
    ]);
    res.json({
      stats: stats.rows[0], stock: stock.rows, byItem: byItem.rows, byCategory: byCategory.rows,
      byStation: byStation.rows, recent: recent.rows, events: events.rows
    });
  } catch (error) { next(error); }
});

router.post("/sales/:id/cancel", ...write, cancelSale({ ownOnly: false }));

// Settings
router.get("/settings", ...admin, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT key,value FROM settings");
    const settings = Object.fromEntries(result.rows.map((row) => [row.key,row.value]));
    settings.ticket_layout = normalizeLayout(settings.ticket_layout);
    settings.menu_print_layout = MenuPrint.normalizeLayout(settings.menu_print_layout);
    res.json({ settings });
  } catch (error) { next(error); }
});

router.put("/menu-print-layout", ...write, async (req, res, next) => {
  const layout = req.body?.printLayout;
  if (!MenuPrint.isValidLayout(layout)) {
    return res.status(400).json({ error: "Configuração do menu inválida." });
  }
  try {
    await pool.query(
      "INSERT INTO settings(key,value) VALUES ('menu_print_layout',$1::jsonb) " +
      "ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",
      [JSON.stringify(layout)]
    );
    res.json({ printLayout: layout });
  } catch (error) { next(error); }
});

router.put("/ticket-layout", ...write, async (req, res, next) => {
  const layout = req.body?.ticketLayout;
  if (!isValidLayout(layout)) {
    return res.status(400).json({ error: "Configuração de impressão inválida." });
  }
  try {
    await pool.query(
      "INSERT INTO settings(key,value) VALUES ('ticket_layout',$1::jsonb) " +
      "ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",
      [JSON.stringify(layout)]
    );
    res.json({ ticketLayout: layout });
  } catch (error) { next(error); }
});

router.put("/settings", ...write, async (req, res, next) => {
  const { currency = "€", ticketHeader = "", nextOrderNumber } = req.body || {};
  if (typeof currency !== "string" || currency.length < 1 || currency.length > 5 ||
      typeof ticketHeader !== "string" || ticketHeader.length > 160 ||
      !Number.isSafeInteger(Number(nextOrderNumber)) || Number(nextOrderNumber) < 1 || Number(nextOrderNumber) > 2147483647) {
    return res.status(400).json({ error: "Definições inválidas." });
  }
  try {
    await pool.query(
      "INSERT INTO settings(key,value) VALUES ('currency',$1::jsonb),('ticket_header',$2::jsonb),('next_order_number',$3::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",
      [JSON.stringify(currency),JSON.stringify(ticketHeader),JSON.stringify(Number(nextOrderNumber))]
    );
    res.json({ ok: true });
  } catch (error) { next(error); }
});


router.get("/sales/export", ...admin, async (req, res, next) => {
  const scope = salesScope(req.query);
  if (!scope) return res.status(400).json({ error: "Filtros de vendas inválidos." });
  try {
    const result = await pool.query(
      "SELECT o.order_number,o.created_at,oi.item_name,oi.category_name,oi.station_name,oi.quantity,oi.unit_price,oi.line_total " +
      "FROM orders o JOIN order_items oi ON oi.order_id=o.id" + scope.completed +
      " ORDER BY o.created_at,o.order_number,oi.id",
      scope.values
    );
    const quote = (value) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const rows = [["Pedido","Data","Item","Categoria","Posto","Qtd","Preço","Subtotal"]];
    for (const row of result.rows) rows.push([
      row.order_number, new Date(row.created_at).toISOString(), row.item_name,
      row.category_name, row.station_name, row.quantity, Number(row.unit_price).toFixed(2),
      Number(row.line_total).toFixed(2)
    ]);
    const csv = "\\uFEFF" + rows.map((row) => row.map(quote).join(";")).join("\\r\\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="vendas.csv"');
    res.send(csv);
  } catch (error) { next(error); }
});

router.get("/backup", ...admin, async (_req, res, next) => {
  try {
    const [stations,categories,items,settings,orders,orderItems,events] = await Promise.all([
      pool.query("SELECT * FROM stations ORDER BY id"),
      pool.query("SELECT * FROM categories ORDER BY id"),
      pool.query("SELECT * FROM items ORDER BY id"),
      pool.query("SELECT key,value FROM settings ORDER BY key"),
      pool.query("SELECT * FROM orders ORDER BY id"),
      pool.query("SELECT * FROM order_items ORDER BY id"),
      pool.query("SELECT * FROM events ORDER BY id")
    ]);
    res.json({
      format: "APFinzesPOS-backup",
      version: 2,
      createdAt: new Date().toISOString(),
      stations: stations.rows,
      categories: categories.rows,
      items: items.rows,
      settings: settings.rows,
      orders: orders.rows,
      orderItems: orderItems.rows,
      events: events.rows
    });
  } catch (error) { next(error); }
});

router.post("/backup/restore", ...write, async (req, res, next) => {
  const data = req.body;
  const arrays = ["stations","categories","items","settings","orders","orderItems"];
  if (!data || data.format !== "APFinzesPOS-backup" || ![1,2].includes(data.version) ||
      arrays.some((key) => !Array.isArray(data[key])) || (data.version === 2 && !Array.isArray(data.events)) ||
      data.stations.length > 500 || data.categories.length > 500 ||
      data.items.length > 10000 || data.orders.length > 100000 ||
      data.orderItems.length > 500000 || data.settings.length > 100) {
    return res.status(400).json({ error: "Ficheiro de backup inválido ou incompatível." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM order_items");
    await client.query("DELETE FROM orders");
    await client.query("DELETE FROM events");
    await client.query("DELETE FROM items");
    await client.query("DELETE FROM categories");
    await client.query("DELETE FROM stations");
    await client.query("DELETE FROM settings");
    for (const s of data.stations) {
      await client.query("INSERT INTO stations(id,name,sort_order,active) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4)", [s.id,s.name,s.sort_order,s.active]);
    }
    for (const c of data.categories) {
      await client.query("INSERT INTO categories(id,name,colour_class,sort_order,active) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5)", [c.id,c.name,c.colour_class,c.sort_order,c.active]);
    }
    for (const i of data.items) {
      await client.query("INSERT INTO items(id,category_id,station_id,name,price,stock,sort_order,active,created_at,updated_at) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [i.id,i.category_id,i.station_id,i.name,i.price,i.stock,i.sort_order,i.active,i.created_at,i.updated_at]);
    }
    for (const s of data.settings) {
      await client.query("INSERT INTO settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW())", [s.key,JSON.stringify(s.value)]);
    }
    for (const e of (data.events || [])) {
      await client.query("INSERT INTO events(id,name,start_date,end_date,status,created_at,closed_at) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5,$6,$7)",
        [e.id,e.name,e.start_date,e.end_date,e.status,e.created_at,e.closed_at]);
    }
    for (const o of data.orders) {
      await client.query("INSERT INTO orders(id,order_number,status,total,idempotency_key,created_by,created_at,cancelled_by,cancelled_at,event_id) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [o.id,o.order_number,o.status,o.total,o.idempotency_key,o.created_by,o.created_at,o.cancelled_by,o.cancelled_at,o.event_id || null]);
    }
    for (const i of data.orderItems) {
      await client.query("INSERT INTO order_items(id,order_id,item_id,item_name,category_name,station_name,unit_price,quantity,line_total) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [i.id,i.order_id,i.item_id,i.item_name,i.category_name,i.station_name,i.unit_price,i.quantity,i.line_total]);
    }
    for (const table of ["stations","categories","items","events","orders","order_items"]) {
      await client.query("SELECT setval(pg_get_serial_sequence($1,'id'),COALESCE((SELECT MAX(id) FROM " + table + "),1),EXISTS(SELECT 1 FROM " + table + "))", [table]);
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

router.post("/reset-menu", ...write, async (_req, res, next) => {
  const defaults = [
    ["Comida","food","Cozinha","Bifanas",2.50,1],["Comida","food","Cozinha","Panado",2.50,2],
    ["Comida","food","Cozinha","Cachorro",2.50,3],["Comida","food","Cozinha","Caldo Verde",2.00,4],
    ["Bebidas quentes","hot","Bebidas quentes","Café",1.00,1],["Bebidas quentes","hot","Bebidas quentes","Chá",1.00,2],
    ["Bebidas quentes","hot","Bebidas quentes","Capuccino",1.50,3],["Bebidas quentes","hot","Bebidas quentes","Chocolate Quente",1.50,4],
    ["Bebidas quentes","hot","Bebidas quentes","Ginga",1.00,5],["Bebidas frias","cold","Bebidas frias","Água",1.00,1],
    ["Bebidas frias","cold","Bebidas frias","Sumos",1.50,2],["Bebidas frias","cold","Bebidas frias","Mini",1.00,3],
    ["Sobremesa","food","Sobremesa","Sobremesa",1.00,1]
  ];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE items SET active=FALSE,updated_at=NOW()");
    await client.query("UPDATE categories SET active=FALSE");
    const categoryIds = new Map();
    const stationIds = new Map();
    for (const [categoryName,colour,stationName] of defaults) {
      if (!categoryIds.has(categoryName)) {
        const result = await client.query(
          "INSERT INTO categories(name,colour_class,sort_order,active) VALUES($1,$2,$3,TRUE) RETURNING id",
          [categoryName,colour,categoryIds.size+1]
        );
        categoryIds.set(categoryName,result.rows[0].id);
      }
      if (!stationIds.has(stationName)) {
        const result = await client.query(
          "INSERT INTO stations(name,sort_order,active) VALUES($1,$2,TRUE) ON CONFLICT(name) DO UPDATE SET active=TRUE,sort_order=EXCLUDED.sort_order RETURNING id",
          [stationName,stationIds.size+1]
        );
        stationIds.set(stationName,result.rows[0].id);
      }
    }
    for (const [categoryName,_colour,stationName,itemName,price,position] of defaults) {
      await client.query(
        "INSERT INTO items(category_id,station_id,name,price,stock,sort_order,active) VALUES($1,$2,$3,$4,NULL,$5,TRUE)",
        [categoryIds.get(categoryName),stationIds.get(stationName),itemName,price,position]
      );
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

module.exports = router;
