const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attemptsByIp = new Map();

export function loginRateLimit(req, res, next) {
  const now = Date.now();
  for (const [ip, record] of attemptsByIp) {
    if (record.windowEndsAt <= now) attemptsByIp.delete(ip);
  }

  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  let record = attemptsByIp.get(ip);
  if (!record || record.windowEndsAt <= now) {
    record = { count: 0, windowEndsAt: now + WINDOW_MS };
  }
  record.count += 1;
  attemptsByIp.set(ip, record);

  if (record.count > MAX_ATTEMPTS) {
    res.set("Retry-After", String(Math.ceil((record.windowEndsAt - now) / 1000)));
    return res.status(429).json({
      message: "Too many login attempts. Please try again later.",
    });
  }

  next();
}
