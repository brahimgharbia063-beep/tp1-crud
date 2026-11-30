

const express = require("express");
const cors = require("cors");
const pool = require("./db");
const client = require("prom-client");

const app = express();

// Prometheus configuration
const register = new client.Registry();

client.collectDefaultMetrics({
  register,
  prefix: "crud_",
});

const httpRequestsTotal = new client.Counter({
  name: "crud_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
  registers: [register],
});

const httpRequestDuration = new client.Histogram({
  name: "crud_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route"],
  registers: [register],
  buckets: [0.1, 0.3, 0.5, 1, 2, 5],
});

app.use(cors());
app.use(express.json());

// Collect HTTP request metrics
app.use((req, res, next) => {
  if (req.path === "/metrics") return next();

  const start = process.hrtime();

  res.on("finish", () => {
    const duration = process.hrtime(start);
    const seconds = duration[0] + duration[1] / 1e9;
    const route = req.route?.path || "unmatched";

    httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: String(res.statusCode),
    });

    httpRequestDuration.observe(
      { method: req.method, route },
      seconds
    );
  });

  next();
});

// Prometheus metrics endpoint
app.get("/metrics", async (req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

// Health endpoint
app.get("/", (req, res) => {
  res.send("CRUD API is running!");
});

// 1. Display all products
app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY id DESC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// 2. Get one product
app.get("/api/products/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products WHERE id = $1",
      [req.params.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Produit introuvable" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// 3. Add a product
app.post("/api/products", async (req, res) => {
  const { name, description, price, quantity } = req.body;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    !Number.isFinite(Number(price)) ||
    Number(price) < 0 ||
    !Number.isInteger(Number(quantity)) ||
    Number(quantity) < 0
  ) {
    return res.status(400).json({ error: "Données invalides" });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (name, description, price, quantity)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name.trim(), description || "", price, quantity]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// 4. Update a product
app.put("/api/products/:id", async (req, res) => {
  const { name, description, price, quantity } = req.body;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    !Number.isFinite(Number(price)) ||
    Number(price) < 0 ||
    !Number.isInteger(Number(quantity)) ||
    Number(quantity) < 0
  ) {
    return res.status(400).json({ error: "Données invalides" });
  }

  try {
    const result = await pool.query(
      `UPDATE products
       SET name = $1, description = $2, price = $3, quantity = $4
       WHERE id = $5
       RETURNING *`,
      [name.trim(), description || "", price, quantity, req.params.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Produit introuvable" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// 5. Delete a product
app.delete("/api/products/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Produit introuvable" });
    }

    res.json({ message: "Produit supprimé avec succès" });
  } catch (err) {
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// Start backend
const PORT = process.env.PORT || 3001;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
