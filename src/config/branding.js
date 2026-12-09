const appName = process.env.POS_APP_NAME?.trim() || "POS";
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
  const values = { APP_NAME: appName, APP_BADGE: appBadge };
  return template.replace(/\{\{(APP_NAME|APP_BADGE)\}\}/g, (_token, key) => escapeHtml(values[key]));
}

module.exports = { appName, renderBranding };
