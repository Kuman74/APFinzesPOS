const MINUTE = 60_000;

function createRateLimit({ limit, windowMs, cooldown = () => 0 }) {
  const entries = new Map();
  let nextSweep = 0;

  return {
    take(key, now = Date.now()) {
      if (now >= nextSweep) {
        for (const [candidate, entry] of entries) {
          if (entry.expiresAt <= now) entries.delete(candidate);
        }
        nextSweep = now + MINUTE;
      }

      let entry = entries.get(key);
      if (!entry || entry.expiresAt <= now) {
        if (!entry && entries.size >= 10_000) {
          return { retryAfter: Math.max(1, Math.ceil((nextSweep - now) / 1000)) };
        }

        entry = { count: 0, expiresAt: now + windowMs, readyAt: now };
        entries.set(key, entry);
      }

      const blockedUntil = entry.count >= limit ? entry.expiresAt : entry.readyAt;
      if (blockedUntil > now) {
        return { retryAfter: Math.ceil((blockedUntil - now) / 1000) };
      }

      entry.count += 1;
      entry.readyAt = now + cooldown(entry.count);
      entry.expiresAt = Math.max(entry.expiresAt, entry.readyAt);
      return { clear() { if (entries.get(key) === entry) entries.delete(key); } };
    }
  };
}

function sendRateLimit(res, retryAfter, message) {
  return res.set("Retry-After", String(retryAfter)).status(429).json({
    error: message + " Tente novamente dentro de " + retryAfter + " s."
  });
}

function limitByIp(options, message) {
  const limiter = createRateLimit(options);
  return (req, res, next) => {
    const { retryAfter } = limiter.take(clientIp(req));
    if (retryAfter) return sendRateLimit(res, retryAfter, message);
    next();
  };
}

function clientIp(req) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

module.exports = { MINUTE, clientIp, createRateLimit, limitByIp, sendRateLimit };
