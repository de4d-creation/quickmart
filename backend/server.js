const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
require("dotenv").config();

const adminMiddleware = require("./middleware/admin");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "quickmart",
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL error:", err.message);
});

// ================= AUTHENTICATION =================

function authenticateToken(req, res, next) {
  const header = req.headers.authorization;

  const token = header?.startsWith("Bearer ")
    ? header.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication token required",
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({
      success: false,
      message: "Authentication configuration missing",
    });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token. Please login again.",
    });
  }
}

// ================= HOME =================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "QuickMart API is running",
  });
});

// ================= DATABASE CHECK =================

app.get("/api/db-check", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      success: true,
      message: "PostgreSQL connected",
      time: result.rows[0].now,
    });
  } catch (error) {
    console.error("DB check error:", error);

    res.status(500).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

// ================= AUTH ROUTES =================

const authRouter = require("./routes/auth");
app.use("/api/auth", authRouter);

// ================= PRODUCTS =================

app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY id"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Products error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
});

// ================= PLACE ORDER =================

app.post("/api/orders", authenticateToken, async (req, res) => {
  const {
    customer_name,
    phone,
    delivery_address,
    city,
    pincode,
    items,
  } = req.body || {};

  if (
    typeof customer_name !== "string" ||
    !customer_name.trim() ||
    typeof phone !== "string" ||
    !phone.trim() ||
    typeof delivery_address !== "string" ||
    !delivery_address.trim() ||
    typeof city !== "string" ||
    !city.trim() ||
    typeof pincode !== "string" ||
    !pincode.trim() ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Complete delivery details and cart items are required",
    });
  }

  if (
    customer_name.trim().length > 100 ||
    phone.trim().length > 20 ||
    delivery_address.trim().length > 1000 ||
    city.trim().length > 100 ||
    pincode.trim().length > 10
  ) {
    return res.status(400).json({
      success: false,
      message: "One or more delivery fields are too long",
    });
  }

  const normalizedItems = [];
  const seen = new Set();

  for (const item of items) {
    const productId = Number(item.product_id);
    const quantity = Number(item.quantity);

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      seen.has(productId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid or duplicate cart item",
      });
    }

    seen.add(productId);
    normalizedItems.push({ productId, quantity });
  }

  let client;
  let transactionStarted = false;

  try {
    client = await pool.connect();

    await client.query("BEGIN");
    transactionStarted = true;

    const ids = normalizedItems.map(
      (item) => item.productId
    );

    const productResult = await client.query(
      `SELECT id, name, price, stock_quantity
       FROM products
       WHERE id = ANY($1::int[])
       ORDER BY id
       FOR UPDATE`,
      [ids]
    );

    if (productResult.rows.length !== ids.length) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        success: false,
        message: "One or more products are unavailable",
      });
    }

    const productMap = new Map(
      productResult.rows.map((product) => [
        Number(product.id),
        product,
      ])
    );

    // Validate stock before creating the order.
    for (const item of normalizedItems) {
      const product = productMap.get(item.productId);
      const available = Number(product.stock_quantity);

      if (available < item.quantity) {
        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(409).json({
          success: false,
          message: `Insufficient stock for ${product.name}. Available: ${available}`,
        });
      }
    }

    let total = 0;

    const orderItems = normalizedItems.map((item) => {
      const product = productMap.get(item.productId);
      const price = Number(product.price);

      const lineTotal =
        Math.round(price * item.quantity * 100) / 100;

      total += lineTotal;

      return {
        product_id: product.id,
        product_name: product.name,
        unit_price: price,
        quantity: item.quantity,
        line_total: lineTotal,
      };
    });

    total = Math.round(total * 100) / 100;

    const orderResult = await client.query(
      `INSERT INTO orders
       (user_id, customer_name, phone, delivery_address,
        city, pincode, total_amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, customer_name, phone, delivery_address,
                 city, pincode, total_amount, status, created_at`,
      [
        req.user.id,
        customer_name.trim(),
        phone.trim(),
        delivery_address.trim(),
        city.trim(),
        pincode.trim(),
        total,
      ]
    );

    const order = orderResult.rows[0];

    for (const item of orderItems) {
      await client.query(
        `INSERT INTO order_items
         (order_id, product_id, product_name, unit_price,
          quantity, line_total)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          order.id,
          item.product_id,
          item.product_name,
          item.unit_price,
          item.quantity,
          item.line_total,
        ]
      );

      const stockUpdate = await client.query(
        `UPDATE products
         SET stock_quantity = stock_quantity - $1
         WHERE id = $2 AND stock_quantity >= $1
         RETURNING stock_quantity`,
        [item.quantity, item.product_id]
      );

      if (stockUpdate.rowCount !== 1) {
        throw new Error(
          `Stock deduction failed for product ${item.product_id}`
        );
      }
    }

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order,
      items: orderItems,
    });
  } catch (error) {
    if (client && transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Place order error:", error.stack || error);

    return res.status(500).json({
      success: false,
      message: "Could not place order",
    });
  } finally {
    if (client) client.release();
  }
});

// ================= MY ORDERS =================

app.get("/api/orders/my", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, customer_name, phone, delivery_address,
              city, pincode, total_amount, status, created_at
       FROM orders
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.json({
      success: true,
      orders: result.rows,
    });
  } catch (error) {
    console.error("My orders error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch your orders",
    });
  }
});

// ================= SINGLE ORDER DETAILS =================

app.get("/api/orders/:id", authenticateToken, async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const orderResult = await pool.query(
      `SELECT id, customer_name, phone, delivery_address,
              city, pincode, total_amount, status, created_at
       FROM orders
       WHERE id = $1 AND user_id = $2`,
      [orderId, req.user.id]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    const itemsResult = await pool.query(
      `SELECT product_id, product_name, unit_price,
              quantity, line_total
       FROM order_items
       WHERE order_id = $1`,
      [orderId]
    );

    res.json({
      success: true,
      order: orderResult.rows[0],
      items: itemsResult.rows,
    });
  } catch (error) {
    console.error("Order details error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch order details",
    });
  }
});

const riderMiddleware = require("./middleware/rider");

// ================= RIDER: ASSIGNED ORDERS =================

app.get("/api/rider/orders", riderMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         o.id,
         o.customer_name,
         o.phone,
         o.delivery_address,
         o.city,
         o.pincode,
         o.total_amount,
         o.status,
         o.rider_accepted,
         o.created_at,
         COALESCE(
           json_agg(
             json_build_object(
               'product_name', p.name,
               'quantity', oi.quantity,
               'price', oi.unit_price
             )
           ) FILTER (WHERE oi.id IS NOT NULL),
           '[]'
         ) AS items
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.rider_id = $1
       GROUP BY o.id
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );

    res.json({
      success: true,
      orders: result.rows,
    });
  } catch (error) {
    console.error("Rider orders error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not fetch assigned orders",
    });
  }
});

// ================= RIDER: ORDER ACTIONS =================

// ACCEPT ASSIGNED ORDER
app.patch("/api/rider/orders/:id/accept", riderMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE orders
       SET rider_accepted = TRUE
       WHERE id = $1
         AND rider_id = $2
         AND rider_accepted = FALSE
         AND status NOT IN ('Delivered', 'Cancelled')
       RETURNING id, status, rider_accepted`,
      [req.params.id, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: "Order unavailable, already accepted, or not assigned to you",
      });
    }

    res.json({
      success: true,
      message: "Order accepted",
      order: result.rows[0],
    });
  } catch (error) {
    console.error("Accept order error:", error.message);
    res.status(500).json({
      success: false,
      message: "Could not accept order",
    });
  }
});

// MARK OUT FOR DELIVERY
app.patch("/api/rider/orders/:id/out-for-delivery", riderMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE orders
       SET status = 'Out for Delivery'
       WHERE id = $1
         AND rider_id = $2
         AND rider_accepted = TRUE
         AND status = 'Processing'
       RETURNING id, status`,
      [req.params.id, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: "Order must be assigned to you, accepted, and processing",
      });
    }

    res.json({
      success: true,
      message: "Order is out for delivery",
      order: result.rows[0],
    });
  } catch (error) {
    console.error("Out for delivery error:", error.message);
    res.status(500).json({
      success: false,
      message: "Could not update order",
    });
  }
});

// MARK DELIVERED
app.patch("/api/rider/orders/:id/delivered", riderMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE orders
       SET status = 'Delivered'
       WHERE id = $1
         AND rider_id = $2
         AND status = 'Out for Delivery'
       RETURNING id, status`,
      [req.params.id, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(400).json({
        success: false,
        message: "Only your out-for-delivery orders can be marked delivered",
      });
    }

    res.json({
      success: true,
      message: "Order delivered successfully",
      order: result.rows[0],
    });
  } catch (error) {
    console.error("Delivered error:", error.message);
    res.status(500).json({
      success: false,
      message: "Could not update order",
    });
  }
});

// ================= ADMIN: RIDER MANAGEMENT =================

// ASSIGN RIDER TO ORDER
app.patch("/api/admin/orders/:id/assign-rider", adminMiddleware, async (req, res) => {
  try {
    const { rider_id } = req.body;
    const orderId = req.params.id;

    if (!rider_id) {
      return res.status(400).json({
        success: false,
        message: "Rider ID is required",
      });
    }

    const rider = await pool.query(
      "SELECT id FROM users WHERE id = $1 AND role = 'rider'",
      [rider_id]
    );

    if (rider.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Rider not found",
      });
    }

    const order = await pool.query(
      "SELECT id, status FROM orders WHERE id = $1",
      [orderId]
    );

    if (order.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    if (["Delivered", "Cancelled"].includes(order.rows[0].status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot assign rider to completed or cancelled order",
      });
    }

    const result = await pool.query(
      `UPDATE orders
       SET rider_id = $1
       WHERE id = $2
       RETURNING id, rider_id, status`,
      [rider_id, orderId]
    );

    res.json({
      success: true,
      message: "Rider assigned successfully",
      order: result.rows[0],
    });
  } catch (error) {
    console.error("Assign rider error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not assign rider",
    });
  }
});

// CREATE RIDER
app.post("/api/admin/riders", adminMiddleware, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (
      typeof name !== "string" ||
      !name.trim() ||
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: "Name, valid email and password (minimum 8 characters) are required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existing = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [normalizedEmail]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email already registered",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'rider')
       RETURNING id, name, email, role, created_at`,
      [name.trim(), normalizedEmail, passwordHash]
    );

    return res.status(201).json({
      success: true,
      message: "Rider account created successfully",
      rider: result.rows[0],
    });
  } catch (error) {
    console.error("Create rider error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not create rider account",
    });
  }
});

// GET ALL RIDERS
app.get("/api/admin/riders", adminMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, created_at
       FROM users
       WHERE role = 'rider'
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      riders: result.rows,
    });
  } catch (error) {
    console.error("Fetch riders error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not fetch riders",
    });
  }
});

// ================= ADMIN: GET ALL ORDERS =================

app.get("/api/admin/orders", adminMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         o.id,
         o.user_id,
         o.customer_name,
         o.phone,
         o.delivery_address,
         o.city,
         o.pincode,
         o.total_amount,
         o.status,
         o.rider_id,
         o.created_at,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'product_id', oi.product_id,
                 'product_name', oi.product_name,
                 'unit_price', oi.unit_price,
                 'quantity', oi.quantity,
                 'line_total', oi.line_total
               )
             )
             FROM order_items oi
             WHERE oi.order_id = o.id
           ),
           '[]'::json
         ) AS items
       FROM orders o
       ORDER BY o.created_at DESC`
    );

    res.json({
      success: true,
      orders: result.rows,
    });
  } catch (error) {
    console.error("Admin orders error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch admin orders",
    });
  }
});

// ================= ADMIN: UPDATE ORDER STATUS =================

app.patch(
  "/api/admin/orders/:id/status",
  adminMiddleware,
  async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body;

    const allowedStatuses = [
      "Placed",
      "Processing",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ];

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !allowedStatuses.includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID or status",
      });
    }

    try {
      const result = await pool.query(
        "UPDATE orders SET status = $1 WHERE id = $2 RETURNING *",
        [status, id]
      );

      if (!result.rows.length) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
        });
      }

      res.json({
        success: true,
        order: result.rows[0],
      });
    } catch (error) {
      console.error("Status update error:", error);

      res.status(500).json({
        success: false,
        message: "Status update failed",
      });
    }
  }
);

// ================= ADMIN: GET PRODUCTS =================

app.get("/api/admin/products", adminMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY id"
    );

    res.json({
      success: true,
      products: result.rows,
    });
  } catch (error) {
    console.error("Admin products error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch products",
    });
  }
});

// ================= ADMIN: ADD PRODUCT =================

app.post("/api/admin/products", adminMiddleware, async (req, res) => {
  const {
    name,
    category,
    description = "",
    price,
    original_price = null,
    stock_quantity = 50,
    low_stock_threshold = 5,
  } = req.body || {};

  const stock = Number(stock_quantity);
  const threshold = Number(low_stock_threshold);

  const original =
    original_price === "" || original_price == null
      ? null
      : Number(original_price);

  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof category !== "string" ||
    !category.trim() ||
    !Number.isFinite(Number(price)) ||
    Number(price) <= 0 ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    !Number.isInteger(threshold) ||
    threshold < 0 ||
    (original !== null &&
      (!Number.isFinite(original) || original < 0))
  ) {
    return res.status(400).json({
      success: false,
      message: "Enter valid product details and stock values",
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products
       (name, category, description, price, original_price,
        stock_quantity, low_stock_threshold)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        name.trim(),
        category.trim(),
        typeof description === "string" ? description.trim() : "",
        Number(price),
        original,
        stock,
        threshold,
      ]
    );

    res.status(201).json({
      success: true,
      product: result.rows[0],
    });
  } catch (error) {
    console.error("Add product error:", error);

    res.status(500).json({
      success: false,
      message: "Product creation failed",
    });
  }
});

// ================= ADMIN: EDIT PRODUCT =================

app.put("/api/admin/products/:id", adminMiddleware, async (req, res) => {
  const id = Number(req.params.id);

  const {
    name,
    category,
    description = "",
    price,
    original_price = null,
    stock_quantity,
    low_stock_threshold,
  } = req.body || {};

  const stock = Number(stock_quantity);
  const threshold = Number(low_stock_threshold);

  const original =
    original_price === "" || original_price == null
      ? null
      : Number(original_price);

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    typeof name !== "string" ||
    !name.trim() ||
    typeof category !== "string" ||
    !category.trim() ||
    !Number.isFinite(Number(price)) ||
    Number(price) <= 0 ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    !Number.isInteger(threshold) ||
    threshold < 0 ||
    (original !== null &&
      (!Number.isFinite(original) || original < 0))
  ) {
    return res.status(400).json({
      success: false,
      message: "Enter valid product details and stock values",
    });
  }

  try {
    const result = await pool.query(
      `UPDATE products
       SET name = $1,
           category = $2,
           description = $3,
           price = $4,
           original_price = $5,
           stock_quantity = $6,
           low_stock_threshold = $7
       WHERE id = $8
       RETURNING *`,
      [
        name.trim(),
        category.trim(),
        typeof description === "string" ? description.trim() : "",
        Number(price),
        original,
        stock,
        threshold,
        id,
      ]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.json({
      success: true,
      message: "Product updated successfully",
      product: result.rows[0],
    });
  } catch (error) {
    console.error("Admin product update error:", error);

    res.status(500).json({
      success: false,
      message: "Product update failed",
    });
  }
});

// ================= ADMIN: DELETE PRODUCT =================

app.delete("/api/admin/products/:id", adminMiddleware, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID",
    });
  }

  try {
    const result = await pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING id",
      [id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    console.error("Delete product error:", error);

    res.status(500).json({
      success: false,
      message: "Product deletion failed. This product may be linked to existing orders.",
    });
  }
});

// ================= 404 HANDLER =================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ================= DATABASE MIGRATION + START SERVER =================

async function startServer() {
  try {
    await pool.query(`
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS stock_quantity
      INTEGER NOT NULL DEFAULT 50
    `);

    await pool.query(`
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS low_stock_threshold
      INTEGER NOT NULL DEFAULT 5
    `);

    const server = app.listen(PORT, () => {
      console.log(`QuickMart API listening on port ${PORT}`);
      console.log("Stock management is ready.");
    });

    server.on("error", (err) => {
      console.error("SERVER ERROR:", err);
    });
  } catch (error) {
    console.error("Database migration failed:", error);
    process.exit(1);
  }
}

startServer();