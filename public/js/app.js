"use strict";

const state = {
  categories: [],
  items: [],
  selectedCategory: "all",
  basket: new Map()
};

const elements = {
  operator: document.getElementById("operator-name"),
  categories: document.getElementById("categories"),
  products: document.getElementById("products"),
  count: document.getElementById("catalogue-count"),
  feedback: document.getElementById("catalogue-feedback"),
  basketItems: document.getElementById("basket-items"),
  basketQuantity: document.getElementById("basket-quantity"),
  basketTotal: document.getElementById("basket-total"),
  checkout: document.getElementById("checkout-button"),
  logout: document.getElementById("logout-button")
};

const euro = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR"
});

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
    throw new Error(data.error || "Não foi possível carregar os dados.");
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
    elements.operator.textContent = account.user.username;
    renderCategories();
    renderProducts();
    renderBasket();
  } catch (error) {
    elements.products.innerHTML = "";
    elements.feedback.textContent = error.message;
    elements.count.textContent = "Catálogo indisponível";
  }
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
    button.disabled = item.stock !== null && Number(item.stock) <= 0;

    const name = document.createElement("span");
    name.className = "product-card__name";
    name.textContent = item.name;

    const meta = document.createElement("span");
    meta.className = "product-card__meta";

    const price = document.createElement("span");
    price.className = "product-card__price";
    price.textContent = euro.format(Number(item.price));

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
    elements.feedback.textContent = "Stock insuficiente para " + item.name + ".";
    return;
  }

  state.basket.set(itemId, { item, quantity: nextQuantity });
  elements.feedback.textContent = "";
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
      elements.feedback.textContent = "Stock insuficiente para " + entry.item.name + ".";
      return;
    }
    state.basket.set(itemId, { ...entry, quantity: nextQuantity });
  }

  elements.feedback.textContent = "";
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
  elements.basketTotal.textContent = euro.format(total);
  elements.checkout.disabled = true;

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

    const details = document.createElement("div");
    const name = document.createElement("div");
    name.className = "basket-line__name";
    name.textContent = entry.item.name;

    const price = document.createElement("div");
    price.className = "basket-line__price";
    price.textContent = euro.format(Number(entry.item.price)) + " / unidade";
    details.append(name, price);

    const controls = document.createElement("div");
    controls.className = "basket-line__controls";

    const decrease = document.createElement("button");
    decrease.type = "button";
    decrease.className = "quantity-button";
    decrease.dataset.itemId = itemId;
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
    if (entry.item.stock !== null && entry.quantity >= Number(entry.item.stock)) {
      increase.disabled = true;
    }

    controls.append(decrease, value, increase);

    const subtotal = document.createElement("div");
    subtotal.className = "basket-line__subtotal";
    subtotal.textContent = euro.format(Number(entry.item.price) * entry.quantity);

    line.append(details, controls, subtotal);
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
  const button = event.target.closest("button[data-item-id][data-change]");
  if (!button) return;
  changeQuantity(button.dataset.itemId, Number(button.dataset.change));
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
    elements.feedback.textContent = error.message;
    elements.logout.disabled = false;
  }
});

loadPage();
