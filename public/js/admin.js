"use strict";

const contentEl = document.getElementById("admin-content");
const feedbackEl = document.getElementById("admin-feedback");
let activeTab = "menu";
let menuData = null;
let salesData = null;
let settingsData = null;
let usersData = null;
let eventsData = null;
let salesFilters = {};
let tabRequest = 0;

function salesQuery(filters = salesFilters) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return query.size ? "?" + query : "";
}

async function api(url, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  const response = await fetch(url, { credentials: "same-origin", ...options, headers });
  if (response.status === 401) { window.location.assign("/login?expired=1"); throw new Error("Sessão expirada."); }
  if (response.status === 403) throw new Error("Não tem permissões para esta operação.");
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Não foi possível concluir a operação.");
  }
  return response.status === 204 ? null : response.json();
}
async function mutate(url, method, body) {
  const csrf = await api("/api/auth/csrf");
  return api(url, {
    method,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.csrfToken },
    body: JSON.stringify(body || {})
  });
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}
function money(value) {
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(Number(value || 0));
}
function message(text, isError = false) {
  feedbackEl.textContent = text;
  feedbackEl.dataset.tone = isError ? "error" : "";
}
async function loadTab(tab = activeTab, filters = salesFilters) {
  const request = ++tabRequest;
  activeTab = tab;
  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
  });
  contentEl.innerHTML = '<p class="loading">A carregar…</p>';
  try {
    if (tab === "menu") {
      const data = await api("/api/admin/menu");
      if (request !== tabRequest) return;
      menuData = data;
      renderMenu();
    } else if (tab === "events") {
      const data = await api("/api/admin/events");
      if (request !== tabRequest) return;
      eventsData = data;
      renderEvents();
    } else if (tab === "sales") {
      const data = await api("/api/admin/sales" + salesQuery(filters));
      if (request !== tabRequest) return;
      salesData = data;
      salesFilters = filters;
      renderSales();
    } else if (tab === "users") {
      const data = await api("/api/admin/users");
      if (request !== tabRequest) return;
      usersData = data;
      renderUsers();
    } else {
      const data = await api("/api/admin/settings");
      if (request !== tabRequest) return;
      settingsData = data;
      renderSettings();
    }
    message("");
  } catch (error) {
    if (request !== tabRequest) return;
    if (tab === "sales" && salesData) renderSales();
    else contentEl.textContent = error.message;
    message(error.message, true);
  }
}
function renderMenu() {
  const categories = menuData.categories.filter((c) => c.active);
  let html = '<div class="admin-toolbar"><p class="muted">Edite os dados e guarde cada categoria ou artigo. Stock vazio significa ilimitado.</p><button class="button button--primary" data-action="add-category">+ Categoria</button></div>';
  for (const category of categories) {
    const items = menuData.items.filter((item) => item.category_id === category.id && item.active);
    html += `<article class="admin-card">
      <div class="admin-category-head">
        <label>Categoria<input data-field="category-name" data-id="${category.id}" value="${esc(category.name)}"></label>
        <label>Cor<select data-field="category-colour" data-id="${category.id}">
          <option value="food" ${category.colour_class === "food" ? "selected" : ""}>Amarelo</option>
          <option value="hot" ${category.colour_class === "hot" ? "selected" : ""}>Vermelho</option>
          <option value="cold" ${category.colour_class === "cold" ? "selected" : ""}>Azul</option>
        </select></label>
        <div class="admin-actions">
          <button class="button button--primary" data-action="save-category" data-id="${category.id}">Guardar</button>
          <button class="button" data-action="move-category" data-id="${category.id}" data-direction="-1" aria-label="Mover para cima">↑</button>
          <button class="button" data-action="move-category" data-id="${category.id}" data-direction="1" aria-label="Mover para baixo">↓</button>
          <button class="button button--danger" data-action="delete-category" data-id="${category.id}">Apagar</button>
        </div>
      </div>
      <div class="admin-items">
      ${items.map((item) => `<div class="admin-item" data-item-row="${item.id}">
        <label>Nome<input data-field="item-name" data-id="${item.id}" value="${esc(item.name)}"></label>
        <label>Preço (€)<input type="number" min="0" step="0.05" data-field="item-price" data-id="${item.id}" value="${Number(item.price).toFixed(2)}"></label>
        <label>Stock<input type="number" min="0" step="1" placeholder="∞" data-field="item-stock" data-id="${item.id}" value="${item.stock === null ? "" : item.stock}"></label>
        <label>Posto<input data-field="item-station" data-id="${item.id}" value="${esc(item.station_name)}" list="station-options"></label>
        <label>Categoria<select data-field="item-category" data-id="${item.id}">${categories.map((c) => `<option value="${c.id}" ${c.id === item.category_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
        <div class="admin-actions">
          <button class="button button--primary" data-action="save-item" data-id="${item.id}">Guardar</button>
          <button class="button" data-action="move-item" data-id="${item.id}" data-category-id="${category.id}" data-direction="-1" aria-label="Mover para cima">↑</button>
          <button class="button" data-action="move-item" data-id="${item.id}" data-category-id="${category.id}" data-direction="1" aria-label="Mover para baixo">↓</button>
          <button class="button button--danger" data-action="delete-item" data-id="${item.id}">Apagar</button>
        </div>
      </div>`).join("")}
      </div>
      <button class="button" data-action="add-item" data-category-id="${category.id}">+ Artigo</button>
    </article>`;
  }
  html += `<datalist id="station-options">${menuData.stations.filter((s) => s.active).map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>`;
  contentEl.innerHTML = html;
}
function renderEvents() {
  const active = eventsData.events.find((event) => event.status === "active");
  const cards = eventsData.events.map((event) => {
    const status = event.status === "active" ? "Ativo" : event.status === "closed" ? "Terminado" : "Planeado";
    const dates = new Date(event.start_date).toLocaleDateString("pt-PT") + " – " + new Date(event.end_date).toLocaleDateString("pt-PT");
    return `<article class="admin-card event-card">
      <div class="event-card__heading"><div><h2>${esc(event.name)}</h2><p class="muted">${dates}</p></div><span class="event-status event-status--${event.status}">${status}</span></div>
      <div class="admin-stats">
        <div class="admin-stat"><span>Vendas</span><strong>${money(event.revenue)}</strong></div>
        <div class="admin-stat"><span>Pedidos concluídos</span><strong>${Number(event.order_count)}</strong></div>
        <div class="admin-stat"><span>Artigos vendidos</span><strong>${Number(event.items_sold)}</strong></div>
      </div>
      ${event.status === "planned" ? `<button class="button button--primary" data-action="activate-event" data-id="${event.id}" ${active ? "disabled" : ""}>Iniciar evento</button>` : ""}
      ${event.status === "active" ? `<button class="button button--danger" data-action="close-event" data-id="${event.id}">Terminar evento</button>` : ""}
    </article>`;
  }).join("");
  contentEl.innerHTML = `<section class="admin-card">
    <h2>Criar evento</h2>
    <p class="muted">Um evento pode durar um ou vários dias. As datas são informativas; o registo de vendas começa quando o evento é iniciado manualmente.</p>
    <div class="event-create-form">
      <label>Nome<input id="event-name" maxlength="160" placeholder="Ex.: Festa de Natal"></label>
      <label>Data de início<input id="event-start" type="date" required></label>
      <label>Data de fim<input id="event-end" type="date" required></label>
      <button class="button button--primary" data-action="create-event">Criar evento</button>
    </div>
    ${active ? `<p class="event-active-note">Evento ativo: <strong>${esc(active.name)}</strong>. Novas vendas serão associadas a este evento.</p>` : '<p class="muted">Não existe nenhum evento ativo. As vendas serão registadas como “Sem evento”.</p>'}
  </section>
  <div class="event-list">${cards || '<section class="admin-card">Ainda não existem eventos.</section>'}</div>
  <section class="admin-card"><h2>Vendas sem evento</h2><div class="admin-stats">
    <div class="admin-stat"><span>Vendas</span><strong>${money(eventsData.unassigned.revenue)}</strong></div>
    <div class="admin-stat"><span>Pedidos concluídos</span><strong>${Number(eventsData.unassigned.order_count)}</strong></div>
  </div></section>`;
}
function renderTable(title, rows) {
  return `<section class="admin-card"><h2>${title}</h2><div class="admin-table-wrap"><table class="admin-table">
    <thead><tr><th>Nome</th><th class="numeric">Unidades</th><th class="numeric">Total</th></tr></thead>
    <tbody>${rows.length ? rows.map((row) => `<tr><td>${esc(row.name)}</td><td class="numeric">${Number(row.quantity)}</td><td class="numeric">${money(row.revenue)}</td></tr>`).join("") : '<tr><td colspan="3">Sem vendas.</td></tr>'}</tbody>
  </table></div></section>`;
}
function renderSales() {
  const s = salesData.stats;
  const stats = [
    ["Vendas no período", money(s.total_sales)],
    ["Vendas hoje", money(s.today_sales)],
    ["Pedidos", Number(s.order_count)],
    ["Artigos vendidos", Number(s.items_sold)],
    ["Média por pedido", money(s.average_order)]
  ];
  const { from = "", to = "", event = "" } = salesFilters;
  const eventOptions = [
    { id: "", name: "Todos os eventos" },
    { id: "none", name: "Sem evento" },
    ...(salesData.events || []).map((entry) => ({
      id: String(entry.id),
      name: entry.name + " (" + entry.start_date.split("-").reverse().join("/") + ")"
    }))
  ];
  let html = `<form class="admin-card sales-filters" id="sales-filters">
    <h2>Filtros de vendas</h2>
    <div class="sales-filters__fields">
      <label>Evento<select name="event">${eventOptions.map((option) =>
        `<option value="${esc(option.id)}"${option.id === event ? " selected" : ""}>${esc(option.name)}</option>`
      ).join("")}</select></label>
      <label>De<input type="date" name="from" value="${esc(from)}"></label>
      <label>Até<input type="date" name="to" value="${esc(to)}"></label>
      <div class="admin-actions">
        <button class="button button--primary" type="submit">Aplicar filtros</button>
        <button class="button" type="submit" value="clear" formnovalidate>Limpar</button>
      </div>
    </div>
  </form>`;
  html += '<div class="admin-stats">' + stats.map(([label, value]) => `<div class="admin-stat"><span>${label}</span><strong>${value}</strong></div>`).join("") + '</div>';
  const itemMax = Math.max(1, ...salesData.byItem.map((row) => Number(row.quantity)));
  if (salesData.byItem.length) {
    html += '<section class="admin-card sales-chart"><h2>Unidades vendidas por artigo</h2>' +
      salesData.byItem.slice(0, 8).map((row) =>
        '<label>' + esc(row.name) + ' · ' + Number(row.quantity) +
        '<meter min="0" max="' + itemMax + '" value="' + Number(row.quantity) + '"></meter></label>'
      ).join("") + '</section>';
  }
  html += renderTable("Vendas por artigo", salesData.byItem);
  html += renderTable("Vendas por categoria", salesData.byCategory);
  html += renderTable("Vendas por posto", salesData.byStation);
  html += `<section class="admin-card"><h2>Stock atual</h2><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Artigo</th><th class="numeric">Stock</th></tr></thead><tbody>${salesData.stock.map((item) => `<tr><td>${esc(item.name)}</td><td class="numeric">${Number(item.stock)}</td></tr>`).join("") || '<tr><td colspan="2">Não existem artigos com stock limitado.</td></tr>'}</tbody></table></div></section>`;
  html += `<section class="admin-card"><div class="admin-toolbar"><h2>Últimos pedidos</h2><button class="button" data-action="export-csv">Exportar CSV</button></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Pedido</th><th>Data</th><th>Evento</th><th>Artigos</th><th>Estado</th><th class="numeric">Total</th><th></th></tr></thead><tbody>
  ${salesData.recent.map((order) => `<tr><td>#${esc(order.order_number)}</td><td>${esc(new Date(order.created_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" }))}</td><td>${esc(order.event_name || "Sem evento")}</td><td>${order.items.map((item) => esc(item.quantity) + " × " + esc(item.name)).join(", ")}</td><td>${order.status === "completed" ? "Concluído" : "Anulado"}</td><td class="numeric">${money(order.total)}</td><td>${order.status === "completed" ? `<button class="button button--danger" data-action="cancel-order" data-id="${order.id}">Anular</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="7">Não existem pedidos para os filtros selecionados.</td></tr>'}
  </tbody></table></div><p class="muted">A anulação repõe o stock dos artigos que ainda existem e têm stock limitado.</p></section>`;
  contentEl.innerHTML = html;
}
function renderUsers() {
  const rows = usersData.users.map((user) => {
    const isSelf = String(user.id) === String(window.currentAdminId);
    return `<tr>
      <td><strong>${esc(user.username)}</strong><small class="muted">Criado em ${esc(new Date(user.created_at).toLocaleDateString("pt-PT"))}</small></td>
      <td><select data-user-role="${user.id}" aria-label="Perfil de ${esc(user.username)}" ${isSelf ? "disabled" : ""}>
        <option value="operator" ${user.role === "operator" ? "selected" : ""}>Operador</option>
        <option value="administrator" ${user.role === "administrator" ? "selected" : ""}>Administrador</option>
      </select></td>
      <td><label class="user-active"><input type="checkbox" data-user-active="${user.id}" ${user.active ? "checked" : ""} ${isSelf ? "disabled" : ""}> Ativo</label></td>
      <td><div class="admin-actions"><button class="button button--primary" data-action="save-user" data-id="${user.id}">Guardar</button>
      <button class="button" data-action="reset-user-password" data-id="${user.id}">Alterar palavra-passe</button></div></td>
    </tr>`;
  }).join("");
  contentEl.innerHTML = `<section class="admin-card">
    <h2>Criar utilizador</h2>
    <p class="muted">Os nomes de utilizador aceitam letras minúsculas, números, ponto, hífen e underscore. A palavra-passe deve ter pelo menos 12 caracteres.</p>
    <div class="user-create-form">
      <label>Nome de utilizador<input id="new-user-name" maxlength="80" autocomplete="off" placeholder="ex.: operador1"></label>
      <label>Palavra-passe inicial<input id="new-user-password" type="password" minlength="12" maxlength="256" autocomplete="new-password"></label>
      <label>Perfil<select id="new-user-role"><option value="operator">Operador</option><option value="administrator">Administrador</option></select></label>
      <button class="button button--primary" data-action="create-user">Criar utilizador</button>
    </div>
  </section>
  <section class="admin-card"><h2>Contas existentes</h2><div class="admin-table-wrap"><table class="admin-table">
    <thead><tr><th>Utilizador</th><th>Perfil</th><th>Estado</th><th>Operações</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="4">Não existem utilizadores.</td></tr>'}</tbody>
  </table></div><p class="muted">Desativar uma conta termina as sessões existentes. A última conta de administrador ativa não pode ser desativada ou convertida em operador.</p></section>`;
}
function renderSettings() {
  const s = settingsData.settings;
  contentEl.innerHTML = `<section class="admin-card settings-card">
    <h2>Definições gerais</h2>
    <label>Moeda<input id="setting-currency" maxlength="5" value="${esc(s.currency ?? "€")}"></label>
    <label>Texto no topo das senhas<input id="setting-header" maxlength="160" value="${esc(s.ticket_header ?? "")}"></label>
    <label>Próximo número de pedido<input id="setting-next" type="number" min="1" step="1" value="${esc(s.next_order_number ?? 1)}"></label>
    <button class="button button--primary" data-action="save-settings">Guardar definições</button>
  </section>
  <section class="admin-card"><h2>Backup</h2><p class="muted">Guardar uma cópia da configuração, menu, stock e histórico de vendas.</p><div class="admin-actions"><button class="button button--primary" data-action="download-backup">Guardar backup</button><button class="button" data-action="choose-backup">Restaurar backup</button><input id="backup-file" type="file" accept=".json,application/json" hidden></div></section>
  <section class="admin-card"><h2>Menu original</h2><p class="muted">Repõe as categorias e artigos iniciais. Mantém o histórico de vendas.</p><button class="button button--danger" data-action="reset-menu">Repor menu original</button></section>`;
}
function exportCsv() {
  window.location.assign("/api/admin/sales/export" + salesQuery());
}
async function saveCategory(id) {
  const name = document.querySelector(`[data-field="category-name"][data-id="${id}"]`).value;
  const colourClass = document.querySelector(`[data-field="category-colour"][data-id="${id}"]`).value;
  await mutate("/api/admin/categories/" + id, "PUT", { name, colourClass });
  message("Categoria guardada.");
  await loadTab("menu");
}
async function saveItem(id) {
  const get = (field) => document.querySelector(`[data-field="${field}"][data-id="${id}"]`).value;
  const old = menuData.items.find((item) => String(item.id) === String(id));
  await mutate("/api/admin/items/" + id, "PUT", {
    categoryId: Number(get("item-category")), name: get("item-name"), price: Number(get("item-price")),
    stock: get("item-stock").trim() === "" ? null : Number(get("item-stock")),
    stationName: get("item-station"), sortOrder: old.sort_order, active: true
  });
  message("Artigo guardado.");
  await loadTab("menu");
}
async function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === "create-event") {
    const name = document.getElementById("event-name").value.trim();
    const startDate = document.getElementById("event-start").value;
    const endDate = document.getElementById("event-end").value;
    await mutate("/api/admin/events", "POST", { name, startDate, endDate });
    message("Evento criado. Inicie-o quando começar a receber vendas.");
    return loadTab("events");
  }
  if (action === "activate-event") {
    if (!await askAction("Iniciar evento", "Iniciar este evento? Todas as novas vendas serão associadas a ele até ser terminado.")) return;
    await mutate("/api/admin/events/" + id + "/activate", "POST");
    message("Evento iniciado.");
    return loadTab("events");
  }
  if (action === "close-event") {
    if (!await askAction("Terminar evento", "Terminar este evento? As vendas seguintes deixam de ser associadas a este evento.")) return;
    await mutate("/api/admin/events/" + id + "/close", "POST");
    message("Evento terminado.");
    return loadTab("events");
  }
  if (action === "create-user") {
    const username = document.getElementById("new-user-name").value.trim();
    const password = document.getElementById("new-user-password").value;
    const role = document.getElementById("new-user-role").value;
    await mutate("/api/admin/users", "POST", { username, password, role });
    message("Utilizador criado.");
    return loadTab("users");
  }
  if (action === "save-user") {
    const role = document.querySelector(`[data-user-role="${id}"]`).value;
    const active = document.querySelector(`[data-user-active="${id}"]`).checked;
    if (!active && !await askAction("Desativar utilizador", "Terminar as sessões deste utilizador e impedir novos acessos?")) return;
    await mutate("/api/admin/users/" + id, "PUT", { role, active });
    message("Utilizador atualizado. As sessões anteriores foram terminadas quando necessário.");
    return loadTab("users");
  }
  if (action === "reset-user-password") {
    const password = await askAction("Alterar palavra-passe", "", { label: "Nova palavra-passe", type: "password", minLength: 12 });
    if (password === null) return;
    await mutate("/api/admin/users/" + id + "/password", "POST", { password });
    message("Palavra-passe alterada. As sessões anteriores foram terminadas.");
    return loadTab("users");
  }
  if (action === "save-category") return saveCategory(id);
  if (action === "save-item") return saveItem(id);
  if (action === "add-category") {
    const name = await askAction("Adicionar categoria", "", { label: "Nome da categoria" });
    if (name === null) return;
    await mutate("/api/admin/categories", "POST", { name, colourClass: "food" });
    return loadTab("menu");
  }
  if (action === "add-item") {
    const name = await askAction("Adicionar artigo", "", { label: "Nome do artigo" });
    if (name === null) return;
    const stationName = await askAction("Adicionar artigo", "", { label: "Posto de preparação", value: "Geral" });
    if (stationName === null) return;
    await mutate("/api/admin/items", "POST", { categoryId: button.dataset.categoryId, name, price: 1, stock: null, stationName });
    return loadTab("menu");
  }
  if (action === "delete-category") {
    if (!await askAction("Apagar categoria", "Apagar esta categoria e desativar os seus artigos?")) return;
    await mutate("/api/admin/categories/" + id, "DELETE");
    return loadTab("menu");
  }
  if (action === "move-item") {
    const categoryId = button.dataset.categoryId;
    const items = menuData.items.filter((item) => item.active && String(item.category_id) === String(categoryId));
    const index = items.findIndex((item) => String(item.id) === String(id));
    const target = index + Number(button.dataset.direction);
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    await mutate("/api/admin/items/order", "PUT", { categoryId, ids: items.map((item) => item.id) });
    return loadTab("menu");
  }
  if (action === "delete-item") {
    if (!await askAction("Apagar artigo", "Apagar este artigo? O histórico de vendas será mantido.")) return;
    await mutate("/api/admin/items/" + id, "DELETE");
    return loadTab("menu");
  }
  if (action === "move-category") {
    const active = menuData.categories.filter((c) => c.active);
    const index = active.findIndex((c) => String(c.id) === id);
    const target = index + Number(button.dataset.direction);
    if (target < 0 || target >= active.length) return;
    [active[index], active[target]] = [active[target], active[index]];
    await mutate("/api/admin/categories/order", "PUT", { ids: active.map((c) => c.id) });
    return loadTab("menu");
  }
  if (action === "cancel-order") {
    if (!await askAction("Anular pedido", "Anular este pedido e repor o stock?")) return;
    await mutate("/api/admin/sales/" + id + "/cancel", "POST");
    message("Pedido anulado e stock atualizado.");
    return loadTab("sales");
  }
  if (action === "save-settings") {
    await mutate("/api/admin/settings", "PUT", {
      currency: document.getElementById("setting-currency").value,
      ticketHeader: document.getElementById("setting-header").value,
      nextOrderNumber: Number(document.getElementById("setting-next").value)
    });
    message("Definições guardadas.");
    return loadTab("settings");
  }
  if (action === "export-csv") return exportCsv();
  if (action === "choose-backup") return document.getElementById("backup-file").click();
  if (action === "download-backup") {
    const data = await api("/api/admin/backup");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "pos-backup.json"; link.click();
    URL.revokeObjectURL(url);
    message("Backup preparado.");
  }
  if (action === "reset-menu") {
    if (!await askAction("Repor menu original", "Repor o menu original? O histórico de vendas será mantido.")) return;
    await mutate("/api/admin/reset-menu", "POST");
    return loadTab("menu");
  }
}
contentEl.addEventListener("submit", (event) => {
  if (event.target.id !== "sales-filters") return;
  event.preventDefault();
  const filters = event.submitter?.value === "clear"
    ? {}
    : Object.fromEntries(new FormData(event.target));
  if (filters.from && filters.to && filters.from > filters.to) {
    message("A data inicial deve ser anterior ou igual à data final.", true);
    event.target.elements.to.focus();
    return;
  }
  loadTab("sales", filters);
});

contentEl.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  button.disabled = true;
  try { await handleAction(button); }
  catch (error) { message(error.message, true); }
  finally { button.disabled = false; }
});
contentEl.addEventListener("change", async (event) => {
  if (event.target.id !== "backup-file" || !event.target.files.length) return;
  const file = event.target.files[0];
  try {
    const data = JSON.parse(await file.text());
    if (!await askAction("Restaurar backup", "Restaurar este backup irá substituir o menu, stock, definições e histórico de vendas atuais. Continuar?")) return;
    await mutate("/api/admin/backup/restore", "POST", data);
    message("Backup restaurado.");
    await loadTab("menu");
  } catch (error) { message(error.message || "Ficheiro de backup inválido.", true); }
});
document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => loadTab(button.dataset.tab)));
document.getElementById("logout-button").addEventListener("click", async () => {
  try {
    const csrf = await api("/api/auth/csrf");
    await api("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.csrfToken }, body: "{}" });
    window.location.assign("/login");
  } catch (error) { message(error.message, true); }
});
(async function init() {
  try {
    const account = await api("/api/auth/me");
    if (account.user.role !== "administrator") { window.location.assign("/"); return; }
    window.currentAdminId = account.user.id;
    document.getElementById("admin-user").textContent = account.user.username;
    await loadTab("menu");
  } catch (error) { message(error.message, true); }
})();
