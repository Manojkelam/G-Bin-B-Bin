import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabaseClient";
import "./Worker.css";

export default function WorkerLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (event) => {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (loginError) throw loginError;

      if (!data.user) {
        throw new Error("Unable to verify your account.");
      }

      const { data: isWorker, error: roleError } =
        await supabase.rpc("is_worker");

      if (
        roleError ||
        !isWorker ||
        data.user.app_metadata?.account_type !== "worker"
      ) {
        await supabase.auth.signOut();

        throw new Error(
          roleError?.message ||
            "Access denied. An active worker account is required."
        );
      }

      navigate("/worker-dashboard", {
        replace: true,
      });
    } catch (err) {
      setError(
        err.message || "Unable to sign in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="worker-login-page">
      <div className="worker-login-layout">
        <section className="worker-login-brand">
          <button
            className="worker-back"
            type="button"
            onClick={() => navigate("/")}
          >
            ← Back to Home
          </button>

          <div className="worker-logo">
            GB
          </div>

          <span>MUNICIPAL OPERATIONS</span>

          <h1>G-Bin &amp; B-Bin</h1>

          <p>
            Building cleaner communities through
            responsible waste collection.
          </p>

          <div className="worker-login-features">
            <p>✓ Daily household assignments</p>
            <p>✓ Attendance management</p>
            <p>✓ Waste collection tracking</p>
            <p>✓ Segregation monitoring</p>
            <p>✓ Safety and training records</p>
          </div>
        </section>

        <section className="worker-login-form">
          <span className="worker-tag">
            WORKER PORTAL
          </span>

          <h2>Welcome, Worker</h2>

          <p>
            Sign in using your municipality-issued
            worker account.
          </p>

          {error && (
            <div
              className="worker-error"
              role="alert"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <label htmlFor="worker-email">
              Email Address
            </label>

            <input
              id="worker-email"
              type="email"
              value={email}
              autoComplete="email"
              placeholder="Enter your worker email"
              onChange={(event) =>
                setEmail(event.target.value)
              }
              disabled={loading}
              required
            />

            <label htmlFor="worker-password">
              Password
            </label>

            <div className="worker-password">
              <input
                id="worker-password"
                type={
                  showPassword ? "text" : "password"
                }
                value={password}
                autoComplete="current-password"
                placeholder="Enter your password"
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                disabled={loading}
                required
              />

              <button
                type="button"
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
                aria-pressed={showPassword}
                onClick={() =>
                  setShowPassword((previous) => !previous)
                }
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            <button
              type="submit"
              className="worker-primary"
              disabled={loading}
            >
              {loading
                ? "Signing in..."
                : "Worker Login →"}
            </button>
          </form>

          <div className="worker-login-note">
            Worker accounts are created by authorized
            municipal administrators.

            <br />
            <br />

            Contact your administrator for account
            assistance or password recovery.
          </div>
        </section>
      </div>
    </div>
  );
}