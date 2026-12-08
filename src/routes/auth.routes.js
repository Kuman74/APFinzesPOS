const express = require("express");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { pool } = require("../config/database");
const {
  clearCookie,
  issueSession,
  requireAuth,
  requireCsrf
} = require("../middleware/session");

const { MINUTE, clientIp, createRateLimit, limitByIp, sendRateLimit } = require("../middleware/rate-limit");

const router = express.Router();
const scrypt = promisify(crypto.scrypt);
const loginAttempts = createRateLimit({
  limit: 5,
  windowMs: 15 * MINUTE,
  cooldown: (count) => count === 5 ? 15 * MINUTE : 1000 * (2 ** count)
});
const accountAttempts = createRateLimit({ limit: 20, windowMs: 15 * MINUTE });
const anonymousCsrfLimit = limitByIp({ limit: 60, windowMs: MINUTE }, "Demasiados pedidos de sessão.");
const loginLimitMessage = "Demasiadas tentativas de início de sessão.";

function validPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "base64url");
  const expected = Buffer.from(parts[2], "base64url");
  if (!salt.length || expected.length !== 64) return false;
  return scrypt(password, salt, 64).then((actual) =>
    crypto.timingSafeEqual(actual, expected)
  );
}

router.get("/csrf", (req, res, next) => {
  if (req.sessionId && req.sessionData) return next();
  return anonymousCsrfLimit(req, res, next);
}, async (req, res, next) => {
  try {
    if (req.sessionId && req.sessionData) {
      return res.json({ csrfToken: req.sessionData.csrfToken });
    }
    const session = await issueSession(res, null);
    req.sessionId = session.sid;
    req.sessionData = session.data;
    res.json({ csrfToken: session.data.csrfToken });
  } catch (error) {
    next(error);
  }
});

router.post("/login", requireCsrf, async (req, res, next) => {
  try {
    const { username: suppliedUsername, password: suppliedPassword } = req.body || {};
    const username = typeof suppliedUsername === "string" ? suppliedUsername.trim().toLowerCase() : "";
    const password = typeof suppliedPassword === "string" ? suppliedPassword : "";

    if (username.length < 1 || username.length > 80 || password.length > 256) {
      return res.status(400).json({ error: "Invalid username or password" });
    }
    const attempt = loginAttempts.take(JSON.stringify([clientIp(req), username]));
    if (attempt.retryAfter) return sendRateLimit(res, attempt.retryAfter, loginLimitMessage);

    const accountAttempt = accountAttempts.take(username);
    if (accountAttempt.retryAfter) {
      return sendRateLimit(res, accountAttempt.retryAfter, loginLimitMessage);
    }

    const result = await pool.query(
      "SELECT id, username, password_hash, role FROM users " +
      "WHERE username = $1 AND active = TRUE",
      [username]
    );
    const user = result.rows[0];
    const accepted = user ? await validPassword(password, user.password_hash) : false;

    if (!accepted) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    attempt.clear();
    if (req.sessionId) {
      await pool.query("DELETE FROM sessions WHERE sid = $1", [req.sessionId]);
    }
    const session = await issueSession(res, user.id);
    res.json({
      user: { id: user.id, username: user.username, role: user.role },
      csrfToken: session.data.csrfToken
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post("/logout", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    if (req.sessionId) {
      await pool.query("DELETE FROM sessions WHERE sid = $1", [req.sessionId]);
    }
    clearCookie(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
