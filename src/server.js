require("dotenv").config();

const { app } = require("./app");
const { appName } = require("./config/branding");

const port = Number.parseInt(process.env.PORT || "3000", 10);
const host = process.env.IP || process.env.HOST || "127.0.0.1";

const server = app.listen(port, host, () => {
  console.log(appName + " listening on " + host + ":" + port);
});

function shutdown(signal) {
  console.log(signal + " received; shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
