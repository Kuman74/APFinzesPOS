const configuredAppName = process.env.POS_APP_NAME?.trim() || "";
const appName = configuredAppName || "POS";
const appBadge = process.env.POS_APP_BADGE?.trim() || "PV";

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function renderBranding(template) {
  const values = { APP_NAME: appName, APP_BADGE: appBadge, CONFIGURED_APP_NAME: configuredAppName };
  return template.replace(/\{\{(APP_NAME|APP_BADGE|CONFIGURED_APP_NAME)\}\}/g, (_token, key) => escapeHtml(values[key]));
}

module.exports = { appName, renderBranding };
