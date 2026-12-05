
import { useState } from "react";

export default function AuthModal({ onClose, onLogin }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint =
        mode === "login" ? "login" : "register";

      const body =
        mode === "login"
          ? { email, password }
          : { name, email, password };

      const response = await fetch(
        `http://localhost:5000/api/auth/${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
      }

      if (mode === "register") {
        setMode("login");
        setPassword("");
        setError("Account created! Please log in.");
        return;
      }

      localStorage.setItem("quickmart_token", data.token);
      localStorage.setItem(
        "quickmart_user",
        JSON.stringify(data.user)
      );

      onLogin(data.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-overlay" onClick={onClose}>
      <div
        className="auth-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="auth-close" onClick={onClose}>
          ×
        </button>

        <div className="auth-logo">🛒 QuickMart</div>
        <h2>
          {mode === "login" ? "Welcome back!" : "Create account"}
        </h2>
        <p className="auth-subtitle">
          Fresh groceries delivered to your doorstep.
        </p>

        <div className="auth-tabs">
          <button
            className={mode === "login" ? "active" : ""}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            Login
          </button>
          <button
            className={mode === "register" ? "active" : ""}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <input
              type="text"
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          )}

          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password (minimum 8 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />

          {error && <div className="auth-message">{error}</div>}

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : mode === "login"
              ? "Login"
              : "Create Account"}
          </button>
        </form>

        <p className="auth-footer">
          By continuing, you agree to QuickMart's Terms & Privacy Policy.
        </p>
      </div>

      <style>{`
        .auth-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,.55);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 9999;
          padding: 16px;
        }

        .auth-modal {
          background: white;
          width: 100%;
          max-width: 420px;
          border-radius: 20px;
          padding: 32px;
          position: relative;
          box-shadow: 0 20px 70px rgba(0,0,0,.2);
          font-family: Arial, sans-serif;
        }

        .auth-close {
          position: absolute;
          right: 18px;
          top: 12px;
          border: none;
          background: transparent;
          font-size: 28px;
          cursor: pointer;
        }

        .auth-logo {
          font-weight: 800;
          font-size: 23px;
          color: #16803c;
          margin-bottom: 20px;
        }

        .auth-modal h2 {
          margin: 0 0 8px;
          color: #222;
        }

        .auth-subtitle {
          color: #777;
          font-size: 14px;
          margin-bottom: 24px;
        }

        .auth-tabs {
          display: flex;
          background: #f2f3f2;
          border-radius: 10px;
          padding: 4px;
          margin-bottom: 20px;
        }

        .auth-tabs button {
          flex: 1;
          padding: 11px;
          border: none;
          cursor: pointer;
          border-radius: 8px;
          background: transparent;
          font-weight: 600;
        }

        .auth-tabs button.active {
          background: white;
          color: #16803c;
          box-shadow: 0 2px 8px #0001;
        }

        .auth-modal form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .auth-modal input {
          padding: 14px;
          border: 1px solid #ddd;
          border-radius: 10px;
          font-size: 15px;
          outline-color: #16803c;
        }

        .auth-submit {
          background: #16803c;
          color: white;
          border: none;
          border-radius: 10px;
          padding: 15px;
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        }

        .auth-submit:disabled {
          opacity: .6;
          cursor: wait;
        }

        .auth-message {
          color: #b42318;
          font-size: 14px;
        }

        .auth-footer {
          font-size: 11px;
          color: #999;
          text-align: center;
          margin-top: 20px;
          line-height: 1.5;
        }
      `}</style>
    </div>
  );
}
