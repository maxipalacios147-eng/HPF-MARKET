
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "products.json");

const CATEGORIES = [
  "Scripts",
  "Bots",
  "Software",
  "Recursos digitales",
  "Servicios digitales"
];

if (
  !process.env.ADMIN_PASSWORD ||
  !process.env.SESSION_SECRET ||
  process.env.ADMIN_PASSWORD.startsWith("CAMBIA_") ||
  process.env.SESSION_SECRET.startsWith("CAMBIA_")
) {
  throw new Error("Configura tus secretos privados en .env");
}

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(session({
  name: "hpf_admin",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 30 * 60 * 1000
  }
}));

function readProducts() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveProducts(products) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(products, null, 2));
}

function adminOnly(req, res, next) {
  if (!req.session.isAdmin) {
    return res.status(401).json({
      error: "Inicia sesión como administrador."
    });
  }

  next();
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (req, res) => {
  res.sendFile(path.join(__dirname, "style.css"));
});

app.get("/app.js", (req, res) => {
  res.sendFile(path.join(__dirname, "app.js"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
});

// Catálogo público: únicamente publicaciones aprobadas
app.get("/api/products", (req, res) => {
  const approved = readProducts()
    .filter(p =>
      p.status === "approved" &&
      CATEGORIES.includes(p.category)
    )
    .map(({ id, name, description, price, category }) => ({
      id,
      name,
      description,
      price,
      category
    }));

  res.json(approved);
});

// Enviar publicación para revisión
app.post("/api/products", (req, res) => {
  const { name, description, price, category, contact } = req.body || {};

  if (
    typeof name !== "string" ||
    typeof description !== "string" ||
    typeof contact !== "string" ||
    !name.trim() ||
    !description.trim() ||
    !contact.trim() ||
    name.trim().length > 80 ||
    description.trim().length > 500 ||
    contact.trim().length > 100 ||
    !Number.isFinite(Number(price)) ||
    Number(price) <= 0 ||
    Number(price) > 10000000 ||
    !CATEGORIES.includes(category)
  ) {
    return res.status(400).json({
      error: "Revisa los datos de tu publicación."
    });
  }

  const products = readProducts();

  const product = {
    id: crypto.randomUUID(),
    name: name.trim(),
    description: description.trim(),
    price: Number(price),
    category,
    contact: contact.trim(),
    status: "pending",
    createdAt: new Date().toISOString()
  };

  products.push(product);
  saveProducts(products);

  res.status(201).json({
    message: "Publicación enviada para revisión."
  });
});

// Inicio de sesión administrativo
app.post("/api/admin/login", (req, res, next) => {
  const password = req.body?.password;

  if (
    typeof password !== "string" ||
    password !== process.env.ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      error: "Contraseña incorrecta."
    });
  }

  req.session.regenerate(err => {
    if (err) return next(err);

    req.session.isAdmin = true;

    req.session.save(err => {
      if (err) return next(err);

      res.json({
        message: "Sesión iniciada correctamente."
      });
    });
  });
});

// Cerrar sesión
app.post("/api/admin/logout", adminOnly, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("hpf_admin");
    res.json({ message: "Sesión cerrada." });
  });
});

// Publicaciones pendientes
app.get("/api/admin/products", adminOnly, (req, res) => {
  res.json(
    readProducts().filter(p => p.status === "pending")
  );
});

// Aprobar o rechazar
app.patch("/api/admin/products/:id", adminOnly, (req, res) => {
  const { status } = req.body || {};

  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({
      error: "Estado inválido."
    });
  }

  const products = readProducts();
  const product = products.find(p => p.id === req.params.id);

  if (!product || product.status !== "pending") {
    return res.status(404).json({
      error: "Publicación pendiente no encontrada."
    });
  }

  product.status = status;
  saveProducts(products);

  res.json({
    message: "Publicación actualizada."
  });
});

// Errores
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({
    error: "Error interno del servidor."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("--------------------------------");
  console.log("        HPF MARKET ONLINE");
  console.log("--------------------------------");
  console.log(`Puerto: ${PORT}`);
});

