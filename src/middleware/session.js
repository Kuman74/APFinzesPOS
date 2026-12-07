const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { pool } = require("../config/database");

const randomBytes = promisify(crypto.randomBytes);
const SESSION_COOKIE = "apfinzes.sid";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  }
  return secret;
}

function sign(value) {
  return crypto.createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function safeEqual(left, right) {
  const a = Buffer.from(left || "");
  const b = Buffer.from(right || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

function setCookie(res, sid) {
  const value = sid + "." + sign(sid);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", SESSION_COOKIE + "=" + encodeURIComponent(value) +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    Math.floor(SESSION_TTL_MS / 1000) + secure);
}

function clearCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", SESSION_COOKIE +
    "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" + secure);
}

async function createSession(userId) {
  const sid = (await randomBytes(32)).toString("base64url");
  const csrfToken = (await randomBytes(32)).toString("base64url");
  const data = { userId: userId || null, csrfToken };
  const expire = new Date(Date.now() + SESSION_TTL_MS);
  await pool.query(
    "INSERT INTO sessions (sid, sess, expire) VALUES ($1, $2::jsonb, $3)",
    [sid, JSON.stringify(data), expire]
  );
  return { sid, data, expire };
}

async function sessionMiddleware(req, res, next) {
  try {
    const cookie = parseCookie(req.headers.cookie, SESSION_COOKIE);
    if (cookie) {
      const separator = cookie.lastIndexOf(".");
      if (separator > 0) {
        const sid = cookie.slice(0, separator);
        const signature = cookie.slice(separator + 1);
        if (safeEqual(signature, sign(sid))) {
          const result = await pool.query(
            "SELECT s.sess, s.expire, u.id, u.username, u.role " +
            "FROM sessions s LEFT JOIN users u ON u.id = (s.sess->>'userId')::bigint " +
            "WHERE s.sid = $1 AND s.expire > NOW()",
            [sid]
          );
          if (result.rowCount) {
            req.sessionId = sid;
            req.sessionData = result.rows[0].sess;
            if (result.rows[0].id && result.rows[0].active !== false) {
              req.user = {
                id: result.rows[0].id,
                username: result.rows[0].username,
                role: result.rows[0].role
              };
            }
          }
        }
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}

async function issueSession(res, userId) {
  const session = await createSession(userId);
  setCookie(res, session.sid);
  return session;
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  };
}

function requireCsrf(req, res, next) {
  const expectedOrigin = (req.get("x-forwarded-proto") || req.protocol) +
    "://" + req.get("host");
  if (req.get("origin") !== expectedOrigin) {
    return res.status(403).json({ error: "Invalid request origin" });
  }
  const supplied = req.get("x-csrf-token");
  const expected = req.sessionData && req.sessionData.csrfToken;
  if (!expected || !safeEqual(supplied, expected)) {
    return res.status(403).json({ error: "Invalid CSRF token" });
  }
  next();
}

module.exports = {
  SESSION_TTL_MS,
  clearCookie,
  issueSession,
  requireAuth,
  requireCsrf,
  requireRole,
  sessionMiddleware
};
