
import React, { useEffect, useState } from "react";

const API = "http://localhost:5000/api";

export default function RiderDashboard({ currentUser, onLogout }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const token = localStorage.getItem("quickmart_token");

  async function loadOrders() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/rider/orders`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load assigned orders");
      }

      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function updateOrder(orderId, action) {
    setBusyId(orderId);
    setError("");

    try {
      const response = await fetch(
        `${API}/rider/orders/${orderId}/${action}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Order update failed");
      }

      await loadOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  const activeOrders = orders.filter(
    (order) => order.status !== "Delivered" && order.status !== "Cancelled"
  );

  const completedOrders = orders.filter(
    (order) => order.status === "Delivered"
  );

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.logo}>QuickMart ⚡ Rider</h1>
          <p>Welcome, {currentUser?.name || "Rider"}</p>
        </div>

        <button style={styles.logout} onClick={onLogout}>
          Logout
        </button>
      </header>

      <main style={styles.container}>
        <div style={styles.stats}>
          <div style={styles.statCard}>
            <span>Active Deliveries</span>
            <strong>{activeOrders.length}</strong>
          </div>
          <div style={styles.statCard}>
            <span>Delivered Orders</span>
            <strong>{completedOrders.length}</strong>
          </div>
        </div>

        <div style={styles.sectionHeader}>
          <h2>My Assigned Orders</h2>
          <button style={styles.refresh} onClick={loadOrders}>
            Refresh
          </button>
        </div>

        {loading && <p>Loading your orders...</p>}
        {error && <p style={styles.error}>{error}</p>}

        {!loading && !error && orders.length === 0 && (
          <div style={styles.empty}>
            <span style={{ fontSize: 40 }}>📦</span>
            <h3>No assigned orders</h3>
            <p>New deliveries assigned to you will appear here.</p>
          </div>
        )}

        <div style={styles.grid}>
          {orders.map((order) => (
            <article style={styles.card} key={order.id}>
              <div style={styles.cardTop}>
                <h3>Order #{order.id}</h3>
                <span style={styles.status}>{order.status}</span>
              </div>

              <p><b>Customer:</b> {order.customer_name}</p>
              <p><b>Phone:</b> {order.phone}</p>
              <p>
                <b>Address:</b>{" "}
                {order.delivery_address}, {order.city} - {order.pincode}
              </p>
              <p>
                <b>Total:</b> ₹{Number(order.total_amount || 0).toFixed(2)}
              </p>

              {Array.isArray(order.items) && (
                <div style={styles.items}>
                  <b>Items</b>
                  {order.items.map((item, index) => (
                    <p key={item.id || index}>
                      {item.product_name || item.name} × {item.quantity}
                    </p>
                  ))}
                </div>
              )}

              <div style={styles.actions}>
                {!order.rider_accepted &&
                  order.status !== "Delivered" &&
                  order.status !== "Cancelled" && (
                    <button
                      style={styles.primary}
                      disabled={busyId === order.id}
                      onClick={() => updateOrder(order.id, "accept")}
                    >
                      {busyId === order.id ? "Please wait..." : "Accept Order"}
                    </button>
                  )}

                {order.rider_accepted &&
                  order.status === "Processing" && (
                    <button
                      style={styles.primary}
                      disabled={busyId === order.id}
                      onClick={() =>
                        updateOrder(order.id, "out-for-delivery")
                      }
                    >
                      Start Delivery
                    </button>
                  )}

                {order.status === "Out for Delivery" && (
                  <button
                    style={styles.complete}
                    disabled={busyId === order.id}
                    onClick={() => updateOrder(order.id, "delivered")}
                  >
                    Mark Delivered
                  </button>
                )}

                {order.status === "Delivered" && (
                  <strong style={{ color: "#16813d" }}>
                    ✓ Successfully Delivered
                  </strong>
                )}
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f5f8f2",
    color: "#18231b",
    fontFamily: "Inter, Arial, sans-serif",
  },
  header: {
    background: "#fff",
    padding: "22px 5%",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottom: "1px solid #e4eadf",
  },
  logo: { color: "#16813d", margin: 0 },
  container: { maxWidth: 1150, margin: "auto", padding: 25 },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
    gap: 18,
    marginBottom: 30,
  },
  statCard: {
    background: "#fff",
    borderRadius: 16,
    padding: 24,
    border: "1px solid #e4eadf",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
    gap: 20,
  },
  card: {
    background: "#fff",
    padding: 22,
    borderRadius: 18,
    border: "1px solid #e4eadf",
    lineHeight: 1.5,
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  status: {
    background: "#e8f5e5",
    color: "#16813d",
    padding: "6px 10px",
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 700,
  },
  items: {
    background: "#f7faf5",
    padding: 12,
    borderRadius: 10,
  },
  actions: { marginTop: 18 },
  primary: {
    background: "#16813d",
    color: "white",
    border: 0,
    borderRadius: 10,
    padding: "12px 18px",
    fontWeight: 700,
    width: "100%",
  },
  complete: {
    background: "#202820",
    color: "white",
    border: 0,
    borderRadius: 10,
    padding: "12px 18px",
    fontWeight: 700,
    width: "100%",
  },
  logout: {
    border: 0,
    background: "#202820",
    color: "white",
    padding: "12px 18px",
    borderRadius: 10,
    cursor: "pointer",
  },
  refresh: {
    border: "1px solid #16813d",
    color: "#16813d",
    background: "white",
    padding: "10px 16px",
    borderRadius: 10,
  },
  empty: {
    textAlign: "center",
    background: "white",
    padding: 40,
    borderRadius: 16,
  },
  error: { color: "#b42318" },
};
