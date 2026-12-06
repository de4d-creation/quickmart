import React, { useEffect, useMemo, useState } from "react";
import "./App.css";
import AuthModal from "./AuthModal";
import RiderDashboard from "./RiderDashboard";

const API_URL = "http://localhost:5000/api/products";

const categories = [
  { name: "All", emoji: "🛍️" },
  { name: "Dairy", emoji: "🥦" },
  { name: "Bakery", emoji: "🍞" },
  { name: "Fruits", emoji: "🍎" },
  { name: "Vegetables", emoji: "🥕" },
  { name: "Beverages", emoji: "🥤" },
  { name: "Snacks", emoji: "🍿" },
];

const getEmoji = (name = "") => {
  const n = name.toLowerCase();
  if (n.includes("milk")) return "🥛";
  if (n.includes("butter")) return "🧈";
  if (n.includes("bread")) return "🍞";
  if (n.includes("banana")) return "🍌";
  if (n.includes("apple")) return "🍎";
  if (n.includes("potato")) return "🥔";
  if (n.includes("tomato")) return "🍅";
  if (n.includes("cola")) return "🥤";
  if (n.includes("maggi")) return "🍜";
  if (n.includes("lays") || n.includes("chips")) return "🍟";
  return "🛒";
};

export default function App() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState({});
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminOrders, setAdminOrders] = useState([]);
  const [adminRiders, setAdminRiders] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [adminTab, setAdminTab] = useState("orders");
  const [analyticsRange, setAnalyticsRange] = useState("7d");
  const [adminProducts, setAdminProducts] = useState([]);
  const [productBusy, setProductBusy] = useState(false);
  const [productError, setProductError] = useState("");
  const [editingProductId, setEditingProductId] = useState(null);

  const [productForm, setProductForm] = useState({
    name: "",
    category: "Dairy",
    description: "",
    price: "",
    original_price: "",
    stock_quantity: "0",
    low_stock_threshold: "5",
  });

  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [orderDetails, setOrderDetails] = useState({});
  const [detailsLoadingId, setDetailsLoadingId] = useState(null);
  const [detailsError, setDetailsError] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderError, setOrderError] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);

  const [checkout, setCheckout] = useState({
    customer_name: "",
    phone: "",
    delivery_address: "",
    city: "",
    pincode: "",
  });

  const [authOpen, setAuthOpen] = useState(false);

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("quickmart_user")) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (currentUser?.name) {
      setCheckout((previous) => ({
        ...previous,
        customer_name: previous.customer_name || currentUser.name,
      }));
    }
  }, [currentUser]);

  function handleLogout() {
    localStorage.removeItem("quickmart_token");
    localStorage.removeItem("quickmart_user");
    setCurrentUser(null);
  }

  // ================= LOAD PRODUCTS =================

  async function refreshProducts() {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error("Could not load products.");
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error("Invalid product response.");
    }

    setProducts(data);

    // Remove cart quantities that exceed newly available stock.
    setCart((previous) => {
      const updated = { ...previous };

      data.forEach((product) => {
        const quantity = Number(updated[product.id] || 0);
        const stock = Number(product.stock_quantity ?? 0);

        if (stock <= 0) {
          delete updated[product.id];
        } else if (quantity > stock) {
          updated[product.id] = stock;
        }
      });

      return updated;
    });

    return data;
  }

  useEffect(() => {
    let active = true;

    async function loadProducts() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(API_URL);
        if (!response.ok) throw new Error("Could not load products.");

        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("Invalid product response.");

        if (active) setProducts(data);
      } catch (err) {
        if (active) {
          setError(err.message || "Backend connection failed.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProducts();

    return () => {
      active = false;
    };
  }, []);

  // ================= FILTER PRODUCTS =================

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesSearch =
        (product.name || "").toLowerCase().includes(search.toLowerCase()) ||
        (product.category || "").toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        category === "All" ||
        product.category?.toLowerCase() === category.toLowerCase();

      return matchesSearch && matchesCategory;
    });
  }, [products, search, category]);

  // ================= CART CALCULATIONS =================

  const cartItems = products
    .filter((product) => cart[product.id] > 0)
    .map((product) => ({
      ...product,
      quantity: cart[product.id],
    }));

  const cartCount = cartItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const cartTotal = cartItems.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );

  // ================= STOCK-AWARE CART =================

  function addToCart(product) {
    const stock = Number(product.stock_quantity ?? 0);

    if (stock <= 0) return;

    setCart((previous) => {
      const currentQuantity = Number(previous[product.id] || 0);

      if (currentQuantity >= stock) return previous;

      return {
        ...previous,
        [product.id]: currentQuantity + 1,
      };
    });
  }

  function changeQuantity(productId, amount) {
    const product = products.find(
      (item) => Number(item.id) === Number(productId)
    );

    if (!product) return;

    const stock = Number(product.stock_quantity ?? 0);

    setCart((previous) => {
      const nextQuantity =
        Number(previous[productId] || 0) + amount;

      const updated = { ...previous };

      if (nextQuantity <= 0) {
        delete updated[productId];
      } else if (nextQuantity <= stock) {
        updated[productId] = nextQuantity;
      }

      return updated;
    });
  }

  // ================= MY ORDERS =================

  async function openMyOrders() {
    const token = localStorage.getItem("quickmart_token");

    if (!token || !currentUser) {
      setAuthOpen(true);
      return;
    }

    setOrdersOpen(true);
    setOrdersLoading(true);
    setOrdersError("");

    try {
      const response = await fetch(
        "http://localhost:5000/api/orders/my",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Could not load your orders."
        );
      }

      const rows = Array.isArray(result)
        ? result
        : result.orders || result.data || [];

      if (!Array.isArray(rows)) {
        throw new Error("Unexpected orders response from server.");
      }

      setOrders(rows);
    } catch (err) {
      setOrdersError(err.message || "Unable to load orders.");
    } finally {
      setOrdersLoading(false);
    }
  }

  // ================= ADMIN: LOAD ORDERS =================

  async function loadAdminOrders() {  
    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    setAdminLoading(true);
    setAdminError("");

    try {
      const response = await fetch(
        "http://localhost:5000/api/admin/orders",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load admin orders."
        );
      }

      setAdminOrders(
        Array.isArray(result.orders) ? result.orders : []
      );

      setAdminOpen(true);
      await loadAdminRiders();
    } catch (err) {
      setAdminError(
        err.message || "Unable to load admin orders."
      );
    } finally {
      setAdminLoading(false);
    }
  }

  async function loadAdminRiders() {
    const token = localStorage.getItem("quickmart_token");

    try {
     const response = await fetch("http://localhost:5000/api/admin/riders", {
       headers: {
         Authorization: `Bearer ${token}`,
       },
      });

      const data = await response.json();

      if (response.ok) {
        setAdminRiders(
          Array.isArray(data) ? data :
          Array.isArray(data.riders) ? data.riders :
          Array.isArray(data.users) ? data.users : []
        );
      } else {
        setAdminError(data.message || "Failed to load riders");
      }
    } catch (error) {
    setAdminError(error.message);
    }
  }

  // ================= ADMIN: LOAD PRODUCTS =================

  async function loadAdminProducts() {
    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    setProductBusy(true);
    setProductError("");

    try {
      const response = await fetch(
        "http://localhost:5000/api/admin/products",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Could not load admin products."
        );
      }

      const rows = Array.isArray(result)
        ? result
        : result.products || result.data || [];

      if (!Array.isArray(rows)) {
        throw new Error("Unexpected products response.");
      }

      setAdminProducts(rows);
      setAdminTab("products");
      setAdminOpen(true);
    } catch (err) {
      setProductError(
        err.message || "Unable to load products."
      );
    } finally {
      setProductBusy(false);
    }
  }

  // ================= PRODUCT FORM =================

  function resetProductForm() {
    setEditingProductId(null);

    setProductForm({
      name: "",
      category: "Dairy",
      description: "",
      price: "",
      original_price: "",
      stock_quantity: "0",
      low_stock_threshold: "5",
    });

    setProductError("");
  }

  function startEditProduct(product) {
    setEditingProductId(product.id);

    setProductForm({
      name: product.name || "",
      category: product.category || "Dairy",
      description: product.description || "",
      price: String(product.price ?? ""),
      original_price: String(product.original_price ?? ""),
      stock_quantity: String(product.stock_quantity ?? 0),
      low_stock_threshold: String(
        product.low_stock_threshold ?? 5
      ),
    });

    setProductError("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  // ================= ADMIN: SAVE PRODUCT =================

  async function saveAdminProduct(event) {
    event.preventDefault();

    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    setProductBusy(true);
    setProductError("");

    const payload = {
      name: productForm.name.trim(),
      category: productForm.category,
      description: productForm.description.trim(),
      price: Number(productForm.price),
      original_price:
        productForm.original_price === ""
          ? null
          : Number(productForm.original_price),
      stock_quantity: Number(productForm.stock_quantity),
      low_stock_threshold: Number(
        productForm.low_stock_threshold
      ),
    };

    if (
      !payload.name ||
      !Number.isFinite(payload.price) ||
      payload.price <= 0 ||
      !Number.isInteger(payload.stock_quantity) ||
      payload.stock_quantity < 0 ||
      !Number.isInteger(payload.low_stock_threshold) ||
      payload.low_stock_threshold < 0
    ) {
      setProductError(
        "Enter valid product details, price, stock quantity and low-stock threshold."
      );
      setProductBusy(false);
      return;
    }

    try {
      const isEditing = editingProductId !== null;

      const response = await fetch(
        isEditing
          ? `http://localhost:5000/api/admin/products/${editingProductId}`
          : "http://localhost:5000/api/admin/products",
        {
          method: isEditing ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Could not save product."
        );
      }

      resetProductForm();
      await loadAdminProducts();
      await refreshProducts();
    } catch (err) {
      setProductError(
        err.message || "Product save failed."
      );
    } finally {
      setProductBusy(false);
    }
  }

  // ================= ADMIN: DELETE PRODUCT =================

  async function deleteAdminProduct(productId) {
    if (
      !window.confirm(
        `Delete product #${productId}? This cannot be undone.`
      )
    ) {
      return;
    }

    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    setProductBusy(true);
    setProductError("");

    try {
      const response = await fetch(
        `http://localhost:5000/api/admin/products/${productId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Could not delete product."
        );
      }

      await loadAdminProducts();
      await refreshProducts();

      setCart((previous) => {
        const updated = { ...previous };
        delete updated[productId];
        return updated;
      });
    } catch (err) {
      setProductError(
        err.message || "Product deletion failed."
      );
    } finally {
      setProductBusy(false);
    }
  }

  // ================= ADMIN: UPDATE ORDER STATUS =================

  async function updateAdminOrderStatus(orderId, status) {
    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    setUpdatingOrderId(orderId);
    setAdminError("");

    try {
      const response = await fetch(
        `http://localhost:5000/api/admin/orders/${orderId}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Order status update failed."
        );
      }

      setAdminOrders((previous) =>
        previous.map((order) =>
          Number(order.id) === Number(orderId)
            ? { ...order, status }
            : order
        )
      );
    } catch (err) {
      setAdminError(
        err.message || "Unable to update order status."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  }
  async function assignRider(orderId, riderId) {
    const token = localStorage.getItem("quickmart_token");
    if (!token) {
      setAuthOpen(true);
      return;
    }

    try {
      const response = await fetch(
        `http://localhost:5000/api/admin/orders/${orderId}/assign-rider`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            rider_id: Number(riderId),
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to assign rider");
      }

      await loadAdminOrders();
    } catch (error) {
      setAdminError(error.message || "Failed to assign rider");
    }
  }

  // ================= ORDER DETAILS =================

  async function loadOrderDetails(orderId) {
    const token = localStorage.getItem("quickmart_token");

    if (!token) {
      setAuthOpen(true);
      return;
    }

    if (orderDetails[orderId]) {
      setOrderDetails((previous) => {
        const updated = { ...previous };
        delete updated[orderId];
        return updated;
      });
      return;
    }

    setDetailsLoadingId(orderId);
    setDetailsError("");

    try {
      const response = await fetch(
        `http://localhost:5000/api/orders/${orderId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Could not load order details."
        );
      }

      setOrderDetails((previous) => ({
        ...previous,
        [orderId]: result,
      }));
    } catch (err) {
      setDetailsError(
        err.message || "Unable to load order details."
      );
    } finally {
      setDetailsLoadingId(null);
    }
  }
  // ================= PLACE ORDER =================

  async function placeOrder(event) {
    event.preventDefault();
    setOrderError("");
    setOrderMessage("");

    const token = localStorage.getItem("quickmart_token");

    if (!token || !currentUser) {
      setCheckoutOpen(false);
      setCartOpen(false);
      setAuthOpen(true);
      setOrderError("Please login before placing your order.");
      return;
    }

    if (!cartItems.length) {
      setOrderError("Your cart is empty.");
      return;
    }

    try {
      setPlacingOrder(true);

      const response = await fetch("http://localhost:5000/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...checkout,
          items: cartItems.map((item) => ({
            product_id: Number(item.id),
            quantity: Number(item.quantity),
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Could not place your order."
        );
      }

      setOrderMessage(
        `Order #${result.order.id} placed successfully!`
      );

      setCart({});
      await refreshProducts();

      setCheckoutOpen(false);
      setCheckout({
        customer_name: currentUser.name || "",
        phone: "",
        delivery_address: "",
        city: "",
        pincode: "",
      });
    } catch (err) {
      setOrderError(
        err.message || "Order failed. Please try again."
      );
    } finally {
      setPlacingOrder(false);
    }
  }

  // ================= ADMIN ANALYTICS =================

  const adminAnalytics = useMemo(() => {
    const allOrders = Array.isArray(adminOrders) ? adminOrders : [];
    const now = new Date();

    const cutoff =
      analyticsRange === "today"
        ? new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate()
          )
        : analyticsRange === "7d"
          ? new Date(now.getTime() - 7 * 86400000)
          : analyticsRange === "30d"
            ? new Date(now.getTime() - 30 * 86400000)
            : null;

    const safeOrders = cutoff
      ? allOrders.filter((order) => {
          const date = new Date(
            order.created_at ||
            order.order_date ||
            order.createdAt
          );

          return (
            !Number.isNaN(date.getTime()) &&
            date >= cutoff &&
            date <= now
          );
        })
      : allOrders;

    const nonCancelled = safeOrders.filter(
      (order) =>
        String(order.status || "").toLowerCase() !== "cancelled"
    );

    const delivered = safeOrders.filter(
      (order) =>
        String(order.status || "").toLowerCase() === "delivered"
    );

    const sum = (rows) =>
      rows.reduce(
        (total, order) =>
          total + (Number(order.total_amount) || 0),
        0
      );

    const statusCounts = [
      "Placed",
      "Processing",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ].map((status) => ({
      status,
      count: safeOrders.filter(
        (order) =>
          String(order.status || "Placed").toLowerCase() ===
          status.toLowerCase()
      ).length,
    }));

    const productMap = {};

    safeOrders.forEach((order) => {
      const items = Array.isArray(order.items)
        ? order.items
        : Array.isArray(order.order_items)
          ? order.order_items
          : [];

      items.forEach((item) => {
        const name =
          item.product_name || item.name || "Unnamed product";

        productMap[name] =
          (productMap[name] || 0) +
          (Number(item.quantity) || 0);
      });
    });

    const topProducts = Object.entries(productMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      totalOrders: safeOrders.length,
      deliveredCount: delivered.length,

      pendingCount: safeOrders.filter(
        (order) =>
          !["delivered", "cancelled"].includes(
            String(order.status || "").toLowerCase()
          )
      ).length,

      cancelledCount: safeOrders.filter(
        (order) =>
          String(order.status || "").toLowerCase() === "cancelled"
      ).length,

      grossSales: sum(safeOrders),
      activeSales: sum(nonCancelled),
      deliveredSales: sum(delivered),

      averageOrder: safeOrders.length
        ? sum(safeOrders) / safeOrders.length
        : 0,

      statusCounts,
      topProducts,
    };
  }, [adminOrders, analyticsRange]);

  // ================= ANALYTICS REVENUE TREND =================

  const analyticsTrend = useMemo(() => {
    const now = new Date();

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - (6 - index)
      );

      const key =
        `${date.getFullYear()}-` +
        `${String(date.getMonth() + 1).padStart(2, "0")}-` +
        `${String(date.getDate()).padStart(2, "0")}`;

      return {
        key,
        date,
        label: date.toLocaleDateString(undefined, {
          weekday: "short",
          day: "numeric",
        }),
        revenue: 0,
        count: 0,
      };
    });

    const buckets = new Map(
      days.map((day) => [day.key, day])
    );

    (Array.isArray(adminOrders) ? adminOrders : []).forEach(
      (order) => {
        if (
          String(order.status || "").toLowerCase() === "cancelled"
        ) {
          return;
        }

        const rawDate =
          order.created_at ||
          order.order_date ||
          order.createdAt;

        const date = rawDate ? new Date(rawDate) : null;

        if (!date || Number.isNaN(date.getTime())) return;

        const key =
          `${date.getFullYear()}-` +
          `${String(date.getMonth() + 1).padStart(2, "0")}-` +
          `${String(date.getDate()).padStart(2, "0")}`;

        const bucket = buckets.get(key);

        if (!bucket) return;

        bucket.revenue += Number(order.total_amount) || 0;
        bucket.count += 1;
      }
    );

    return days;
  }, [adminOrders]);

  // ================= MAIN UI =================

  if (currentUser?.role === "rider") {
  return <RiderDashboard onLogout={handleLogout} />;
  }

  return (
    <div className="qm-app">
      <style>{`
        * { box-sizing: border-box; }

        body {
          margin: 0;
          background: #f7faf5;
          font-family: Inter, Arial, sans-serif;
          color: #18231b;
        }

        button, input { font: inherit; }
        button { cursor: pointer; }

        .qm-app { min-height: 100vh; }

        .qm-header {
          background: white;
          position: sticky;
          top: 0;
          z-index: 10;
          border-bottom: 1px solid #e8eee5;
        }

        .qm-header-inner {
          max-width: 1240px;
          margin: auto;
          padding: 20px 24px;
          display: flex;
          align-items: center;
          gap: 28px;
          flex-wrap: wrap;
        }

        .qm-logo {
          font-weight: 900;
          font-size: 29px;
          letter-spacing: -1.5px;
          color: #16813d;
          white-space: nowrap;
        }

        .qm-logo span { color: #202820; }

        .qm-delivery { min-width: 175px; }

        .qm-delivery strong {
          display: block;
          font-size: 14px;
        }

        .qm-delivery small {
          color: #7a857b;
          display: block;
          margin-top: 6px;
        }

        .qm-search {
          flex: 1;
          min-width: 220px;
          border: 1px solid #e8eee5;
          background: #f6f8f4;
          border-radius: 14px;
          padding: 15px 18px;
          outline: none;
        }

        .qm-search:focus { border-color: #188341; }

        .qm-cart-btn {
          background: #16813d;
          color: white;
          border: 0;
          border-radius: 13px;
          padding: 16px 23px;
          font-weight: 700;
        }

        .qm-main {
          max-width: 1240px;
          margin: auto;
          padding: 30px 24px;
        }

        .qm-hero {
          min-height: 300px;
          border-radius: 28px;
          padding: 48px;
          background: #e7f5df;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          overflow: hidden;
        }

        .qm-eyebrow {
          color: #16813d;
          font-weight: 800;
          font-size: 12px;
          letter-spacing: 2px;
        }

        .qm-hero h1 {
          font-size: clamp(34px, 5vw, 56px);
          line-height: 1.08;
          margin: 18px 0;
          color: #187e3c;
          letter-spacing: -2px;
        }

        .qm-hero p {
          color: #647365;
          line-height: 1.7;
        }

        .qm-shop {
          border: 0;
          border-radius: 12px;
          padding: 15px 24px;
          background: #16813d;
          color: white;
          font-weight: 700;
          margin-top: 10px;
        }

        .qm-hero-art {
          font-size: clamp(90px, 16vw, 180px);
          background: #d2edbd;
          border-radius: 50%;
          width: 260px;
          height: 260px;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }

        .qm-benefits {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 18px;
          padding: 32px 8px;
          border-bottom: 1px solid #e7ede4;
        }

        .qm-benefit {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .qm-benefit b { font-size: 14px; }

        .qm-benefit small {
          display: block;
          color: #899189;
          margin-top: 5px;
        }

        .qm-section { margin-top: 36px; }

        .qm-section h2 {
          font-size: 25px;
          margin: 10px 0 22px;
          letter-spacing: -0.7px;
        }

        .qm-categories {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          gap: 14px;
        }

        .qm-category {
          border: 1px solid #e7ede4;
          background: white;
          border-radius: 17px;
          min-height: 120px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          gap: 12px;
          color: #606c60;
        }

        .qm-category.active {
          border-color: #16813d;
          background: #f0f8ec;
          color: #16813d;
        }

        .qm-category span { font-size: 32px; }
        .qm-category small { font-size: 12px; }

        .qm-products {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 20px;
        }

        .qm-product {
          background: white;
          border: 1px solid #e8eee5;
          border-radius: 22px;
          padding: 18px;
          transition: transform .2s, box-shadow .2s;
        }

        .qm-product:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 30px #2030200c;
        }

        .qm-product-image {
          height: 170px;
          background: #f1f7ed;
          border-radius: 15px;
          display: grid;
          place-items: center;
          font-size: 85px;
          margin-bottom: 16px;
        }

        .qm-product h3 {
          font-size: 16px;
          margin: 8px 0;
          min-height: 38px;
        }

        .qm-product p {
          color: #899189;
          font-size: 13px;
          min-height: 34px;
        }

        .qm-product-bottom {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-top: 18px;
        }

        .qm-price {
          font-size: 19px;
          font-weight: 800;
        }

        .qm-old {
          display: block;
          font-size: 12px;
          color: #a5aaa4;
          text-decoration: line-through;
          margin-top: 4px;
        }

        .qm-add {
          border: 1px solid #16813d;
          background: #f5fbf1;
          color: #16813d;
          border-radius: 10px;
          padding: 12px 17px;
          font-weight: 800;
        }

        .qm-quantity {
          display: flex;
          align-items: center;
          gap: 12px;
          border: 1px solid #16813d;
          border-radius: 10px;
          padding: 7px;
          color: #16813d;
          font-weight: 800;
        }

        .qm-quantity button {
          border: 0;
          background: #eaf6e5;
          border-radius: 7px;
          padding: 5px 10px;
          color: #16813d;
          font-weight: 900;
        }

        .qm-status {
          text-align: center;
          padding: 50px 15px;
          color: #687468;
        }

        .qm-error {
          background: #fff1f0;
          color: #a52820;
          padding: 16px;
          border-radius: 12px;
        }

        .qm-footer {
          text-align: center;
          padding: 35px;
          border-top: 1px solid #e7ede4;
          color: #8a9489;
          background: white;
        }

        .qm-overlay {
          position: fixed;
          inset: 0;
          background: #0006;
          z-index: 30;
          display: flex;
          justify-content: flex-end;
        }

        .qm-drawer {
          background: white;
          width: min(440px, 100%);
          height: 100%;
          padding: 25px;
          overflow: auto;
          box-shadow: -10px 0 40px #0002;
        }

        .qm-drawer-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .qm-admin-drawer,
        .qm-admin-drawer * {
          color-scheme: light;
        }

        .qm-admin-drawer h2,
        .qm-admin-drawer h3,
        .qm-admin-drawer label {
          color: #18231b !important;
        }

        .qm-admin-drawer input,
        .qm-admin-drawer select,
        .qm-admin-drawer textarea,
        .qm-admin-drawer input[type="text"],
        .qm-admin-drawer input[type="number"] {
          background: #fff !important;
          background-color: #fff !important;
          color: #18231b !important;
          -webkit-text-fill-color: #18231b !important;
          opacity: 1 !important;
          border: 1px solid #cbd5c0 !important;
          box-shadow: none !important;
        }

        .qm-admin-drawer input::placeholder {
          color: #778176 !important;
          -webkit-text-fill-color: #778176 !important;
          opacity: 1 !important;
        }

        .qm-admin-drawer select option {
          background: #fff !important;
          color: #18231b !important;
          -webkit-text-fill-color: #18231b !important;
        }

        .qm-admin-drawer .qm-close {
          color: #18231b !important;
          background: #edf4e9 !important;
          opacity: 1 !important;
        }

        .qm-admin-drawer .qm-shop {
          color: #fff !important;
          -webkit-text-fill-color: #fff !important;
        }

        .qm-admin-drawer .qm-add {
          color: #16813d !important;
          -webkit-text-fill-color: #16813d !important;
        }

        .qm-close {
          border: 0;
          background: #f0f4ed;
          border-radius: 50%;
          padding: 10px 14px;
        }

        .qm-cart-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 15px;
          padding: 18px 0;
          border-bottom: 1px solid #edf0ea;
        }

        .qm-cart-item small {
          display: block;
          color: #818b80;
          margin-top: 5px;
        }

        .qm-cart-total {
          font-size: 22px;
          font-weight: 900;
          display: flex;
          justify-content: space-between;
          margin-top: 25px;
        }

        @media(max-width: 900px) {
          .qm-products {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .qm-categories {
            grid-template-columns: repeat(4, 1fr);
          }

          .qm-benefits {
            grid-template-columns: repeat(2, 1fr);
          }

          .qm-hero-art {
            width: 170px;
            height: 170px;
            font-size: 100px;
          }
        }

        @media(max-width: 560px) {
          .qm-header-inner {
            gap: 13px;
            padding: 15px;
          }

          .qm-delivery { display: none; }

          .qm-search {
            order: 3;
            flex-basis: 100%;
          }

          .qm-main { padding: 18px 14px; }
          .qm-hero { padding: 25px; }
          .qm-hero-art { display: none; }
          .qm-products { gap: 12px; }
          .qm-product { padding: 12px; }

          .qm-product-image {
            height: 120px;
            font-size: 60px;
          }

          .qm-categories {
            grid-template-columns: repeat(3, 1fr);
          }
        }
      `}</style>

      {/* ================= HEADER ================= */}

      <header className="qm-header">
        <div className="qm-header-inner">
          <div className="qm-logo">
            quick<span>mart</span> ⚡
          </div>

          <div className="qm-delivery">
            <strong>Delivery in 10 minutes</strong>
            <small>📍 Panipat, Haryana</small>
          </div>

          <input
            className="qm-search"
            placeholder="🔍  Search for products..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {currentUser ? (
            <button
              className="qm-cart-btn"
              style={{ background: "#edf7e9", color: "#16813d" }}
              onClick={handleLogout}
              title="Click to logout"
            >
              👤 {currentUser.name} · Logout
            </button>
          ) : (
            <button
              className="qm-cart-btn"
              style={{ background: "#202820" }}
              onClick={() => setAuthOpen(true)}
            >
              Login / Sign Up
            </button>
          )}

          <button
            className="qm-cart-btn"
            style={{ background: "#202820" }}
            onClick={openMyOrders}
          >
            📦 My Orders
          </button>

          <button
            className="qm-cart-btn"
            style={{ background: "#7c3aed" }}
            onClick={loadAdminOrders}
            disabled={adminLoading}
          >
            {adminLoading ? "Loading Admin…" : "🛠 Admin Dashboard"}
          </button>

          <button
            className="qm-cart-btn"
            onClick={() => setCartOpen(true)}
          >
            🛒 My Cart {cartCount > 0 ? `(${cartCount})` : ""}
          </button>
        </div>
      </header>

      {/* ================= MAIN CONTENT ================= */}

      <main className="qm-main">
        <section className="qm-hero">
          <div>
            <div className="qm-eyebrow">
              YOUR DAILY NEEDS, DELIVERED
            </div>

            <h1>
              Good things.
              <br />
              At your doorstep.
            </h1>

            <p>
              Groceries, snacks and essentials delivered
              <br />
              to you in minutes.
            </p>

            <button
              className="qm-shop"
              onClick={() =>
                document
                  .getElementById("products")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Shop now →
            </button>
          </div>

          <div className="qm-hero-art">🛍️</div>
        </section>

        <section className="qm-benefits">
          {[
            ["⚡", "Super fast delivery", "At your doorstep"],
            ["🥬", "Fresh & quality", "Every single day"],
            ["💸", "Best prices", "Save on essentials"],
            ["🔒", "Secure checkout", "Safe & easy payments"],
          ].map(([emoji, title, subtitle]) => (
            <div className="qm-benefit" key={title}>
              <span style={{ fontSize: 25 }}>{emoji}</span>
              <div>
                <b>{title}</b>
                <small>{subtitle}</small>
              </div>
            </div>
          ))}
        </section>

        <section className="qm-section">
          <div className="qm-eyebrow">EXPLORE OUR STORE</div>
          <h2>Shop by category</h2>

          <div className="qm-categories">
            {categories.map((item) => (
              <button
                key={item.name}
                className={`qm-category ${
                  category === item.name ? "active" : ""
                }`}
                onClick={() => setCategory(item.name)}
              >
                <span>{item.emoji}</span>
                <small>{item.name}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="qm-section" id="products">
          <div className="qm-eyebrow">HANDPICKED FOR YOU</div>
          <h2>{search ? "Search results" : "Popular products"}</h2>

          {loading && (
            <div className="qm-status">
              Loading fresh products from QuickMart…
            </div>
          )}

          {error && (
            <div className="qm-error">
              {error} Make sure your backend is running at localhost:5000.
            </div>
          )}

          {!loading && !error && filteredProducts.length === 0 && (
            <div className="qm-status">
              No products found. Try another search or category.
            </div>
          )}

          {!loading && !error && (
            <div className="qm-products">
              {filteredProducts.map((product) => {
                const quantity = cart[product.id] || 0;
                const stock = Number(product.stock_quantity ?? 0);
                const outOfStock = stock <= 0;
                const maxStockReached = quantity >= stock;

                return (
                  <article
                    className="qm-product"
                    key={product.id}
                  >
                    <div className="qm-product-image">
                      {getEmoji(product.name)}
                    </div>

                    <small
                      style={{
                        color: "#16813d",
                        fontWeight: 700,
                      }}
                    >
                      ⏱ 10 MINS
                    </small>

                    <h3>{product.name}</h3>

                    <p>
                      {product.description || product.category}
                    </p>

                    {outOfStock ? (
                      <small
                        style={{
                          color: "#c62828",
                          fontWeight: 800,
                        }}
                      >
                        OUT OF STOCK
                      </small>
                    ) : (
                      <small
                        style={{
                          color:
                            stock <=
                            Number(product.low_stock_threshold ?? 5)
                              ? "#b7791f"
                              : "#718071",
                        }}
                      >
                        {stock <=
                        Number(product.low_stock_threshold ?? 5)
                          ? `Only ${stock} left in stock`
                          : `${stock} available`}
                      </small>
                    )}

                    <div className="qm-product-bottom">
                      <div>
                        <span className="qm-price">
                          ₹{Number(product.price).toFixed(0)}
                        </span>

                        {Number(product.original_price) >
                          Number(product.price) && (
                          <span className="qm-old">
                            ₹{Number(product.original_price).toFixed(0)}
                          </span>
                        )}
                      </div>

                      {outOfStock ? (
                        <button
                          className="qm-add"
                          disabled
                          style={{
                            background: "#eeeeee",
                            color: "#999999",
                            borderColor: "#dddddd",
                            cursor: "not-allowed",
                          }}
                        >
                          OUT OF STOCK
                        </button>
                      ) : quantity === 0 ? (
                        <button
                          className="qm-add"
                          onClick={() => addToCart(product)}
                        >
                          ADD +
                        </button>
                      ) : (
                        <div className="qm-quantity">
                          <button
                            onClick={() =>
                              changeQuantity(product.id, -1)
                            }
                          >
                            −
                          </button>

                          {quantity}

                          <button
                            onClick={() =>
                              changeQuantity(product.id, 1)
                            }
                            disabled={maxStockReached}
                            style={{
                              opacity: maxStockReached ? 0.4 : 1,
                              cursor: maxStockReached
                                ? "not-allowed"
                                : "pointer",
                            }}
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="qm-footer">
        <strong>quickmart ⚡</strong>
        <p>Fresh groceries. Fast delivery. Everyday convenience.</p>
      </footer>
      {/* ================= ORDER SUCCESS MESSAGE ================= */}

      {orderMessage && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 50,
            background: "#16813d",
            color: "white",
            padding: "16px 24px",
            borderRadius: 14,
            boxShadow: "0 8px 30px #0002",
          }}
        >
          ✅ {orderMessage}

          <button
            onClick={() => setOrderMessage("")}
            style={{
              marginLeft: 14,
              border: 0,
              background: "transparent",
              color: "white",
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ================= CART DRAWER ================= */}

      {cartOpen && (
        <div
          className="qm-overlay"
          onClick={() => setCartOpen(false)}
        >
          <aside
            className="qm-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="qm-drawer-head">
              <h2>Your Cart ({cartCount})</h2>

              <button
                className="qm-close"
                onClick={() => setCartOpen(false)}
              >
                ✕
              </button>
            </div>

            {cartItems.length === 0 ? (
              <div className="qm-status">
                Your cart is empty. Add something delicious! 🛍️
              </div>
            ) : (
              <>
                {cartItems.map((item) => (
                  <div className="qm-cart-item" key={item.id}>
                    <div>
                      <b>
                        {getEmoji(item.name)} {item.name}
                      </b>

                      <small>
                        ₹{Number(item.price).toFixed(0)} × {item.quantity}
                      </small>

                      <small>
                        Available stock: {Number(item.stock_quantity)}
                      </small>
                    </div>

                    <div className="qm-quantity">
                      <button
                        onClick={() =>
                          changeQuantity(item.id, -1)
                        }
                      >
                        −
                      </button>

                      {item.quantity}

                      <button
                        onClick={() =>
                          changeQuantity(item.id, 1)
                        }
                        disabled={
                          item.quantity >=
                          Number(item.stock_quantity ?? 0)
                        }
                        style={{
                          opacity:
                            item.quantity >=
                            Number(item.stock_quantity ?? 0)
                              ? 0.4
                              : 1,
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}

                <div className="qm-cart-total">
                  <span>Total</span>
                  <span>₹{cartTotal.toFixed(2)}</span>
                </div>

                <button
                  className="qm-shop"
                  style={{
                    width: "100%",
                    marginTop: 20,
                  }}
                  onClick={() => {
                    setOrderError("");
                    setOrderMessage("");

                    if (
                      !currentUser ||
                      !localStorage.getItem("quickmart_token")
                    ) {
                      setCartOpen(false);
                      setAuthOpen(true);
                    } else {
                      setCheckoutOpen(true);
                    }
                  }}
                >
                  Proceed to Checkout →
                </button>

                {/* CHECKOUT FORM */}

                {checkoutOpen && (
                  <form
                    onSubmit={placeOrder}
                    style={{ marginTop: 24 }}
                  >
                    <h3>Delivery details</h3>

                    {[
                      ["customer_name", "Full name", "text"],
                      ["phone", "Phone number", "tel"],
                      [
                        "delivery_address",
                        "Full delivery address",
                        "text",
                      ],
                      ["city", "City", "text"],
                      ["pincode", "PIN code", "text"],
                    ].map(([field, label, type]) => (
                      <label
                        key={field}
                        style={{
                          display: "block",
                          margin: "12px 0",
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      >
                        {label}

                        <input
                          required
                          type={type}
                          value={checkout[field]}
                          onChange={(e) =>
                            setCheckout((previous) => ({
                              ...previous,
                              [field]: e.target.value,
                            }))
                          }
                          minLength={
                            field === "phone" ? 10 : undefined
                          }
                          maxLength={
                            field === "phone"
                              ? 15
                              : field === "pincode"
                                ? 10
                                : 200
                          }
                          style={{
                            display: "block",
                            width: "100%",
                            padding: 12,
                            marginTop: 6,
                            border: "1px solid #dce5d8",
                            borderRadius: 10,
                          }}
                        />
                      </label>
                    ))}

                    <div className="qm-cart-total">
                      <span>Order total</span>
                      <span>₹{cartTotal.toFixed(2)}</span>
                    </div>

                    <p
                      style={{
                        color: "#8a9489",
                        fontSize: 12,
                      }}
                    >
                      Payment method: Cash on Delivery (demo)
                    </p>

                    <button
                      className="qm-shop"
                      type="submit"
                      disabled={placingOrder}
                      style={{ width: "100%" }}
                    >
                      {placingOrder
                        ? "Placing order…"
                        : "Place Order"}
                    </button>
                  </form>
                )}

                {orderError && (
                  <p
                    role="alert"
                    style={{ color: "#a52820" }}
                  >
                    {orderError}
                  </p>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      {/* ================= MY ORDERS DRAWER ================= */}

      {ordersOpen && (
        <div
          className="qm-overlay"
          onClick={() => setOrdersOpen(false)}
        >
          <aside
            className="qm-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="qm-drawer-head">
              <h2>📦 My Orders</h2>

              <button
                className="qm-close"
                onClick={() => setOrdersOpen(false)}
              >
                ✕
              </button>
            </div>

            <button
              className="qm-add"
              onClick={openMyOrders}
              disabled={ordersLoading}
              style={{ margin: "12px 0" }}
            >
              {ordersLoading
                ? "Refreshing…"
                : "↻ Refresh orders"}
            </button>

            {ordersLoading && (
              <div className="qm-status">
                Loading your orders…
              </div>
            )}

            {ordersError && (
              <div className="qm-error">{ordersError}</div>
            )}

            {!ordersLoading &&
              !ordersError &&
              orders.length === 0 && (
                <div className="qm-status">
                  No orders yet. Your placed orders will appear here.
                </div>
              )}

            {!ordersLoading &&
              !ordersError &&
              orders.map((order) => (
                <article
                  key={order.id}
                  style={{
                    border: "1px solid #e8eee5",
                    borderRadius: 16,
                    padding: 16,
                    margin: "12px 0",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <strong>Order #{order.id}</strong>

                    <span
                      style={{
                        color: "#16813d",
                        fontWeight: 800,
                      }}
                    >
                      {order.status || "Placed"}
                    </span>
                  </div>

                  <small
                    style={{
                      color: "#7a857b",
                      display: "block",
                      marginTop: 8,
                    }}
                  >
                    {order.created_at
                      ? new Date(order.created_at).toLocaleString()
                      : "Date unavailable"}
                  </small>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 12,
                      fontWeight: 800,
                    }}
                  >
                    <span>Total</span>
                    <span>
                      ₹{Number(order.total_amount || 0).toFixed(2)}
                    </span>
                  </div>

                  <button
                    className="qm-add"
                    style={{
                      width: "100%",
                      marginTop: 14,
                    }}
                    onClick={() => loadOrderDetails(order.id)}
                    disabled={detailsLoadingId === order.id}
                  >
                    {detailsLoadingId === order.id
                      ? "Loading details…"
                      : orderDetails[order.id]
                        ? "Hide order details −"
                        : "View order details +"}
                  </button>

                  {detailsError &&
                    detailsLoadingId === null && (
                      <p
                        className="qm-error"
                        style={{ marginTop: 10 }}
                      >
                        {detailsError}
                      </p>
                    )}

                  {orderDetails[order.id] && (
                    <div
                      style={{
                        marginTop: 14,
                        borderTop: "1px solid #edf0ea",
                        paddingTop: 12,
                      }}
                    >
                      <strong
                        style={{
                          display: "block",
                          marginBottom: 8,
                        }}
                      >
                        Items in this order
                      </strong>

                      {(orderDetails[order.id].items || []).map(
                        (item, index) => (
                          <div
                            key={
                              item.id || `${order.id}-${index}`
                            }
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 10,
                              padding: "7px 0",
                              fontSize: 13,
                            }}
                          >
                            <span>
                              {getEmoji(item.product_name)}{" "}
                              {item.product_name} × {item.quantity}

                              <small
                                style={{
                                  display: "block",
                                  color: "#7a857b",
                                }}
                              >
                                ₹{Number(item.unit_price).toFixed(2)} each
                              </small>
                            </span>

                            <strong>
                              ₹
                              {Number(
                                item.line_total ??
                                  Number(item.unit_price || 0) *
                                    Number(item.quantity || 0)
                              ).toFixed(2)}
                            </strong>
                          </div>
                        )
                      )}

                      <div
                        style={{
                          borderTop: "1px solid #edf0ea",
                          paddingTop: 10,
                          marginTop: 8,
                          fontWeight: 800,
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>Grand total</span>

                        <span>
                          ₹
                          {Number(
                            orderDetails[order.id].order
                              ?.total_amount ||
                              order.total_amount ||
                              0
                          ).toFixed(2)}
                        </span>
                      </div>

                      {orderDetails[order.id].order && (
                        <small
                          style={{
                            display: "block",
                            color: "#7a857b",
                            marginTop: 10,
                          }}
                        >
                          Delivery:{" "}
                          {[
                            orderDetails[order.id].order.delivery_address,
                            orderDetails[order.id].order.city,
                            orderDetails[order.id].order.pincode,
                          ]
                            .filter(Boolean)
                            .join(", ")}

                          <br />

                          Phone:{" "}
                          {orderDetails[order.id].order.phone}
                        </small>
                      )}
                    </div>
                  )}
                </article>
              ))}
          </aside>
        </div>
      )}

      {/* ================= ADMIN DASHBOARD ================= */}

      {adminOpen && (
        <div
          className="qm-overlay"
          onClick={() => setAdminOpen(false)}
        >
          <aside
            className="qm-drawer qm-admin-drawer"
            style={{ width: "min(900px, 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="qm-drawer-head">
              <h2>🛠 QuickMart Admin</h2>

              <button
                className="qm-close"
                onClick={() => setAdminOpen(false)}
              >
                ✕
              </button>
            </div>

            {/* ADMIN TABS */}

            <div
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                margin: "16px 0",
              }}
            >
              <button
                className={
                  adminTab === "orders" ? "qm-shop" : "qm-add"
                }
                onClick={() => {
                  setAdminTab("orders");
                  loadAdminOrders();
                }}
              >
                📦 Orders
              </button>

              <button
                className={
                  adminTab === "products" ? "qm-shop" : "qm-add"
                }
                onClick={loadAdminProducts}
              >
                🛍️ Products
              </button>

              <button
                className={
                  adminTab === "analytics" ? "qm-shop" : "qm-add"
                }
                onClick={() => {
                  setAdminTab("analytics");
                  loadAdminOrders();
                }}
              >
                📊 Analytics
              </button>
            </div>

            {/* ================= ANALYTICS TAB ================= */}

            {adminTab === "analytics" && (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <h3 style={{ marginBottom: 4 }}>
                      Sales Overview
                    </h3>

                    <p
                      style={{
                        color: "#7a857b",
                        marginTop: 0,
                      }}
                    >
                      Metrics calculated from orders currently
                      returned by the admin API.
                    </p>
                  </div>

                  <button
                    className="qm-add"
                    onClick={loadAdminOrders}
                    disabled={adminLoading}
                  >
                    {adminLoading
                      ? "Refreshing…"
                      : "↻ Refresh Analytics"}
                  </button>
                </div>

                {adminError && (
                  <div className="qm-error">{adminError}</div>
                )}

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    margin: "14px 0",
                  }}
                >
                  <strong>Reporting period:</strong>

                  {[
                    ["today", "Today"],
                    ["7d", "Last 7 days"],
                    ["30d", "Last 30 days"],
                    ["all", "All time"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      onClick={() => setAnalyticsRange(value)}
                      className={
                        analyticsRange === value
                          ? "qm-shop"
                          : "qm-add"
                      }
                    >
                      {label}
                    </button>
                  ))}

                  <span
                    style={{
                      fontSize: 12,
                      color: "#7a857b",
                    }}
                  >
                    {analyticsRange === "all"
                      ? "All fetched orders"
                      : analyticsRange === "today"
                        ? "Since midnight today"
                        : `Within ${
                            analyticsRange === "7d" ? "7" : "30"
                          } days`}
                  </span>
                </div>

                {/* ANALYTICS CARDS */}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit,minmax(180px,1fr))",
                    gap: 14,
                    margin: "18px 0",
                  }}
                >
                  {[
                    [
                      "Total Orders",
                      adminAnalytics.totalOrders,
                      "🧾",
                    ],
                    [
                      "Gross Order Value",
                      `₹${adminAnalytics.grossSales.toFixed(2)}`,
                      "💰",
                    ],
                    [
                      "Value Excluding Cancelled",
                      `₹${adminAnalytics.activeSales.toFixed(2)}`,
                      "📈",
                    ],
                    [
                      "Delivered Orders",
                      adminAnalytics.deliveredCount,
                      "✅",
                    ],
                    [
                      "Pending Orders",
                      adminAnalytics.pendingCount,
                      "🚚",
                    ],
                    [
                      "Cancelled Orders",
                      adminAnalytics.cancelledCount,
                      "❌",
                    ],
                    [
                      "Average Order Value",
                      `₹${adminAnalytics.averageOrder.toFixed(2)}`,
                      "🛒",
                    ],
                    [
                      "Delivered Value",
                      `₹${adminAnalytics.deliveredSales.toFixed(2)}`,
                      "🏁",
                    ],
                  ].map(([label, value, emoji]) => (
                    <div
                      key={label}
                      style={{
                        background: "#f3f8f1",
                        border: "1px solid #e0eadb",
                        borderRadius: 14,
                        padding: 18,
                      }}
                    >
                      <div style={{ fontSize: 24 }}>{emoji}</div>

                      <div
                        style={{
                          fontSize: 13,
                          color: "#647064",
                          margin: "8px 0",
                        }}
                      >
                        {label}
                      </div>

                      <strong
                        style={{
                          fontSize: 22,
                          color: "#176b38",
                        }}
                      >
                        {value}
                      </strong>
                    </div>
                  ))}
                </div>

                {/* REVENUE TREND */}

                <section
                  style={{
                    border: "1px solid #e0eadb",
                    borderRadius: 16,
                    padding: 18,
                    margin: "20px 0",
                    background: "#fff",
                  }}
                >
                  <h3 style={{ marginTop: 0 }}>
                    Revenue Trend — Last 7 Days
                  </h3>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(7,minmax(0,1fr))",
                      gap: 10,
                      alignItems: "end",
                      height: 190,
                    }}
                  >
                    {analyticsTrend.map((day) => {
                      const max = Math.max(
                        1,
                        ...analyticsTrend.map((item) => item.revenue)
                      );

                      return (
                        <div
                          key={day.key}
                          title={`${day.label}: ₹${day.revenue.toFixed(
                            2
                          )} (${day.count} orders)`}
                          style={{
                            height: "100%",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "end",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <small
                            style={{
                              fontSize: 11,
                              color: "#176b38",
                              textAlign: "center",
                            }}
                          >
                            {day.revenue
                              ? `₹${Math.round(day.revenue)}`
                              : "—"}
                          </small>

                          <div
                            style={{
                              height: `${
                                Math.max(
                                  day.revenue ? 8 : 2,
                                  (day.revenue / max) * 115
                                )
                              }px`,
                              width: "70%",
                              maxWidth: 48,
                              background: day.revenue
                                ? "#16813d"
                                : "#e4ece1",
                              borderRadius: "7px 7px 2px 2px",
                            }}
                          />

                          <small
                            style={{
                              fontSize: 11,
                              color: "#687468",
                            }}
                          >
                            {day.label}
                          </small>
                        </div>
                      );
                    })}
                  </div>

                  <p
                    style={{
                      fontSize: 12,
                      color: "#7a857b",
                      marginBottom: 0,
                    }}
                  >
                    Cancelled orders excluded. Revenue bars use
                    order dates from the admin API.
                  </p>
                </section>

                {/* ORDER STATUS BREAKDOWN */}

                <h3>Order Status Breakdown</h3>

                {adminAnalytics.statusCounts.map((row) => (
                  <div
                    key={row.status}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "150px 1fr 40px",
                      alignItems: "center",
                      gap: 10,
                      margin: "12px 0",
                    }}
                  >
                    <span>{row.status}</span>

                    <div
                      style={{
                        height: 10,
                        background: "#e8eee5",
                        borderRadius: 99,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: adminAnalytics.totalOrders
                            ? `${
                                (row.count /
                                  adminAnalytics.totalOrders) *
                                100
                              }%`
                            : "0%",
                          background: "#16813d",
                          borderRadius: 99,
                        }}
                      />
                    </div>

                    <strong>{row.count}</strong>
                  </div>
                ))}

                <h3>Top-selling Products</h3>

                {adminAnalytics.topProducts.length ? (
                  <ol>
                    {adminAnalytics.topProducts.map(
                      ([name, qty]) => (
                        <li
                          key={name}
                          style={{ margin: "8px 0" }}
                        >
                          {name} — {qty} units
                        </li>
                      )
                    )}
                  </ol>
                ) : (
                  <p style={{ color: "#7a857b" }}>
                    No product-level order quantities are available
                    yet for this period.
                  </p>
                )}

                <p
                  style={{
                    fontSize: 12,
                    color: "#879087",
                  }}
                >
                  Note: gross order value sums all orders,
                  including cancelled ones. Active value excludes
                  cancelled orders. Analytics are based on the
                  orders fetched from the server.
                </p>
              </>
            )}

            {/* ================= ORDERS TAB ================= */}

            {adminTab === "orders" && (
              <>
                <p style={{ color: "#7a857b" }}>
                  Manage customer orders and delivery status.
                </p>

                <button
                  className="qm-add"
                  onClick={loadAdminOrders}
                  disabled={adminLoading}
                  style={{ margin: "12px 0" }}
                >
                  {adminLoading
                    ? "Refreshing…"
                    : "↻ Refresh Orders"}
                </button>

                {adminError && (
                  <div className="qm-error">{adminError}</div>
                )}

                {adminLoading && (
                  <div className="qm-status">Loading orders…</div>
                )}

                {!adminLoading &&
                  !adminError &&
                  adminOrders.length === 0 && (
                    <div className="qm-status">
                      No orders found.
                    </div>
                  )}

                {adminOrders.map((order) => (
                  <article
                    key={order.id}
                    style={{
                      border: "1px solid #e8eee5",
                      borderRadius: 16,
                      padding: 18,
                      margin: "15px 0",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 10,
                      }}
                    >
                      <strong>Order #{order.id}</strong>

                      <strong style={{ color: "#16813d" }}>
                        ₹{Number(order.total_amount || 0).toFixed(2)}
                      </strong>
                    </div>

                    <p>👤 {order.customer_name || "Customer"}</p>
                    <p>📞 {order.phone || "Phone unavailable"}</p>

                    <p style={{ color: "#687468" }}>
                      📍{" "}
                      {[
                        order.delivery_address,
                        order.city,
                        order.pincode,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>

                    <p
                      style={{
                        color: "#8a9489",
                        fontSize: 13,
                      }}
                    >
                      {order.created_at
                        ? new Date(order.created_at).toLocaleString()
                        : ""}
                    </p>

                    <label style={{ fontWeight: 700 }}>
                      Order Status

                      <select
                        value={order.status || "Placed"}
                        disabled={updatingOrderId === order.id}
                        onChange={(e) =>
                          updateAdminOrderStatus(
                            order.id,
                            e.target.value
                          )
                        }
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 8,
                          borderRadius: 10,
                          border: "1px solid #cbd5c0",
                          background: "#ffffff",
                          color: "#18231b",
                          WebkitTextFillColor: "#18231b",
                          opacity: 1,
                        }}
                        className="qm-admin-select"
                      >
                        <option value="Placed">Placed</option>
                        <option value="Processing">Processing</option>
                        <option value="Out for Delivery">
                          Out for Delivery
                        </option>
                        <option value="Delivered">Delivered</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </label>

                    <label style={{ display: "block", marginTop: 16, fontWeight: 700 }}>
                      Assign Rider

                      <select
                        value={order.rider_id || ""}
                        onChange={(e) => {
                          const riderId = e.target.value;
                          if (riderId) assignRider(order.id, riderId);
                        }}
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 8,
                          borderRadius: 10,
                        }}
                      >
                        <option value="">Select a rider</option>

                        {adminRiders.map((rider) => (
                          <option key={rider.id} value={rider.id}>
                            {rider.name} — {rider.email}
                          </option>
                        ))}
                      </select>
                    </label>

                    {updatingOrderId === order.id && (
                      <small>Updating status…</small>
                    )}
                  </article>
                ))}
              </>
            )}

            {/* ================= PRODUCTS TAB ================= */}

            {adminTab === "products" && (
              <>
                <h3>
                  {editingProductId
                    ? `Edit Product #${editingProductId}`
                    : "Add a Product"}
                </h3>

                <form
                  onSubmit={saveAdminProduct}
                  style={{
                    border: "1px solid #e8eee5",
                    borderRadius: 16,
                    padding: 16,
                    marginBottom: 20,
                  }}
                >
                  <label
                    style={{
                      display: "block",
                      margin: "10px 0",
                      fontWeight: 700,
                    }}
                  >
                    Product name

                    <input
                      required
                      value={productForm.name}
                      onChange={(e) =>
                        setProductForm((previous) => ({
                          ...previous,
                          name: e.target.value,
                        }))
                      }
                      placeholder="e.g. Full Cream Milk"
                      style={{
                        display: "block",
                        width: "100%",
                        padding: 12,
                        marginTop: 6,
                        border: "1px solid #dce5d8",
                        borderRadius: 10,
                      }}
                    />
                  </label>

                  <label
                    style={{
                      display: "block",
                      margin: "10px 0",
                      fontWeight: 700,
                    }}
                  >
                    Category

                    <select
                      value={productForm.category}
                      onChange={(e) =>
                        setProductForm((previous) => ({
                          ...previous,
                          category: e.target.value,
                        }))
                      }
                      style={{
                        display: "block",
                        width: "100%",
                        padding: 12,
                        marginTop: 6,
                        border: "1px solid #cbd5c0",
                        borderRadius: 10,
                        background: "#fff",
                        color: "#18231b",
                        WebkitTextFillColor: "#18231b",
                        opacity: 1,
                      }}
                      className="qm-admin-select"
                    >
                      {categories
                        .filter((item) => item.name !== "All")
                        .map((item) => (
                          <option
                            key={item.name}
                            value={item.name}
                          >
                            {item.name}
                          </option>
                        ))}

                      <option value="Household">Household</option>
                      <option value="Personal Care">
                        Personal Care
                      </option>
                      <option value="Other">Other</option>
                    </select>
                  </label>

                  <label
                    style={{
                      display: "block",
                      margin: "10px 0",
                      fontWeight: 700,
                    }}
                  >
                    Description

                    <input
                      value={productForm.description}
                      onChange={(e) =>
                        setProductForm((previous) => ({
                          ...previous,
                          description: e.target.value,
                        }))
                      }
                      placeholder="Product description (optional)"
                      style={{
                        display: "block",
                        width: "100%",
                        padding: 12,
                        marginTop: 6,
                        border: "1px solid #dce5d8",
                        borderRadius: 10,
                      }}
                    />
                  </label>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(2,minmax(0,1fr))",
                      gap: 12,
                    }}
                  >
                    <label
                      style={{
                        display: "block",
                        margin: "10px 0",
                        fontWeight: 700,
                      }}
                    >
                      Selling price (₹)

                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={productForm.price}
                        onChange={(e) =>
                          setProductForm((previous) => ({
                            ...previous,
                            price: e.target.value,
                          }))
                        }
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 6,
                          border: "1px solid #dce5d8",
                          borderRadius: 10,
                        }}
                      />
                    </label>

                    <label
                      style={{
                        display: "block",
                        margin: "10px 0",
                        fontWeight: 700,
                      }}
                    >
                      Original price (₹)

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={productForm.original_price}
                        onChange={(e) =>
                          setProductForm((previous) => ({
                            ...previous,
                            original_price: e.target.value,
                          }))
                        }
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 6,
                          border: "1px solid #dce5d8",
                          borderRadius: 10,
                        }}
                      />
                    </label>
                  </div>

                  {/* STOCK INPUTS */}

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(2,minmax(0,1fr))",
                      gap: 12,
                    }}
                  >
                    <label
                      style={{
                        display: "block",
                        margin: "10px 0",
                        fontWeight: 700,
                      }}
                    >
                      Stock quantity

                      <input
                        required
                        type="number"
                        min="0"
                        step="1"
                        value={productForm.stock_quantity}
                        onChange={(e) =>
                          setProductForm((previous) => ({
                            ...previous,
                            stock_quantity: e.target.value,
                          }))
                        }
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 6,
                          border: "1px solid #dce5d8",
                          borderRadius: 10,
                        }}
                      />
                    </label>

                    <label
                      style={{
                        display: "block",
                        margin: "10px 0",
                        fontWeight: 700,
                      }}
                    >
                      Low-stock alert threshold

                      <input
                        required
                        type="number"
                        min="0"
                        step="1"
                        value={productForm.low_stock_threshold}
                        onChange={(e) =>
                          setProductForm((previous) => ({
                            ...previous,
                            low_stock_threshold: e.target.value,
                          }))
                        }
                        style={{
                          display: "block",
                          width: "100%",
                          padding: 12,
                          marginTop: 6,
                          border: "1px solid #dce5d8",
                          borderRadius: 10,
                        }}
                      />
                    </label>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      className="qm-shop"
                      type="submit"
                      disabled={productBusy}
                    >
                      {productBusy
                        ? "Saving…"
                        : editingProductId
                          ? "Save Changes"
                          : "Add Product"}
                    </button>

                    {editingProductId && (
                      <button
                        className="qm-add"
                        type="button"
                        onClick={resetProductForm}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </form>

                {productError && (
                  <div
                    className="qm-error"
                    style={{ marginBottom: 12 }}
                  >
                    {productError}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <h3>Products ({adminProducts.length})</h3>

                  <button
                    className="qm-add"
                    onClick={loadAdminProducts}
                    disabled={productBusy}
                  >
                    {productBusy ? "Loading…" : "↻ Refresh"}
                  </button>
                </div>

                {adminProducts.map((product) => {
                  const stock = Number(
                    product.stock_quantity ?? 0
                  );

                  const threshold = Number(
                    product.low_stock_threshold ?? 5
                  );

                  return (
                    <article
                      key={product.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        flexWrap: "wrap",
                        border: "1px solid #e8eee5",
                        borderRadius: 14,
                        padding: 14,
                        margin: "10px 0",
                      }}
                    >
                      <div>
                        <strong>
                          {getEmoji(product.name)} {product.name}
                        </strong>

                        <small
                          style={{
                            display: "block",
                            color: "#7a857b",
                            marginTop: 5,
                          }}
                        >
                          {product.category} · ₹
                          {Number(product.price).toFixed(2)} · Stock:{" "}
                          {stock} ·{" "}
                          {stock === 0
                            ? "OUT OF STOCK"
                            : stock <= threshold
                              ? "LOW STOCK"
                              : "In stock"}

                          {product.original_price
                            ? ` · MRP ₹${Number(
                                product.original_price
                              ).toFixed(2)}`
                            : ""}
                        </small>

                        <small style={{ color: "#899189" }}>
                          {product.description || "No description"}
                        </small>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                        }}
                      >
                        <button
                          className="qm-add"
                          type="button"
                          onClick={() => startEditProduct(product)}
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            deleteAdminProduct(product.id)
                          }
                          disabled={productBusy}
                          style={{
                            border: 0,
                            background: "#fff1f0",
                            color: "#a52820",
                            borderRadius: 10,
                            padding: "12px 15px",
                            fontWeight: 800,
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  );
                })}

                {!adminProducts.length && !productBusy && (
                  <div className="qm-status">
                    No products loaded yet. Use Refresh or add your
                    first product.
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      {/* ================= AUTH MODAL ================= */}

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onLogin={(user) => setCurrentUser(user)}
        />
      )}
    </div>
  );
}
