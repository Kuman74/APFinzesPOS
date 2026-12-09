"use strict";

const state = {
  categories: [],
  items: [],
  selectedCategory: "all",
  basket: new Map(),
  checkoutKey: null,
  submitting: false,
  printing: false,
  cancelling: false,
  operatorId: null,
  currencySymbol: "€",
  ticketHeader: ""
};

const elements = {
  operator: document.getElementById("operator-name"),
  categories: document.getElementById("categories"),
  products: document.getElementById("products"),
  count: document.getElementById("catalogue-count"),
  feedback: document.getElementById("catalogue-feedback"),
  basket: document.getElementById("pos-basket"),
  basketToggle: document.getElementById("basket-toggle"),
  workspace: document.getElementById("pos-workspace"),
  basketItems: document.getElementById("basket-items"),
  basketQuantity: document.getElementById("basket-quantity"),
  basketSummaryQuantity: document.getElementById("basket-summary-quantity"),
  basketTotal: document.getElementById("basket-total"),
  checkout: document.getElementById("checkout-button"),
  logout: document.getElementById("logout-button"),
  reprint: document.getElementById("reprint-button"),
  reprintDialog: document.getElementById("reprint-dialog"),
  reprintOrders: document.getElementById("reprint-orders"),
  reprintStatus: document.getElementById("reprint-status")
};

const numberFormat = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function formatMoney(value) {
  return numberFormat.format(Number(value)) + " " + state.currencySymbol;
}

const menuToggle = document.getElementById("pos-menu-toggle");
const menuActions = document.getElementById("pos-menu-actions");
const portraitMenu = window.matchMedia("(max-width: 850px) and (orientation: portrait)");

function closeMenu(restoreFocus = false) {
  menuToggle.setAttribute("aria-expanded", "false");
  if (restoreFocus) menuToggle.focus();
}

menuToggle.addEventListener("click", () => {
  const opening = menuToggle.getAttribute("aria-expanded") !== "true";
  menuToggle.setAttribute("aria-expanded", String(opening));
});

document.addEventListener("click", (event) => {
  if (!menuToggle.contains(event.target) && !menuActions.contains(event.target)) closeMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && portraitMenu.matches &&
      menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu(true);
  }
});

portraitMenu.addEventListener("change", () => closeMenu());

function setBasketExpanded(expanded) {
  elements.basket.dataset.expanded = String(expanded);
  elements.basketToggle.setAttribute("aria-expanded", String(expanded));
  elements.basketToggle.textContent = expanded ? "Fechar pedido" : "Ver pedido";
}

elements.basketToggle.addEventListener("click", () => {
  setBasketExpanded(elements.basket.dataset.expanded !== "true");
});

elements.basket.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || elements.basket.dataset.expanded !== "true" ||
      !elements.basketToggle.getClientRects().length) return;
  setBasketExpanded(false);
  elements.basketToggle.focus();
});

new ResizeObserver(() => {
  elements.workspace.style.setProperty("--basket-height", elements.basket.offsetHeight + "px");
}).observe(elements.basket);

function setFeedback(message, tone = "") {
  elements.feedback.textContent = message;
  elements.feedback.dataset.tone = tone;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { Accept: "application/json", ...options.headers },
    ...options
  });

  if (response.status === 401) {
    window.location.assign("/login");
    throw new Error("Sessão expirada.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || "Não foi possível carregar os dados.");
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

async function loadPage() {
  try {
    const [catalogue, account] = await Promise.all([
      fetchJson("/api/catalog"),
      fetchJson("/api/auth/me")
    ]);

    state.categories = catalogue.categories;
    state.items = catalogue.items;
    state.currencySymbol = catalogue.settings.currency || "€";
    state.ticketHeader = catalogue.settings.ticket_header || "";
    const eventBanner = document.getElementById("active-event-banner");
    if (eventBanner && catalogue.activeEvent) {
      eventBanner.textContent = "Evento ativo: " + catalogue.activeEvent.name;
      eventBanner.hidden = false;
    }
    state.operatorId = account.user.id;
    elements.operator.textContent = account.user.username;
    const adminLink = document.getElementById("admin-link");
    if (adminLink && account.user.role === "administrator") adminLink.hidden = false;
    renderCategories();
    renderProducts();
    renderBasket();
  } catch (error) {
    elements.products.innerHTML = "";
    setFeedback(error.message, "error");
    elements.count.textContent = "Catálogo indisponível";
  }
}

function categoryColour(colourClass, categoryName) {
  if (categoryName === "Sobremesa") return "dessert";
  if (["food", "hot", "cold"].includes(colourClass)) return colourClass;
  if (categoryName === "Bebidas quentes") return "hot";
  if (categoryName === "Bebidas frias") return "cold";
  return "food";
}

function renderCategories() {
  const allButton = document.createElement("button");
  allButton.type = "button";
  allButton.className = "category-button";
  allButton.dataset.category = "all";
  allButton.setAttribute("aria-pressed", String(state.selectedCategory === "all"));
  allButton.textContent = "Todos";

  const buttons = [allButton, ...state.categories.map((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "category-button";
    button.dataset.category = String(category.id);
    button.dataset.colour = categoryColour(category.colour_class, category.name);
    button.setAttribute(
      "aria-pressed",
      String(state.selectedCategory === String(category.id))
    );
    button.textContent = category.name;
    return button;
  })];

  elements.categories.replaceChildren(...buttons);
}

function visibleItems() {
  if (state.selectedCategory === "all") return state.items;
  return state.items.filter(
    (item) => String(item.category_id) === state.selectedCategory
  );
}

function renderProducts() {
  const items = visibleItems();
  elements.count.textContent = items.length === 1
    ? "1 artigo"
    : items.length + " artigos";

  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "loading";
    empty.textContent = "Não existem artigos nesta categoria.";
    elements.products.replaceChildren(empty);
    return;
  }

  const cards = items.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "product-card";
    button.dataset.itemId = String(item.id);
    button.dataset.colour = categoryColour(item.colour_class, item.category_name);
    button.disabled = state.checkoutKey !== null || (item.stock !== null && Number(item.stock) <= 0);

    const name = document.createElement("span");
    name.className = "product-card__name";
    name.textContent = item.name;

    const meta = document.createElement("span");
    meta.className = "product-card__meta";

    const price = document.createElement("span");
    price.className = "product-card__price";
    price.textContent = formatMoney(Number(item.price));

    const station = document.createElement("span");
    station.className = "product-card__station";
    station.textContent = item.station_name;

    meta.append(price, station);
    button.append(name, meta);

    if (item.stock !== null && Number(item.stock) <= 0) {
      const soldOut = document.createElement("span");
      soldOut.className = "product-card__stock";
      soldOut.textContent = "Esgotado";
      button.append(soldOut);
    }

    return button;
  });

  elements.products.replaceChildren(...cards);
}

function addItem(itemId) {
  const item = state.items.find((candidate) => String(candidate.id) === itemId);
  if (!item) return;

  const current = state.basket.get(itemId);
  const nextQuantity = (current?.quantity || 0) + 1;
  if (item.stock !== null && nextQuantity > Number(item.stock)) {
    setFeedback("Stock insuficiente para " + item.name + ".", "error");
    return;
  }

  state.basket.set(itemId, { item, quantity: nextQuantity });
  setFeedback("");
  renderBasket();
}

function changeQuantity(itemId, difference) {
  const entry = state.basket.get(itemId);
  if (!entry) return;

  const nextQuantity = entry.quantity + difference;
  if (nextQuantity <= 0) {
    state.basket.delete(itemId);
  } else {
    if (entry.item.stock !== null && nextQuantity > Number(entry.item.stock)) {
      setFeedback("Stock insuficiente para " + entry.item.name + ".", "error");
      return;
    }
    state.basket.set(itemId, { ...entry, quantity: nextQuantity });
  }

  setFeedback("");
  renderBasket();
}

function removeItem(itemId) {
  state.basket.delete(itemId);
  setFeedback("");
  renderBasket();
}

function renderBasket() {
  const entries = [...state.basket.entries()];
  const quantity = entries.reduce((sum, [, entry]) => sum + entry.quantity, 0);
  const total = entries.reduce(
    (sum, [, entry]) => sum + Number(entry.item.price) * entry.quantity,
    0
  );

  elements.basketQuantity.textContent = String(quantity);
  elements.basketSummaryQuantity.textContent = quantity === 1
    ? "1 artigo"
    : quantity + " artigos";
  elements.basketTotal.textContent = formatMoney(total);
  elements.checkout.disabled = entries.length === 0 || state.submitting || state.cancelling;
  elements.reprint.disabled = state.operatorId == null || state.submitting;
  elements.checkout.textContent = state.submitting ? "A registar venda…" : "Finalizar venda";

  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";

    const icon = document.createElement("span");
    icon.className = "empty-state__icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "＋";

    const title = document.createElement("p");
    title.textContent = "O pedido está vazio.";

    const hint = document.createElement("span");
    hint.textContent = "Selecione produtos para começar.";

    empty.append(icon, title, hint);
    elements.basketItems.replaceChildren(empty);
    return;
  }

  const lines = entries.map(([itemId, entry]) => {
    const line = document.createElement("div");
    line.className = "basket-line";
    line.dataset.colour = categoryColour(entry.item.colour_class, entry.item.category_name);

    const details = document.createElement("div");
    const name = document.createElement("div");
    name.className = "basket-line__name";
    name.textContent = entry.item.name;

    const price = document.createElement("div");
    price.className = "basket-line__price";
    price.textContent = formatMoney(Number(entry.item.price)) + " / unidade";
    details.append(name, price);

    const controls = document.createElement("div");
    controls.className = "basket-line__controls";

    const decrease = document.createElement("button");
    decrease.type = "button";
    decrease.className = "quantity-button";
    decrease.dataset.itemId = itemId;
    decrease.disabled = state.checkoutKey !== null;
    decrease.dataset.change = "-1";
    decrease.setAttribute("aria-label", "Diminuir " + entry.item.name);
    decrease.textContent = "−";

    const value = document.createElement("span");
    value.className = "quantity-value";
    value.textContent = String(entry.quantity);

    const increase = document.createElement("button");
    increase.type = "button";
    increase.className = "quantity-button";
    increase.dataset.itemId = itemId;
    increase.dataset.change = "1";
    increase.setAttribute("aria-label", "Aumentar " + entry.item.name);
    increase.textContent = "+";
    increase.disabled = state.checkoutKey !== null;
    if (entry.item.stock !== null && entry.quantity >= Number(entry.item.stock)) {
      increase.disabled = true;
    }

    controls.append(decrease, value, increase);

    const summary = document.createElement("div");
    summary.className = "basket-line__summary";

    const subtotal = document.createElement("div");
    subtotal.className = "basket-line__subtotal";
    subtotal.textContent = formatMoney(Number(entry.item.price) * entry.quantity);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "basket-line__remove";
    remove.dataset.itemId = itemId;
    remove.dataset.remove = "true";
    remove.disabled = state.checkoutKey !== null;
    remove.setAttribute("aria-label", "Remover " + entry.item.name + " do pedido");
    remove.textContent = "Remover";

    summary.append(subtotal, remove);
    line.append(details, controls, summary);
    return line;
  });

  elements.basketItems.replaceChildren(...lines);
}

elements.categories.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-category]");
  if (!button) return;
  state.selectedCategory = button.dataset.category;
  renderCategories();
  renderProducts();
});

elements.products.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-item-id]");
  if (button && !button.disabled) addItem(button.dataset.itemId);
});

elements.basketItems.addEventListener("click", (event) => {
  const removeButton = event.target.closest("button[data-item-id][data-remove]");
  if (removeButton) {
    removeItem(removeButton.dataset.itemId);
    return;
  }

  const quantityButton = event.target.closest("button[data-item-id][data-change]");
  if (quantityButton) {
    changeQuantity(quantityButton.dataset.itemId, Number(quantityButton.dataset.change));
  }
});

elements.logout.addEventListener("click", async () => {
  elements.logout.disabled = true;
  try {
    const csrf = await fetchJson("/api/auth/csrf");
    await fetchJson("/api/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf.csrfToken
      },
      body: "{}"
    });
    window.location.assign("/login");
  } catch (error) {
    setFeedback(error.message, "error");
    elements.logout.disabled = false;
  }
});


function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const recentTicketLimit = 5;
const temporaryTickets = new Map();
const reprintDateFormat = new Intl.DateTimeFormat("pt-PT", {
  dateStyle: "short", timeStyle: "short"
});

function newestTickets(tickets) {
  const unique = new Map();
  for (const ticket of tickets) {
    if (ticket?.id != null && Array.isArray(ticket.items) && ticket.items.length &&
        Number.isFinite(Date.parse(ticket.created_at)) && !unique.has(String(ticket.id))) {
      unique.set(String(ticket.id), ticket);
    }
  }
  return [...unique.values()]
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
    .slice(0, recentTicketLimit);
}

function getRecentTickets(key) {
  const temporary = temporaryTickets.get(key) || [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    return newestTickets([...temporary, ...(Array.isArray(saved) ? saved : [])]);
  } catch {
    return temporary;
  }
}

async function saveRecentTicket(key, ticket) {
  function save() {
    const recent = getRecentTickets(key);
    const previous = recent.find((entry) => String(entry.id) === String(ticket.id));
    const updated = previous?.cancelled ? { ...ticket, cancelled: true } : ticket;
    const tickets = newestTickets([updated, ...recent]);
    try {
      localStorage.setItem(key, JSON.stringify(tickets));
      temporaryTickets.delete(key);
    } catch {
      temporaryTickets.set(key, tickets);
      return false;
    }
    return true;
  }

  // Serialise updates when several POS tabs share this browser profile.
  if (navigator.locks) {
    try {
      return await navigator.locks.request(key, save);
    } catch {
      // Storage is still usable in browsers where Web Locks are unavailable.
    }
  }
  return save();
}

function recentTicketKey(operatorId) {
  return "apfinzespos.recent-tickets.v1:" + operatorId;
}

function renderRecentSales() {
  const tickets = getRecentTickets(recentTicketKey(state.operatorId));
  elements.reprintOrders.replaceChildren(...tickets.map((ticket) => {
    const row = document.createElement("li");
    const details = document.createElement("div");
    details.className = "recent-sale-details";
    const title = document.createElement("strong");
    title.textContent = "Pedido #" + ticket.order_number;
    const date = document.createElement("time");
    date.dateTime = ticket.created_at;
    date.textContent = reprintDateFormat.format(new Date(ticket.created_at));
    details.append(title, date);
    row.append(details);

    if (ticket.cancelled) {
      const status = document.createElement("span");
      status.textContent = "Venda anulada";
      row.append(status);
      return row;
    }

    const actions = document.createElement("div");
    actions.className = "recent-sale-actions";
    const reprint = document.createElement("button");
    reprint.type = "button";
    reprint.className = "button";
    reprint.textContent = "Reimprimir talões";
    reprint.setAttribute("aria-label", "Reimprimir talões do pedido #" + ticket.order_number);
    reprint.addEventListener("click", async () => {
      if (state.printing || state.cancelling) return;
      elements.reprintStatus.textContent = "";
      try {
        await printTicket(ticket);
      } catch {
        elements.reprintStatus.textContent = "Não foi possível abrir a impressão dos talões.";
      }
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "button button--danger";
    cancel.textContent = "Anular venda";
    cancel.setAttribute("aria-label", "Anular venda do pedido #" + ticket.order_number);
    cancel.addEventListener("click", () => cancelRecentSale(ticket, cancel));
    actions.append(reprint, cancel);
    row.append(actions);
    return row;
  }));
  return tickets.length;
}

async function cancelRecentSale(ticket, button) {
  if (state.cancelling || state.printing || state.submitting) return;
  if (!window.confirm("Anular a venda do pedido #" + ticket.order_number + "? O stock será reposto.")) return;

  const key = recentTicketKey(state.operatorId);
  state.cancelling = true;
  button.setAttribute("aria-disabled", "true");
  elements.reprintStatus.textContent = "A anular venda…";
  renderBasket();
  try {
    let confirmation = "Venda #" + ticket.order_number + " anulada.";
    try {
      const csrf = await fetchJson("/api/auth/csrf");
      await fetchJson("/api/orders/" + encodeURIComponent(ticket.id) + "/cancel", {
        method: "POST",
        headers: { "X-CSRF-Token": csrf.csrfToken }
      });
    } catch (error) {
      if (error.status !== 409) throw error;
      confirmation = "A venda #" + ticket.order_number + " já tinha sido anulada.";
    }

    await saveRecentTicket(key, { ...ticket, cancelled: true });
    await loadPage();
    for (const [id, entry] of state.basket) {
      const item = state.items.find((candidate) => String(candidate.id) === id);
      if (item) entry.item = { ...entry.item, stock: item.stock };
    }
    renderRecentSales();
    elements.reprintStatus.textContent = confirmation;
    if (elements.reprintDialog.open) {
      elements.reprintDialog.querySelector("[autofocus]").focus();
    } else {
      setFeedback(confirmation, "success");
    }
  } catch (error) {
    elements.reprintStatus.textContent = error.message;
    if (!elements.reprintDialog.open) setFeedback(error.message, "error");
  } finally {
    button.removeAttribute("aria-disabled");
    state.cancelling = false;
    renderBasket();
  }
}

elements.reprint.addEventListener("click", () => {
  if (state.operatorId == null || state.submitting) return;
  elements.reprintStatus.textContent = renderRecentSales() ? "" : "Ainda não há vendas guardadas.";
  if (portraitMenu.matches) closeMenu(true);
  elements.reprintDialog.showModal();
});

async function printTicket(ticket) {
  state.printing = true;
  try {
    await printStationTickets(ticket);
  } finally {
    state.printing = false;
  }
}

async function printStationTickets(order) {
  const groups = new Map();
  for (const line of order.items) {
    if (!groups.has(line.station_name)) groups.set(line.station_name, []);
    groups.get(line.station_name).push(line);
  }

  const maxStationLines = Math.max(1, ...[...groups.values()].map((lines) => lines.length));
  // Chromium needs a concrete page height; "auto" is ignored by some print drivers.
  const pageHeightMm = Math.max(55, 38 + maxStationLines * 10);

  const createdAt = new Date(order.created_at);
  const dateText = new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    hour12: false
  }).format(createdAt);

  const pages = [...groups.entries()].map(([station, lines], index, all) => {
    const rows = lines.map((line) => `
      <div class="item">
        <span class="quantity">${Number(line.quantity)} ×</span>
        <span class="item-name">${escapeHtml(line.item_name)}</span>
      </div>`).join("");

    return `
      <section class="ticket${index === all.length - 1 ? " ticket--last" : ""}">
        ${order.ticketHeader ? `<div class="ticket-header">${escapeHtml(order.ticketHeader)}</div>` : ""}
        <h1>${escapeHtml(station)}</h1>
        <div class="details">
          <strong>Pedido #${escapeHtml(order.order_number)}</strong>
          <time>${escapeHtml(dateText)}</time>
        </div>
        <div class="separator"></div>
        <main>${rows}</main>
      </section>`;
  }).join("");

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position: fixed; width: 0; height: 0; border: 0;";
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  frame.srcdoc = `<!doctype html>
<html lang="pt-PT">
<head><meta charset="utf-8"><title>Pedido #${escapeHtml(order.order_number)}</title></head>
<body>${pages}</body>
</html>`;

  document.getElementById("ticket-print-frame")?.remove();
  frame.id = "ticket-print-frame";
  document.body.append(frame);
  await loaded;

  const printWindow = frame.contentWindow;
  // A constructed stylesheet keeps the print layout compatible with the page's CSP.
  const ticketStyles = new printWindow.CSSStyleSheet();
  ticketStyles.replaceSync(`
  @page { size: 80mm ${pageHeightMm}mm; margin: 3mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; width: 100%; color: #000; }
  body {
    width: 74mm;
    margin: 0 auto;
    font-family: "Arial Narrow", Arial, sans-serif;
    font-size: 14px;
    line-height: 1.25;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .ticket {
    width: 100%;
    padding: 0 0 5mm;
    margin: 0;
    page-break-after: always !important;
    break-after: page !important;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .ticket--last { page-break-after: auto !important; break-after: auto !important; }
  .ticket-header { margin: 0 0 2mm; text-align: center; font-size: 11px; font-weight: 700; }
  h1 {
    margin: 0 0 2.5mm;
    padding: 0;
    text-align: center;
    font-size: 21px;
    line-height: 1.15;
    font-weight: 800;
    letter-spacing: .1px;
  }
  .details {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 3mm;
    font-family: "Courier New", monospace;
    font-size: 10px;
    white-space: nowrap;
  }
  .details strong { font-weight: 700; }
  .separator {
    margin: 2mm 0 2.5mm;
    border-top: 1px dashed #000;
  }
  main { display: flex; flex-direction: column; gap: 1.5mm; }
  .item {
    display: grid;
    grid-template-columns: 13mm minmax(0, 1fr);
    gap: 1mm;
    align-items: start;
    font-size: 16px;
    line-height: 1.3;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .quantity { white-space: nowrap; }
  .item-name { min-width: 0; }
  `);
  frame.contentDocument.adoptedStyleSheets = [ticketStyles];
  printWindow.print();
}

async function checkout() {
  if (state.submitting || state.printing || state.cancelling || state.basket.size === 0) return;

  state.submitting = true;
  if (!state.checkoutKey) state.checkoutKey = crypto.randomUUID();
  renderProducts();
  renderBasket();
  setFeedback("");

  const operatorId = state.operatorId;
  const ticketHeader = state.ticketHeader;
  let order;
  try {
    const csrf = await fetchJson("/api/auth/csrf");
    const result = await fetchJson("/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf.csrfToken
      },
      body: JSON.stringify({
        idempotencyKey: state.checkoutKey,
        items: [...state.basket.entries()].map(([itemId, entry]) => ({
          itemId,
          quantity: entry.quantity
        }))
      })
    });

    state.basket.clear();
    setBasketExpanded(false);
    state.checkoutKey = null;
    order = result.order;
  } catch (error) {
    if (error.status && error.status < 500 && error.status !== 429) state.checkoutKey = null;
    renderProducts();
    setFeedback(
      error.message + " O pedido mantém-se no cesto; pode tentar novamente.",
      "error"
    );
  } finally {
    state.submitting = false;
    renderBasket();
  }

  if (!order) return;

  state.submitting = true;
  renderBasket();
  try {
    const ticket = {
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      ticketHeader,
      items: order.items.map(({ station_name, item_name, quantity }) => ({
        station_name, item_name, quantity
      }))
    };
    const saved = operatorId != null && await saveRecentTicket(recentTicketKey(operatorId), ticket);
    await loadPage();
    const confirmation = "Venda #" + order.order_number + " registada com sucesso.";
    const storageNote = saved ? "" : " O talão não ficou guardado neste navegador.";
    setFeedback(confirmation + storageNote, saved ? "success" : "error");
    try {
      await printTicket(ticket);
    } catch {
      setFeedback(confirmation + " Não foi possível abrir a impressão dos talões." + storageNote, "error");
    }
  } finally {
    state.submitting = false;
    renderBasket();
  }
}

elements.checkout.addEventListener("click", checkout);

loadPage();

