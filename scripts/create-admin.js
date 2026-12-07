require("dotenv").config();

const crypto = require("node:crypto");
const { promisify } = require("node:util");
const readline = require("node:readline");
const { pool } = require("../src/config/database");

const scrypt = promisify(crypto.scrypt);

function ask(question) {
  return new Promise((resolve) => {
    const terminal = process.stdin;
    if (!terminal.isTTY) {
      const rl = readline.createInterface({ input: terminal, output: process.stdout });
      rl.question(question, (answer) => { rl.close(); resolve(answer); });
      return;
    }
    process.stdout.write(question);
    let value = "";
    const onData = (chunk) => {
      const char = chunk.toString("utf8");
      if (char === "\u0003") {
        process.stdout.write("\n");
        terminal.setRawMode(false);
        terminal.pause();
        process.exit(130);
      }
      if (char === "\r" || char === "\n") {
        process.stdout.write("\n");
        terminal.setRawMode(false);
        terminal.pause();
        terminal.removeListener("data", onData);
        resolve(value);
      } else if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
      } else if (char >= " ") {
        value += char;
      }
    };
    terminal.resume();
    terminal.setRawMode(true);
    terminal.on("data", onData);
  });
}

async function main() {
  const username = (await ask("Administrator username: ")).trim().toLowerCase();
  const password = await ask("Administrator password (hidden): ");
  if (!/^[a-z0-9._-]{3,80}$/.test(username)) {
    throw new Error("Username must be 3-80 characters: letters, numbers, dot, underscore or hyphen.");
  }
  if (password.length < 12 || password.length > 256) {
    throw new Error("Password must contain between 12 and 256 characters.");
  }

  const existing = await pool.query("SELECT 1 FROM users WHERE username = $1", [username]);
  if (existing.rowCount) throw new Error("That username already exists.");

  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  const encoded = "scrypt$" + salt.toString("base64url") + "$" + hash.toString("base64url");
  await pool.query(
    "INSERT INTO users (username, password_hash, role) VALUES ($1, $2, 'administrator')",
    [username, encoded]
  );
  console.log("Administrator account created.");
}

main()
  .catch((error) => {
    console.error("Could not create administrator:", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
