const { pool } = require("../config/database");

function cancelSale({ ownOnly }) {
  return async (req, res, next) => {
    const id = req.params.id;
    if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
      return res.status(400).json({ error: "Identificador de venda inválido." });
    }

    const owner = ownOnly ? req.user.id : null;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const order = await client.query(
        "SELECT status FROM orders WHERE id=$1 AND ($2::bigint IS NULL OR created_by=$2) FOR UPDATE",
        [id, owner]
      );
      if (!order.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pedido não encontrado." });
      }
      if (order.rows[0].status === "cancelled") {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Este pedido já foi anulado." });
      }

      // Acquire item locks in the same order as checkout.
      const lines = await client.query(
        "SELECT item_id, SUM(quantity)::int AS quantity FROM order_items " +
        "WHERE order_id=$1 AND item_id IS NOT NULL GROUP BY item_id ORDER BY item_id",
        [id]
      );
      for (const line of lines.rows) {
        await client.query(
          "UPDATE items SET stock=stock+$1,updated_at=NOW() WHERE id=$2 AND stock IS NOT NULL",
          [line.quantity, line.item_id]
        );
      }
      await client.query(
        "UPDATE orders SET status='cancelled',cancelled_by=$1,cancelled_at=NOW() WHERE id=$2",
        [req.user.id, id]
      );
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  };
}

module.exports = { cancelSale };
