const express = require("express");
const helmet = require("helmet");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const { renderBranding } = require("./config/branding");
const { MINUTE, limitByIp } = require("./middleware/rate-limit");
const authRoutes = require("./routes/auth.routes");
const catalogRoutes = require("./routes/catalog.routes");
const orderRoutes = require("./routes/orders.routes");
const adminRoutes = require("./routes/admin.routes");
const {
  requireAuth,
  requireRole,
  sessionMiddleware
} = require("./middleware/session");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:"]
    }
  }
}));
app.use("/api", limitByIp({ limit: 600, windowMs: MINUTE }, "Demasiados pedidos à API."));
app.post("/api/auth/login", limitByIp(
  { limit: 30, windowMs: 15 * MINUTE }, "Demasiadas tentativas de início de sessão."
));
app.use(express.json({ limit: "10mb" }));
app.use(sessionMiddleware);

const publicDirectory = path.join(__dirname, "..", "public");
const pages = Object.fromEntries(["login", "index", "admin"].map((page) => [
  page, renderBranding(readFileSync(path.join(publicDirectory, page + ".html"), "utf8"))
]));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", service: "apfinzespos" });
});

app.use("/api/auth", authRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes);

app.get("/login", (req, res) => {
  if (req.user) return res.redirect("/");
  res.type("html").send(pages.login);
});

app.get("/", (req, res) => {
  if (!req.user) return res.redirect("/login");
  res.type("html").send(pages.index);
});

app.get("/admin", requireAuth, requireRole("administrator"), (_req, res) => {
  res.type("html").send(pages.admin);
});

app.get("/index.html", requireAuth, (_req, res) => {
  res.type("html").send(pages.index);
});

app.use("/css", express.static(path.join(publicDirectory, "css"), {
  index: false,
  etag: true,
  maxAge: process.env.NODE_ENV === "production" ? "1h" : 0
}));
app.use("/fonts", express.static(path.join(publicDirectory, "fonts"), {
  index: false,
  etag: true,
  maxAge: process.env.NODE_ENV === "production" ? "1h" : 0
}));
app.use("/js", express.static(path.join(publicDirectory, "js"), {
  index: false,
  etag: true,
  maxAge: process.env.NODE_ENV === "production" ? "1h" : 0
}));

app.use("/api", requireAuth, (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

module.exports = { app };
