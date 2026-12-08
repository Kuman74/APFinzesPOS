const express = require("express");
const { pool } = require("../config/database");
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
    const [categories, items, stations] = await Promise.all([
      pool.query("SELECT id, name, colour_class, sort_order, active FROM categories ORDER BY sort_order, id"),
      pool.query("SELECT i.id, i.category_id, i.station_id, i.name, i.price, i.stock, i.sort_order, i.active, s.name AS station_name FROM items i JOIN stations s ON s.id=i.station_id ORDER BY i.category_id, i.sort_order, i.id"),
      pool.query("SELECT id, name, sort_order, active FROM stations ORDER BY sort_order, name")
    ]);
    res.json({ categories: categories.rows, items: items.rows, stations: stations.rows });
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

router.post("/items", ...write, async (req, res, next) => {
  const { categoryId, name, price, stock = null, stationName, sortOrder = 0 } = req.body || {};
  if (!/^\d+$/.test(String(categoryId)) || !validName(name, 160) || !validPrice(price) || !validStock(stock)) {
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

router.put("/items/:id", ...write, async (req, res, next) => {
  const { categoryId, name, price, stock = null, stationName, sortOrder = 0, active = true } = req.body || {};
  if (!/^\d+$/.test(String(categoryId)) || !validName(name, 160) || !validPrice(price) || !validStock(stock) || typeof active !== "boolean") {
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

// Sales dashboard, aggregates and order history
router.get("/sales", ...admin, async (_req, res, next) => {
  try {
    const [stats, stock, byItem, byCategory, byStation, recent] = await Promise.all([
      pool.query("SELECT COALESCE(SUM(total) FILTER (WHERE status='completed'),0) AS total_sales, COUNT(*) FILTER (WHERE status='completed') AS order_count, COALESCE(SUM(total) FILTER (WHERE status='completed' AND created_at::date=CURRENT_DATE),0) AS today_sales, COUNT(*) FILTER (WHERE status='completed' AND created_at::date=CURRENT_DATE) AS today_orders, COALESCE((SELECT SUM(quantity) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='completed'),0) AS items_sold, COALESCE(AVG(total) FILTER (WHERE status='completed'),0) AS average_order FROM orders"),
      pool.query("SELECT id,name,stock FROM items WHERE stock IS NOT NULL ORDER BY name"),
      pool.query("SELECT item_name AS name,SUM(quantity)::int AS quantity,SUM(line_total) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='completed' GROUP BY item_name ORDER BY revenue DESC"),
      pool.query("SELECT category_name AS name,SUM(quantity)::int AS quantity,SUM(line_total) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='completed' GROUP BY category_name ORDER BY revenue DESC"),
      pool.query("SELECT station_name AS name,SUM(quantity)::int AS quantity,SUM(line_total) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='completed' GROUP BY station_name ORDER BY revenue DESC"),
      pool.query("SELECT o.id,o.order_number,o.status,o.total,o.created_at,u.username,COALESCE(json_agg(json_build_object('name',oi.item_name,'quantity',oi.quantity) ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN users u ON u.id=o.created_by LEFT JOIN order_items oi ON oi.order_id=o.id GROUP BY o.id,u.username ORDER BY o.created_at DESC LIMIT 30")
    ]);
    res.json({ stats: stats.rows[0], stock: stock.rows, byItem: byItem.rows, byCategory: byCategory.rows, byStation: byStation.rows, recent: recent.rows });
  } catch (error) { next(error); }
});

router.post("/sales/:id/cancel", ...write, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query("SELECT id,status FROM orders WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!order.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Pedido não encontrado." });
    }
    if (order.rows[0].status === "cancelled") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Este pedido já foi anulado." });
    }
    const lines = await client.query("SELECT item_id,quantity FROM order_items WHERE order_id=$1 AND item_id IS NOT NULL", [req.params.id]);
    for (const line of lines.rows) {
      await client.query("UPDATE items SET stock=stock+$1,updated_at=NOW() WHERE id=$2 AND stock IS NOT NULL", [line.quantity,line.item_id]);
    }
    await client.query("UPDATE orders SET status='cancelled',cancelled_by=$1,cancelled_at=NOW() WHERE id=$2", [req.user.id,req.params.id]);
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally { client.release(); }
});

// Settings
router.get("/settings", ...admin, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT key,value FROM settings");
    const settings = Object.fromEntries(result.rows.map((row) => [row.key,row.value]));
    res.json({ settings });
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

module.exports = router;
