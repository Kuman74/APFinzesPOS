const express = require("express");
const { pool } = require("../config/database");
const { cancelSale } = require("../services/cancel-sale");
const { requireAuth, requireCsrf } = require("../middleware/session");

const router = express.Router();
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toCents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error("Invalid price stored in database");
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
}

router.post("/", requireAuth, requireCsrf, async (req, res, next) => {
  const idempotencyKey = String(req.body.idempotencyKey || "");
  const requestedItems = req.body.items;

  if (!UUID_PATTERN.test(idempotencyKey)) {
    return res.status(400).json({ error: "Identificador de venda inválido." });
  }
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 100) {
    return res.status(400).json({ error: "O pedido não contém artigos válidos." });
  }

  const quantities = new Map();
  for (const entry of requestedItems) {
    const id = String(entry && entry.itemId || "");
    const quantity = Number(entry && entry.quantity);
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999) {
      return res.status(400).json({ error: "Artigo ou quantidade inválida." });
    }
    quantities.set(id, (quantities.get(id) || 0) + quantity);
  }
  if (quantities.size !== requestedItems.length ||
      [...quantities.values()].some((quantity) => quantity > 999)) {
    return res.status(400).json({ error: "O pedido contém artigos repetidos ou quantidades inválidas." });
  }

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const existing = await client.query(
      "SELECT id, order_number, total, created_at FROM orders WHERE idempotency_key = $1",
      [idempotencyKey]
    );
    if (existing.rowCount) {
      const order = existing.rows[0];
      const lines = await client.query(
        "SELECT item_name, category_name, station_name, unit_price, quantity, line_total " +
        "FROM order_items WHERE order_id = $1 ORDER BY id",
        [order.id]
      );
      await client.query("COMMIT");
      transactionOpen = false;
      return res.json({
        replayed: true,
        order: { ...order, items: lines.rows }
      });
    }

    const ids = [...quantities.keys()].sort((a, b) => BigInt(a) < BigInt(b) ? -1 : 1);
    const products = await client.query(
      "SELECT i.id, i.name, i.price, i.stock, i.active, " +
      "c.name AS category_name, c.active AS category_active, " +
      "s.name AS station_name, s.active AS station_active " +
      "FROM items i JOIN categories c ON c.id = i.category_id " +
      "JOIN stations s ON s.id = i.station_id " +
      "WHERE i.id = ANY($1::bigint[]) ORDER BY i.id FOR UPDATE OF i",
      [ids]
    );

    if (products.rowCount !== ids.length) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return res.status(409).json({ error: "Um ou mais artigos já não estão disponíveis." });
    }

    let totalCents = 0;
    const lines = [];
    for (const product of products.rows) {
      if (!product.active || !product.category_active || !product.station_active) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(409).json({ error: product.name + " já não está disponível." });
      }
      const quantity = quantities.get(String(product.id));
      if (product.stock !== null && Number(product.stock) < quantity) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(409).json({
          error: "Stock insuficiente para " + product.name + ". Disponível: " + product.stock + "."
        });
      }
      const unitCents = toCents(product.price);
      const lineCents = unitCents * quantity;
      totalCents += lineCents;
      lines.push({
        itemId: product.id,
        itemName: product.name,
        categoryName: product.category_name,
        stationName: product.station_name,
        unitCents,
        quantity,
        lineCents
      });
    }

    const setting = await client.query(
      "SELECT value FROM settings WHERE key = 'next_order_number' FOR UPDATE"
    );
    if (!setting.rowCount) throw new Error("Missing next_order_number setting");
    const orderNumber = Number(setting.rows[0].value);
    if (!Number.isSafeInteger(orderNumber) || orderNumber < 1) {
      throw new Error("Invalid next_order_number setting");
    }

    // Lock the active event while creating the order so an event cannot be closed
    // halfway through checkout. No active event means an ordinary, unassigned sale.
    const activeEvent = await client.query(
      "SELECT id FROM events WHERE status='active' FOR SHARE"
    );
    const eventId = activeEvent.rowCount ? activeEvent.rows[0].id : null;

    const orderResult = await client.query(
      "INSERT INTO orders (order_number, total, idempotency_key, created_by, event_id) " +
      "VALUES ($1, $2, $3, $4, $5) RETURNING id, order_number, total, created_at, event_id",
      [orderNumber, (totalCents / 100).toFixed(2), idempotencyKey, req.user.id, eventId]
    );
    const order = orderResult.rows[0];

    for (const line of lines) {
      await client.query(
        "INSERT INTO order_items " +
        "(order_id, item_id, item_name, category_name, station_name, unit_price, quantity, line_total) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [
          order.id, line.itemId, line.itemName, line.categoryName, line.stationName,
          (line.unitCents / 100).toFixed(2), line.quantity, (line.lineCents / 100).toFixed(2)
        ]
      );
      await client.query(
        "UPDATE items SET stock = stock - $1, updated_at = NOW() " +
        "WHERE id = $2 AND stock IS NOT NULL",
        [line.quantity, line.itemId]
      );
    }

    await client.query(
      "UPDATE settings SET value = to_jsonb($1::integer), updated_at = NOW() " +
      "WHERE key = 'next_order_number'",
      [orderNumber + 1]
    );

    await client.query("COMMIT");
    transactionOpen = false;

    const tickets = new Map();
    for (const line of lines) {
      if (!tickets.has(line.stationName)) tickets.set(line.stationName, []);
      tickets.get(line.stationName).push({
        name: line.itemName,
        quantity: line.quantity
      });
    }

    res.status(201).json({
      replayed: false,
      order: {
        ...order,
        items: lines.map((line) => ({
          item_name: line.itemName,
          category_name: line.categoryName,
          station_name: line.stationName,
          unit_price: (line.unitCents / 100).toFixed(2),
          quantity: line.quantity,
          line_total: (line.lineCents / 100).toFixed(2)
        }))
      },
      tickets: [...tickets.entries()].map(([station, items]) => ({ station, items }))
    });
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505" && error.constraint === "orders_idempotency_key_key") {
      const existing = await pool.query(
        "SELECT id, order_number, total, created_at FROM orders WHERE idempotency_key = $1",
        [idempotencyKey]
      );
      if (existing.rowCount) {
        const order = existing.rows[0];
        const lines = await pool.query(
          "SELECT item_name, category_name, station_name, unit_price, quantity, line_total " +
          "FROM order_items WHERE order_id = $1 ORDER BY id",
          [order.id]
        );
        return res.json({ replayed: true, order: { ...order, items: lines.rows } });
      }
    }
    next(error);
  } finally {
    client.release();
  }
});

router.post("/:id/cancel", requireAuth, requireCsrf, cancelSale({ ownOnly: true }));

module.exports = router;
