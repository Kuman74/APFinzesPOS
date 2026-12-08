const express = require("express");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/session");

const router = express.Router();

router.get("/", requireAuth, async (_req, res, next) => {
  try {
    const [categoriesResult, itemsResult, settingsResult, activeEventResult] = await Promise.all([
      pool.query(
        "SELECT id, name, colour_class, sort_order " +
        "FROM categories WHERE active = TRUE " +
        "ORDER BY sort_order, name"
      ),
      pool.query(
        "SELECT i.id, i.category_id, c.name AS category_name, " +
        "c.colour_class, i.station_id, s.name AS station_name, " +
        "i.name, i.price, i.stock " +
        "FROM items i " +
        "JOIN categories c ON c.id = i.category_id " +
        "JOIN stations s ON s.id = i.station_id " +
        "WHERE i.active = TRUE AND c.active = TRUE AND s.active = TRUE " +
        "ORDER BY c.sort_order, i.sort_order, i.name"
      ),
      pool.query("SELECT key, value FROM settings WHERE key IN ('currency','ticket_header')"),
      pool.query("SELECT id,name,start_date,end_date FROM events WHERE status='active' LIMIT 1")
    ]);

    const settings = Object.fromEntries(settingsResult.rows.map((row) => [row.key, row.value]));
    res.json({
      categories: categoriesResult.rows,
      items: itemsResult.rows,
      settings,
      activeEvent: activeEventResult.rows[0] || null
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
