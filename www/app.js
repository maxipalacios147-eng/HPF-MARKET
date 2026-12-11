const productsContainer = document.getElementById("products");
const searchInput = document.getElementById("search");
const categorySelect = document.getElementById("category");
const publishForm = document.getElementById("publishForm");
const formMessage = document.getElementById("formMessage");

let products = [];

function renderProducts() {
  const search = searchInput.value.toLowerCase().trim();
  const category = categorySelect.value;

  const filtered = products.filter(product => {
    const name = String(product.name || "").toLowerCase();
    const description = String(product.description || "").toLowerCase();

    const matchesSearch =
      name.includes(search) || description.includes(search);

    const matchesCategory =
      category === "Todos" || product.category === category;

    return matchesSearch && matchesCategory;
  });

  productsContainer.replaceChildren();

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Todavía no hay productos disponibles. ¡Vuelve pronto!";
    productsContainer.appendChild(empty);
    return;
  }

  filtered.forEach(product => {
    const card = document.createElement("article");
    card.className = "product-card";

    const categoryLabel = document.createElement("span");
    categoryLabel.className = "product-category";
    categoryLabel.textContent = product.category;

    const name = document.createElement("h3");
    name.textContent = product.name;

    const description = document.createElement("p");
    description.textContent = product.description;

    const price = document.createElement("div");
    price.className = "price";
    price.textContent = "$" + Number(product.price).toFixed(2) + " MXN";

    card.append(categoryLabel, name, description, price);
    productsContainer.appendChild(card);
  });
}

async function loadProducts() {
  productsContainer.textContent = "Cargando catálogo...";

  try {
    const response = await fetch("/api/products");

    if (!response.ok) {
      throw new Error("No se pudo cargar el catálogo.");
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error("Respuesta del servidor inválida.");
    }

    products = data;
    renderProducts();
  } catch (error) {
    productsContainer.textContent = error.message;
  }
}

searchInput.addEventListener("input", renderProducts);
categorySelect.addEventListener("change", renderProducts);

document.querySelectorAll(".category-card").forEach(card => {
  card.addEventListener("click", () => {
    categorySelect.value = card.dataset.category;
    renderProducts();

    document.getElementById("catalogo").scrollIntoView({
      behavior: "smooth"
    });
  });
});

publishForm.addEventListener("submit", async event => {
  event.preventDefault();

  const button = publishForm.querySelector("button[type='submit']");
  button.disabled = true;
  button.textContent = "ENVIANDO...";
  formMessage.textContent = "";

  const data = Object.fromEntries(new FormData(publishForm));

  try {
    const response = await fetch("/api/products", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "No se pudo enviar la publicación.");
    }

    publishForm.reset();
    formMessage.textContent =
      "✓ Publicación enviada. Espera la revisión del administrador.";
  } catch (error) {
    formMessage.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "ENVIAR PUBLICACIÓN →";
  }
});

loadProducts();
