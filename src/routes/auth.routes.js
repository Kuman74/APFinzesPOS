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

const router = express.Router();
const scrypt = promisify(crypto.scrypt);
const loginAttempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function getAttemptKey(req, username) {
  return (req.ip || "unknown") + ":" + String(username || "").toLowerCase();
}

function isRateLimited(key) {
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 0, resetAt: now + WINDOW_MS });
    return false;
  }
  return current.count >= MAX_ATTEMPTS;
}

function recordFailure(key) {
  const entry = loginAttempts.get(key) || { count: 0, resetAt: Date.now() + WINDOW_MS };
  entry.count += 1;
  loginAttempts.set(key, entry);
  if (loginAttempts.size > 2000) {
    for (const [candidate, value] of loginAttempts) {
      if (value.resetAt <= Date.now()) loginAttempts.delete(candidate);
    }
  }
}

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

router.get("/csrf", async (req, res, next) => {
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
    const username = String(req.body.username || "").trim().toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const key = getAttemptKey(req, username);

    if (username.length < 1 || username.length > 80 || password.length > 256) {
      return res.status(400).json({ error: "Invalid username or password" });
    }
    if (isRateLimited(key)) {
      return res.status(429).json({ error: "Too many login attempts. Try again later." });
    }

    const result = await pool.query(
      "SELECT id, username, password_hash, role FROM users " +
      "WHERE username = $1 AND active = TRUE",
      [username]
    );
    const user = result.rows[0];
    const accepted = user ? await validPassword(password, user.password_hash) : false;

    if (!accepted) {
      recordFailure(key);
      return res.status(401).json({ error: "Invalid username or password" });
    }

    loginAttempts.delete(key);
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
