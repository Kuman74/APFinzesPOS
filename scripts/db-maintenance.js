const fs = require("node:fs");
const path = require("node:path");

const [operation, confirmation, ...extra] = process.argv.slice(2);
const reset = operation === "reset";
const valid = extra.length === 0 && (
  (reset && confirmation === "--confirm") ||
  (operation === "seed-menu" && confirmation === undefined)
);

if (!valid) {
  console.error("Usage: npm run db:reset -- --confirm | npm run db:seed-menu");
  process.exitCode = 1;
} else {
  require("dotenv").config();
  const { pool } = require("../src/config/database");

  async function maintainDatabase() {
    const file = reset
      ? path.join(__dirname, "reset-data.sql")
      : path.join(__dirname, "..", "migrations", "002_seed_menu.sql");
    const sql = fs.readFileSync(file, "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (!reset) {
        await client.query("LOCK TABLE categories, items, stations IN SHARE ROW EXCLUSIVE MODE");
        const { rows } = await client.query(
          "SELECT EXISTS (SELECT 1 FROM categories) OR EXISTS (SELECT 1 FROM items) " +
          "OR EXISTS (SELECT 1 FROM stations) AS populated"
        );
        if (rows[0].populated) {
          throw new Error("The catalogue is not empty. No default items were added.");
        }
      }
      await client.query(sql);
      await client.query("COMMIT");
      console.log(reset
        ? "Application data cleared. Run npm run admin:create to create an administrator."
        : "Default menu loaded.");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  maintainDatabase()
    .catch((error) => {
      console.error("Database maintenance failed:", error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
