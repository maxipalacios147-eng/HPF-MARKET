require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const app = express();
const PORT = process.env.PORT || 3000;

const DATA_FILE = path.join(__dirname, "products.json");
const USERS_FILE = path.join(__dirname, "users.json");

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

const allowedOrigins = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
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
    sameSite: "none",
    secure: process.env.NODE_ENV === "production",
    maxAge: 30 * 60 * 1000
  }
}));

// Almacenamiento de datos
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

function readUsers() {
  if (!fs.existsSync(USERS_FILE)) return [];
  const data = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  if (!Array.isArray(data)) throw new Error("Base de usuarios inválida");
  return data;
}

function saveUsers(users) {
  const temp = USERS_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(users, null, 2), { mode: 0o600 });
  fs.renameSync(temp, USERS_FILE);
}

// Seguridad de contraseñas
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return {
    salt: salt.toString("hex"),
    hash: derived.toString("hex")
  };
}

async function verifyPassword(password, user) {
  try {
    const salt = Buffer.from(user.salt, "hex");
    const expected = Buffer.from(user.passwordHash, "hex");
    const actual = await scrypt(password, salt, 64);

    return expected.length === actual.length &&
      crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    createdAt: user.createdAt
  };
}

// Protección de rutas
function adminOnly(req, res, next) {
  if (!req.session.isAdmin) {
    return res.status(401).json({
      error: "Inicia sesión como administrador."
    });
  }
  next();
}

function userOnly(req, res, next) {
  if (!req.session.userId || req.session.isAdmin) {
    return res.status(401).json({
      error: "Inicia sesión para continuar."
    });
  }
  next();
}

function startSession(req, res, data) {
  req.session.regenerate(err => {
    if (err) {
      return res.status(500).json({ error: "No se pudo iniciar la sesión." });
    }

    Object.assign(req.session, data);

    req.session.save(err => {
      if (err) {
        return res.status(500).json({ error: "No se pudo guardar la sesión." });
      }
      res.json({ message: "Sesión iniciada correctamente." });
    });
  });
}

// Páginas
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

// REGISTRO DE CLIENTES
app.post("/api/auth/register", async (req, res, next) => {
  try {
    const { username, email, password } = req.body || {};

    if (
      typeof username !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({ error: "Completa todos los campos." });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      return res.status(400).json({
        error: "El usuario debe tener entre 3 y 20 caracteres: letras, números o guion bajo."
      });
    }

    if (
      cleanEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      return res.status(400).json({ error: "Correo electrónico inválido." });
    }

    if (password.length < 10 || password.length > 128) {
      return res.status(400).json({
        error: "La contraseña debe tener entre 10 y 128 caracteres."
      });
    }

    const users = readUsers();

    if (users.some(u =>
      u.email === cleanEmail ||
      u.username.toLowerCase() === cleanUsername.toLowerCase()
    )) {
      return res.status(409).json({
        error: "Ese usuario o correo ya está registrado."
      });
    }

    const credentials = await hashPassword(password);

    const user = {
      id: crypto.randomUUID(),
      username: cleanUsername,
      email: cleanEmail,
      salt: credentials.salt,
      passwordHash: credentials.hash,
      createdAt: new Date().toISOString()
    };

    users.push(user);
    saveUsers(users);

    startSession(req, res, { userId: user.id });
  } catch (error) {
    next(error);
  }
});

// INICIO DE SESIÓN DE CLIENTES
app.post("/api/auth/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      email.length > 254 ||
      password.length > 128
    ) {
      return res.status(400).json({ error: "Datos inválidos." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = readUsers().find(u => u.email === cleanEmail);

    if (!user || !(await verifyPassword(password, user))) {
      return res.status(401).json({
        error: "Correo o contraseña incorrectos."
      });
    }

    startSession(req, res, { userId: user.id });
  } catch (error) {
    next(error);
  }
});

// CONSULTAR CUENTA ACTIVA
app.get("/api/auth/me", userOnly, (req, res) => {
  const user = readUsers().find(u => u.id === req.session.userId);

  if (!user) {
    return res.status(401).json({ error: "Cuenta no encontrada." });
  }

  res.json({ user: publicUser(user) });
});

// CERRAR SESIÓN DE CLIENTE
app.post("/api/auth/logout", userOnly, (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({ error: "No se pudo cerrar la sesión." });
    }

    res.clearCookie("hpf_admin");
    res.json({ message: "Sesión cerrada." });
  });
});

// CATÁLOGO PÚBLICO
app.get("/api/products", (req, res) => {
  const approved = readProducts()
    .filter(p =>
      p.status === "approved" &&
      CATEGORIES.includes(p.category)
    )
    .map(({ id, name, description, price, category }) => ({
      id, name, description, price, category
    }));

  res.json(approved);
});

// PUBLICAR PRODUCTO
app.post("/api/products", userOnly, (req, res) => {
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

// INICIO DE SESIÓN ADMINISTRATIVO
app.post("/api/admin/login", (req, res) => {
  const password = req.body?.password;

  if (
    typeof password !== "string" ||
    password !== process.env.ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      error: "Contraseña incorrecta."
    });
  }

  startSession(req, res, { isAdmin: true });
});

// CERRAR SESIÓN ADMINISTRATIVA
app.post("/api/admin/logout", adminOnly, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("hpf_admin");
    res.json({ message: "Sesión cerrada." });
  });
});

// PRODUCTOS PENDIENTES
app.get("/api/admin/products", adminOnly, (req, res) => {
  res.json(readProducts().filter(p => p.status === "pending"));
});

// APROBAR O RECHAZAR
app.patch("/api/admin/products/:id", adminOnly, (req, res) => {
  const { status } = req.body || {};

  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Estado inválido." });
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

  res.json({ message: "Publicación actualizada." });
});

// ERRORES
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
