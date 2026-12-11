async function apiFetch(url, options = {}) {
  return fetch(url, { ...options, credentials: "include" });
}

const $ = selector => document.querySelector(selector);

let products = [];
let currentUser = null;
let currentScreen = "home";

const screens = document.querySelectorAll(".screen");

function goTo(screenName) {
  const target = document.getElementById("screen-" + screenName);
  if (!target) return;

  screens.forEach(screen => screen.classList.remove("active"));
  target.classList.add("active");
  currentScreen = screenName;

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.go === screenName);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (screenName === "publish") updatePublishAccess();
  if (screenName === "account") updateAccount();
}

document.addEventListener("click", event => {
  const navigation = event.target.closest("[data-go]");
  if (navigation) goTo(navigation.dataset.go);
});

function showMessage(element, message, success = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("success-message", success);
}

function makeProductCard(product) {
  const card = document.createElement("article");
  card.className = "product-card";

  const category = document.createElement("span");
  category.className = "product-category";
  category.textContent = product.category;

  const name = document.createElement("h3");
  name.textContent = product.name;

  const description = document.createElement("p");
  description.textContent = product.description;

  const price = document.createElement("div");
  price.className = "price";
  price.textContent = "$" + Number(product.price).toFixed(2) + " MXN";

  card.append(category, name, description, price);
  return card;
}

function renderProducts() {
  const search = ($("#search")?.value || "").toLowerCase().trim();
  const category = $("#category")?.value || "Todos";

  const filtered = products.filter(product => {
    const name = String(product.name || "").toLowerCase();
    const description = String(product.description || "").toLowerCase();

    return (
      (name.includes(search) || description.includes(search)) &&
      (category === "Todos" || product.category === category)
    );
  });

  const container = $("#products");
  if (container) {
    container.replaceChildren();

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No encontramos productos disponibles.";
      container.appendChild(empty);
    } else {
      filtered.forEach(product => container.appendChild(makeProductCard(product)));
    }
  }

  const home = $("#homeProducts");
  if (home) {
    home.replaceChildren();

    const recent = products.slice(0, 4);

    if (!recent.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Próximamente encontrarás productos aquí.";
      home.appendChild(empty);
    } else {
      recent.forEach(product => home.appendChild(makeProductCard(product)));
    }
  }
}

async function loadProducts() {
  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/products");
    if (!response.ok) throw new Error("No se pudo cargar el catálogo.");

    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Respuesta inválida.");

    products = data;
    renderProducts();
  } catch (error) {
    ["#products", "#homeProducts"].forEach(selector => {
      const container = $(selector);
      if (container) container.textContent = error.message;
    });
  }
}

$("#search")?.addEventListener("input", renderProducts);
$("#category")?.addEventListener("change", renderProducts);

document.querySelectorAll("[data-category]").forEach(button => {
  button.addEventListener("click", () => {
    const category = button.dataset.category;
    const selector = $("#category");

    if (selector) selector.value = category;

    goTo("explore");
    renderProducts();
  });
});

// Mostrar u ocultar contraseña
document.querySelectorAll("[data-password]").forEach(button => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.password);
    if (!input) return;

    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    button.textContent = visible ? "OCULTAR" : "VER";
  });
});

// Consultar sesión actual
async function loadCurrentUser() {
  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/auth/me");
    if (!response.ok) {
      currentUser = null;
      updateAccount();
      return;
    }

    const data = await response.json();
    currentUser = data.user || null;
  } catch {
    currentUser = null;
  }

  updateAccount();
  updatePublishAccess();
}

function updateAccount() {
  const guest = $("#accountGuest");
  const userPanel = $("#accountUser");

  if (!guest || !userPanel) return;

  guest.classList.toggle("hidden", Boolean(currentUser));
  userPanel.classList.toggle("hidden", !currentUser);

  if (currentUser) {
    $("#profileUsername").textContent = currentUser.username;
    $("#profileEmail").textContent = currentUser.email;
  }
}

function updatePublishAccess() {
  const notice = $("#publishAccess");
  const form = $("#publishForm");

  if (!notice || !form) return;

  notice.classList.toggle("hidden", Boolean(currentUser));
  form.classList.toggle("hidden", !currentUser);
}

// Registro
$("#registerForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const message = $("#registerMessage");
  const data = Object.fromEntries(new FormData(form));

  button.disabled = true;
  button.textContent = "CREANDO CUENTA...";
  showMessage(message, "");

  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "No se pudo crear la cuenta.");

    form.reset();
    await loadCurrentUser();

    if (!currentUser) throw new Error("La cuenta se creó, pero no se pudo iniciar sesión.");

    goTo("account");
  } catch (error) {
    showMessage(message, error.message);
  } finally {
    button.disabled = false;
    button.textContent = "CREAR MI CUENTA ↗";
  }
});

// Inicio de sesión
$("#loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const message = $("#loginMessage");
  const data = Object.fromEntries(new FormData(form));

  button.disabled = true;
  button.textContent = "VERIFICANDO...";
  showMessage(message, "");

  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "No se pudo iniciar sesión.");

    form.reset();
    await loadCurrentUser();

    if (!currentUser) throw new Error("No se pudo consultar la cuenta.");

    goTo("account");
  } catch (error) {
    showMessage(message, error.message);
  } finally {
    button.disabled = false;
    button.textContent = "ENTRAR AL SISTEMA ↗";
  }
});

// Cerrar sesión
$("#logoutButton")?.addEventListener("click", async () => {
  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/auth/logout", { method: "POST" });
    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "No se pudo cerrar sesión.");

    currentUser = null;
    updateAccount();
    updatePublishAccess();
    goTo("home");
  } catch (error) {
    alert(error.message);
  }
});

// Publicaciones: solo usuarios conectados
$("#publishForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) {
    goTo("login");
    return;
  }

  const form = event.currentTarget;
  const button = form.querySelector("button[type='submit']");
  const message = $("#formMessage");
  const data = Object.fromEntries(new FormData(form));

  button.disabled = true;
  button.textContent = "ENVIANDO...";
  showMessage(message, "");

  try {
    const response = await apiFetch("https://hpf-market.onrender.com/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "No se pudo enviar la publicación.");

    form.reset();
    showMessage(message, "✓ Publicación enviada para revisión.", true);
  } catch (error) {
    showMessage(message, error.message);
  } finally {
    button.disabled = false;
    button.textContent = "ENVIAR A REVISIÓN ↗";
  }
});

// Inicio de la aplicación
async function initializeApp() {
  await Promise.all([loadProducts(), loadCurrentUser()]);
}

initializeApp();
