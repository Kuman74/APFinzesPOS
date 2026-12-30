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
function menuOrderButtons(kind, id, index, length, categoryId = null) {
  const category = categoryId === null ? "" : ' data-category-id="' + esc(categoryId) + '"';
  return [-1, 1].map((direction) => {
    const target = index + direction;
    const label = direction < 0 ? "Subir" : "Descer";
    return `<button class="button" data-action="move-${kind}" data-id="${id}"${category}
      data-direction="${direction}" ${target < 0 || target >= length ? "disabled" : ""}>${label}</button>`;
  }).join("");
}

function renderMenuItem(item, index, items, categories, categoryId) {
  const id = esc(item.id);
  const name = esc(item.name);
  const stock = item.stock === null ? "Ilimitado" : Number(item.stock) === 0 ? "Esgotado" : Number(item.stock);
  return `<details class="menu-item" id="menu-item-${id}">
    <summary class="menu-item-row">
      <strong class="menu-item-name">${name}</strong>
      <span class="menu-item-price">${money(item.price)}</span>
      <span class="menu-item-stock" ${stock === "Esgotado" ? 'data-sold-out' : ""}>
        <span class="menu-mobile-label">Stock </span>${stock}</span>
      <span class="menu-item-station"><span class="menu-mobile-label">Posto </span>${esc(item.station_name)}</span>
      <span class="menu-edit-label"><span>Editar</span><span>Fechar</span></span>
    </summary>
    <div class="menu-editor" data-item-row="${id}">
      <label>Nome<input data-field="item-name" data-id="${id}" value="${name}"></label>
      <label>Preço (€)<input type="number" min="0" step="0.05" data-field="item-price" data-id="${id}" value="${Number(item.price).toFixed(2)}"></label>
      <label>Stock<input type="number" min="0" step="1" placeholder="Ilimitado" data-field="item-stock" data-id="${id}" value="${item.stock === null ? "" : Number(item.stock)}"></label>
      <label>Posto<input data-field="item-station" data-id="${id}" value="${esc(item.station_name)}" list="station-options"></label>
      <label>Categoria<select data-field="item-category" data-id="${id}">${categories.map((category) =>
        `<option value="${esc(category.id)}" ${String(category.id) === String(categoryId) ? "selected" : ""}>${esc(category.name)}</option>`).join("")}</select></label>
      <div class="menu-editor-actions">
        <button class="button button--primary" data-action="save-item" data-id="${id}">Guardar artigo</button>
        ${menuOrderButtons("item", id, index, items.length, categoryId)}
        <button class="button button--danger" data-action="delete-item" data-id="${id}">Apagar artigo</button>
      </div>
    </div>
  </details>`;
}

function activeMenuItems(categoryId) {
  return menuData.items.filter((item) => item.active && String(item.category_id) === String(categoryId));
}

function menuPrintOptions(key, value, labels = {}) {
  return MenuPrint.choices[key].map(choice =>
    `<option value="${esc(choice)}" ${choice === value ? "selected" : ""}>${esc(labels[choice] ?? choice)}</option>`).join("");
}

function renderMenuPrintSettings(layout) {
  const sizeLabels = (key) => Object.fromEntries(MenuPrint.choices[key].map(size => [size, size + " pt"]));
  return `<section class="admin-card menu-print-settings" id="menu-print-settings" hidden>
    <h2>Personalizar menu para clientes</h2>
    <p class="muted">Formato A4. O menu apresenta o evento ativo (ou “Menu”) e os artigos ativos com os respetivos preços. As senhas da caixa não são afetadas.</p>
    <div class="menu-print-layout">
      <div class="ticket-settings__fields">
        <label>Orientação<select data-menu-print-setting="orientation">${menuPrintOptions("orientation", layout.orientation, { portrait: "Vertical", landscape: "Horizontal" })}</select></label>
        <label>Colunas<select data-menu-print-setting="columns">${menuPrintOptions("columns", layout.columns, { auto: "Automático", one: "Uma", two: "Duas" })}</select></label>
        <label>Tipo de letra<select data-menu-print-setting="font">${menuPrintOptions("font", layout.font, { sans: "Arial / sem serifa", serif: "Georgia / com serifa", condensed: "Barlow Condensed" })}</select></label>
        <label>Cor dos títulos<select data-menu-print-setting="palette">${menuPrintOptions("palette", layout.palette, { black: "Preto", burgundy: "Bordô", forest: "Verde-floresta", navy: "Azul-marinho", terracotta: "Terracota" })}</select></label>
        <label>Tamanho do título<select data-menu-print-setting="titleSize">${menuPrintOptions("titleSize", layout.titleSize, sizeLabels("titleSize"))}</select></label>
        <label>Tamanho das categorias<select data-menu-print-setting="categorySize">${menuPrintOptions("categorySize", layout.categorySize, sizeLabels("categorySize"))}</select></label>
        <label>Tamanho dos artigos e preços<select data-menu-print-setting="itemSize">${menuPrintOptions("itemSize", layout.itemSize, sizeLabels("itemSize"))}</select></label>
        <div class="ticket-settings__actions">
          <button type="button" class="button button--primary" data-action="save-menu-print">Guardar formato</button>
          <button type="button" class="button" data-action="reset-menu-print">Repor predefinições</button>
          <button type="button" class="button" data-action="print-menu-preview">Imprimir pré-visualização</button>
        </div>
      </div>
      <div class="ticket-preview menu-print-preview">
        <h3>Pré-visualização</h3>
        <p>Formato A4 em tamanho real. Desloque para ver o conteúdo; confirme a paginação no diálogo de impressão.</p>
        <iframe id="menu-preview-frame" title="Pré-visualização do menu para clientes"></iframe>
      </div>
    </div>
  </section>`;
}

function readMenuPrintLayout() {
  const layout = {};
  for (const control of contentEl.querySelectorAll("[data-menu-print-setting]")) {
    const key = control.dataset.menuPrintSetting;
    layout[key] = typeof MenuPrint.defaults[key] === "number" ? Number(control.value) : control.value;
  }
  if (!MenuPrint.isValidLayout(layout)) throw new Error("Configuração do menu inválida.");
  return layout;
}

function applyMenuPrintLayout(layout) {
  for (const control of contentEl.querySelectorAll("[data-menu-print-setting]")) {
    control.value = String(layout[control.dataset.menuPrintSetting]);
  }
  updateMenuPrintPreview();
}

function menuPrintDocument(layout) {
  const appName = document.querySelector('meta[name="configured-app-name"]')?.content || "";
  return MenuPrint.renderMenuDocument(menuData, layout, appName);
}

function updateMenuPrintPreview() {
  const frame = document.getElementById("menu-preview-frame");
  if (frame) frame.srcdoc = menuPrintDocument(readMenuPrintLayout());
}

async function printMenu(layout = menuData.printLayout) {
  if (!MenuPrint.activeGroups(menuData).length) return message("Ainda não há artigos para imprimir.", true);
  await MenuPrint.printMenuDocument(menuPrintDocument(layout));
}

function renderMenu() {
  const categories = menuData.categories.filter((category) => category.active);
  const groups = categories.map((category, index) => {
    const id = esc(category.id);
    const name = esc(category.name);
    const items = activeMenuItems(category.id);
    return `<section class="menu-category" aria-labelledby="menu-category-title-${id}">
      <header class="menu-category-header">
        <div>
          <h2 id="menu-category-title-${id}">${name}</h2>
          <p>${items.length} ${items.length === 1 ? "artigo" : "artigos"}</p>
        </div>
        <button class="button" data-action="add-item" data-category-id="${id}">Adicionar artigo</button>
      </header>
      <details class="menu-category-edit" id="menu-category-${id}">
        <summary>Editar categoria<span class="login-sr-only"> ${name}</span></summary>
        <div class="menu-editor">
          <label>Nome da categoria<input data-field="category-name" data-id="${id}" value="${name}"></label>
          <label>Cor na caixa<select data-field="category-colour" data-id="${id}">
            <option value="food" ${category.colour_class === "food" ? "selected" : ""}>Amarelo</option>
            <option value="hot" ${category.colour_class === "hot" ? "selected" : ""}>Vermelho</option>
            <option value="cold" ${category.colour_class === "cold" ? "selected" : ""}>Verde-petróleo</option>
          </select></label>
          <div class="menu-editor-actions">
            <button class="button button--primary" data-action="save-category" data-id="${id}">Guardar categoria</button>
            ${menuOrderButtons("category", id, index, categories.length)}
            <button class="button button--danger" data-action="delete-category" data-id="${id}">Apagar categoria</button>
          </div>
        </div>
      </details>
      ${items.length ? `
        <div class="menu-item-row menu-column-headings" aria-hidden="true">
          <span>Artigo</span><span>Preço</span><span>Stock</span><span>Posto</span><span></span>
        </div>
        ${items.map((item, itemIndex) => renderMenuItem(item, itemIndex, items, categories, category.id)).join("")}
      ` : '<p class="menu-empty">Esta categoria ainda não tem artigos.</p>'}
    </section>`;
  });
  contentEl.innerHTML = `
    <div class="admin-toolbar menu-toolbar">
      <h2>Menu</h2>
      <div class="admin-actions">
        <button class="button" data-action="print-menu">Imprimir menu</button>
        <button class="button" data-action="configure-menu-print" aria-expanded="false" aria-controls="menu-print-settings">Personalizar impressão</button>
        <button class="button button--primary" data-action="add-category">Adicionar categoria</button>
      </div>
    </div>
    ${renderMenuPrintSettings(MenuPrint.normalizeLayout(menuData.printLayout))}
    ${groups.join("") || '<p class="menu-empty">Ainda não há categorias.</p>'}
    <datalist id="station-options">${menuData.stations.filter((station) => station.active).map((station) =>
      `<option value="${esc(station.name)}"></option>`).join("")}</datalist>`;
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
function layoutOptions(key, value, labels = {}) {
  return TicketLayout.choices[key].map((choice) =>
    `<option value="${esc(choice)}" ${choice === value ? "selected" : ""}>${esc(labels[choice] ?? choice)}</option>`).join("");
}

function renderTicketSettings(layout) {
  const sizeLabels = (key) => Object.fromEntries(TicketLayout.choices[key].map((size) => [size, size + " px"]));
  return `<section class="admin-card ticket-settings" aria-labelledby="ticket-settings-title">
    <h2 id="ticket-settings-title">Aspeto das senhas</h2>
    <p class="muted">Personalize as senhas dos postos de preparação. A pré-visualização e o teste usam o mesmo formato da caixa.</p>
    <div class="ticket-settings__layout">
      <div class="ticket-settings__fields">
        <label>Largura do papel<select data-ticket-setting="paperWidth">${layoutOptions("paperWidth", layout.paperWidth, { 58: "58 mm", 80: "80 mm" })}</select></label>
        <label>Tipo de letra<select data-ticket-setting="font">${layoutOptions("font", layout.font, { classic: "Original (Barlow / IBM Plex)", mono: "Monoespaçada (IBM Plex)", sans: "Arial / sem serifa", condensed: "Barlow Condensed" })}</select></label>
        <label>Tamanho do título<select data-ticket-setting="titleSize">${layoutOptions("titleSize", layout.titleSize, sizeLabels("titleSize"))}</select></label>
        <label>Tamanho dos artigos<select data-ticket-setting="itemSize">${layoutOptions("itemSize", layout.itemSize, sizeLabels("itemSize"))}</select></label>
        <label>Tamanho dos detalhes<select data-ticket-setting="detailsSize">${layoutOptions("detailsSize", layout.detailsSize, sizeLabels("detailsSize"))}</select></label>
        <label>Espaçamento<select data-ticket-setting="spacing">${layoutOptions("spacing", layout.spacing, { compact: "Compacto", normal: "Normal", relaxed: "Amplo" })}</select></label>
        <label class="ticket-settings__check"><input type="checkbox" data-ticket-setting="boldItems" ${layout.boldItems ? "checked" : ""}>Artigos a negrito</label>
        <label class="ticket-settings__check"><input type="checkbox" data-ticket-setting="showTime" ${layout.showTime ? "checked" : ""}>Mostrar hora</label>
        <div class="ticket-settings__actions">
          <button type="button" class="button button--primary" data-action="save-ticket-layout">Guardar aspeto</button>
          <button type="button" class="button" data-action="reset-ticket-layout">Repor predefinições</button>
          <button type="button" class="button" data-action="test-ticket-print">Imprimir teste</button>
        </div>
        <p class="muted">Escolha a mesma largura de papel nas preferências da impressora. O teste não regista vendas nem altera o stock.</p>
      </div>
      <div class="ticket-preview">
        <h3>Pré-visualização</h3>
        <iframe id="ticket-preview-frame" title="Pré-visualização das senhas de teste"></iframe>
      </div>
    </div>
  </section>`;
}

function readTicketLayout() {
  const layout = {};
  for (const control of contentEl.querySelectorAll("[data-ticket-setting]")) {
    const key = control.dataset.ticketSetting;
    const initial = TicketLayout.defaults[key];
    layout[key] = typeof initial === "boolean" ? control.checked :
      typeof initial === "number" ? Number(control.value) : control.value;
  }
  if (!TicketLayout.isValidLayout(layout)) throw new Error("Configuração de impressão inválida.");
  return layout;
}

function applyTicketLayout(layout) {
  for (const control of contentEl.querySelectorAll("[data-ticket-setting]")) {
    const value = layout[control.dataset.ticketSetting];
    if (typeof value === "boolean") control.checked = value;
    else control.value = String(value);
  }
  updateTicketPreview();
}

function ticketTestDocument() {
  return TicketLayout.renderTicketDocument(
    TicketLayout.sampleOrder(document.getElementById("setting-header").value),
    readTicketLayout(), { test: true }
  );
}

function updateTicketPreview() {
  const frame = document.getElementById("ticket-preview-frame");
  if (frame) frame.srcdoc = ticketTestDocument();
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
  ${renderTicketSettings(TicketLayout.normalizeLayout(s.ticket_layout))}
  <section class="admin-card"><h2>Backup</h2><p class="muted">Guardar uma cópia da configuração, menu, stock e histórico de vendas.</p><div class="admin-actions"><button class="button button--primary" data-action="download-backup">Guardar backup</button><button class="button" data-action="choose-backup">Restaurar backup</button><input id="backup-file" type="file" accept=".json,application/json" hidden></div></section>
  <section class="admin-card"><h2>Menu original</h2><p class="muted">Repõe as categorias e artigos iniciais. Mantém o histórico de vendas.</p><button class="button button--danger" data-action="reset-menu">Repor menu original</button></section>`;
  updateTicketPreview();
}
function exportCsv() {
  window.location.assign("/api/admin/sales/export" + salesQuery());
}
async function saveCategory(id) {
  const name = document.querySelector(`[data-field="category-name"][data-id="${id}"]`).value;
  const colourClass = document.querySelector(`[data-field="category-colour"][data-id="${id}"]`).value;
  await mutate("/api/admin/categories/" + id, "PUT", { name, colourClass });
  await loadTab("menu");
  if (activeTab === "menu") message("Categoria guardada.");
}
async function saveItem(id) {
  const get = (field) => document.querySelector(`[data-field="${field}"][data-id="${id}"]`).value;
  const old = menuData.items.find((item) => String(item.id) === String(id));
  await mutate("/api/admin/items/" + id, "PUT", {
    categoryId: Number(get("item-category")), name: get("item-name"), price: Number(get("item-price")),
    stock: get("item-stock").trim() === "" ? null : Number(get("item-stock")),
    stationName: get("item-station"), sortOrder: old.sort_order, active: true
  });
  await loadTab("menu");
  if (activeTab === "menu") message("Artigo guardado.");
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
  if (action === "print-menu") return printMenu();
  if (action === "configure-menu-print") {
    const panel = document.getElementById("menu-print-settings");
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) updateMenuPrintPreview();
    return;
  }
  if (action === "save-menu-print") {
    const currentMenu = menuData;
    const result = await mutate("/api/admin/menu-print-layout", "PUT", { printLayout: readMenuPrintLayout() });
    currentMenu.printLayout = result.printLayout;
    message("Formato de impressão do menu guardado.");
    return;
  }
  if (action === "reset-menu-print") {
    applyMenuPrintLayout(MenuPrint.defaults);
    message("Predefinições repostas na pré-visualização. Guarde para aplicar.");
    return;
  }
  if (action === "print-menu-preview") return printMenu(readMenuPrintLayout());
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
  if (action === "save-ticket-layout") {
    const result = await mutate("/api/admin/ticket-layout", "PUT", { ticketLayout: readTicketLayout() });
    settingsData.settings.ticket_layout = result.ticketLayout;
    message("Aspeto das senhas guardado.");
    return;
  }
  if (action === "reset-ticket-layout") {
    applyTicketLayout(TicketLayout.defaults);
    message("Predefinições repostas na pré-visualização. Guarde para aplicar.");
    return;
  }
  if (action === "test-ticket-print") {
    await TicketLayout.printTicketDocument(ticketTestDocument());
    message("Teste de impressão aberto. Nenhuma venda registada.");
    return;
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
  const menuDetails = button.closest("details[id^='menu-']");
  const menuCategory = button.closest(".menu-category");
  const categoryTitle = menuCategory?.getAttribute("aria-labelledby");
  button.disabled = true;
  try { await handleAction(button); }
  catch (error) { message(error.message, true); }
  finally {
    button.disabled = false;
    if (activeTab === "menu" && !button.isConnected && (menuDetails || menuCategory)) {
      const row = menuDetails && document.getElementById(menuDetails.id);
      if (row && button.dataset.action.startsWith("move-")) row.open = true;
      const addItem = categoryTitle && document.getElementById(categoryTitle)
        ?.closest(".menu-category")?.querySelector('[data-action="add-item"]');
      (row?.querySelector("summary") || addItem ||
        contentEl.querySelector('[data-action="add-category"]'))?.focus({ preventScroll: true });
    }
  }
});
contentEl.addEventListener("input", (event) => {
  if (activeTab === "menu" && event.target.matches("[data-menu-print-setting]")) updateMenuPrintPreview();
  if (activeTab === "settings" && (event.target.matches("[data-ticket-setting]") || event.target.id === "setting-header")) {
    updateTicketPreview();
  }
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
