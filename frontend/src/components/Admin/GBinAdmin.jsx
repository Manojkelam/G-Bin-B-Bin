import Recycling from "../Recycling";
import MunicipalityAnalytics from "./MunicipalityAnalytics";
import { useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import WorkerManagement from "./WorkerManagement";
import "./Admin.css";

const emptyData = {
  profiles: [],
  households: [],
  orders: [],
  collections: [],
  demoPayments: [],
  realPayments: [],
  complaints: [],
};

const productNames = {
  g_bin: "G-Bin",
  b_bin: "B-Bin",
  combo: "G-Bin + B-Bin Combo",
};

const binStatuses = [
  "pending",
  "distributed",
  "damaged",
];

const collectionStatuses = [
  "pending",
  "scheduled",
  "collected",
  "processed",
  "cancelled",
];

const complaintStatuses = [
  "pending",
  "in_progress",
  "resolved",
  "closed",
];

const orderTransitions = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

function label(value) {
  return String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function money(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(paise || 0) / 100);
}

function shortId(id) {
  return String(id || "").slice(0, 8).toUpperCase();
}

function StatusSelect({
  value,
  options,
  onChange,
  disabled,
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {label(option)}
        </option>
      ))}
    </select>
  );
}

function Panel({
  title,
  description,
  count,
  children,
}) {
  return (
    <section className="gb-admin-panel">
      <div className="gb-admin-panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>

        <span>{count}</span>
      </div>

      {children}
    </section>
  );
}

function Table({ headers, children }) {
  return (
    <div className="gb-admin-table-wrap">
      <table className="gb-admin-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>

        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function ComplaintRow({
  complaint,
  household,
  onSave,
  disabled,
}) {
  const [status, setStatus] = useState(
    complaint.status
  );

  const [response, setResponse] = useState(
    complaint.admin_response || ""
  );

  return (
    <tr>
      <td>
        <strong>#{shortId(complaint.id)}</strong>
      </td>

      <td>{household?.household_code || "—"}</td>

      <td>{label(complaint.category)}</td>

      <td>
        <div className="gb-admin-complaint-text">
          <strong>{complaint.subject}</strong>

          <p>{complaint.description}</p>
        </div>
      </td>

      <td>
        <StatusSelect
          value={status}
          options={complaintStatuses}
          onChange={setStatus}
          disabled={disabled}
        />
      </td>

      <td>
        <textarea
          className="gb-admin-response"
          value={response}
          rows={3}
          maxLength={2000}
          placeholder="Enter administrator response"
          onChange={(event) =>
            setResponse(event.target.value)
          }
          disabled={disabled}
        />
      </td>

      <td>
        <button
          type="button"
          className="gb-admin-save-btn"
          disabled={disabled}
          onClick={() =>
            onSave(complaint.id, status, response)
          }
        >
          Save
        </button>
      </td>
    </tr>
  );
}

function Admin({ onBack }) {
  const [mode, setMode] = useState("login");
  const [tab, setTab] = useState("overview");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showPassword, setShowPassword] =
    useState(false);

  const [adminEmail, setAdminEmail] = useState("");

  const [errorMessage, setErrorMessage] =
    useState("");

  const [message, setMessage] = useState("");

  const [data, setData] = useState(emptyData);

  // ==========================================
  // ADMIN VERIFICATION
  // ==========================================

  async function verifyAdmin() {
    const {
      data: auth,
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !auth.user) {
      throw new Error(
        "Administrator session not found."
      );
    }

    const {
      data: isAdmin,
      error: roleError,
    } = await supabase.rpc("is_admin");

    if (roleError) throw roleError;

    if (isAdmin !== true) {
      throw new Error(
        "Administrator access denied."
      );
    }

    return auth.user;
  }

  // ==========================================
  // LOAD ADMIN DATA
  // ==========================================

  async function loadAdminData() {
    setLoading(true);
    setErrorMessage("");

    try {
      await verifyAdmin();

      const results = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, full_name, email, phone, area, created_at"
          )
          .order("created_at", {
            ascending: false,
          }),

        supabase
          .from("households")
          .select("*")
          .order("created_at", {
            ascending: false,
          }),

        supabase
          .from("orders")
          .select("*")
          .order("created_at", {
            ascending: false,
          }),

        supabase
          .from("collections")
          .select("*")
          .order("created_at", {
            ascending: false,
          }),

        supabase
          .from("demo_payments")
          .select("*")
          .order("created_at", {
            ascending: false,
          }),

        supabase
          .from("payments")
          .select(
            "id, order_id, amount_paise, status, verified_at"
          ),

        supabase
          .from("complaints")
          .select("*")
          .order("created_at", {
            ascending: false,
          }),
      ]);

      const failed = results.find(
        (result) => result.error
      );

      if (failed) throw failed.error;

      setData({
        profiles: results[0].data || [],
        households: results[1].data || [],
        orders: results[2].data || [],
        collections: results[3].data || [],
        demoPayments: results[4].data || [],
        realPayments: results[5].data || [],
        complaints: results[6].data || [],
      });

      return true;
    } catch (error) {
      setErrorMessage(
        error.message ||
          "Unable to load administrator records."
      );

      return false;
    } finally {
      setLoading(false);
    }
  }

  // ==========================================
  // ADMIN LOGIN
  // ==========================================

  async function handleAdminLogin(event) {
    event.preventDefault();

    if (loading) return;

    const form = new FormData(
      event.currentTarget
    );

    const email = String(
      form.get("admin_email") || ""
    ).trim();

    const password = String(
      form.get("admin_password") || ""
    );

    setLoading(true);
    setErrorMessage("");

    try {
      const { error } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (error) throw error;

      const user = await verifyAdmin();

      setAdminEmail(user.email || email);

      const success = await loadAdminData();

      if (!success) {
        await supabase.auth.signOut();
        setAdminEmail("");
        return;
      }

      setShowPassword(false);
      setTab("overview");
      setMode("dashboard");
    } catch (error) {
      await supabase.auth.signOut();

      setErrorMessage(
        error.message || "Admin login failed."
      );
    } finally {
      setLoading(false);
    }
  }

  // ==========================================
  // DATABASE UPDATES
  // ==========================================

  async function saveRecord(table, id, values) {
    if (saving || loading) return;

    setSaving(true);
    setErrorMessage("");
    setMessage("");

    try {
      await verifyAdmin();

      const { error } = await supabase
        .from(table)
        .update(values)
        .eq("id", id)
        .select("id")
        .single();

      if (error) throw error;

      const refreshed = await loadAdminData();

      setMessage(
        refreshed
          ? "Changes saved successfully."
          : "Changes saved. Refresh to view updated records."
      );
    } catch (error) {
      setErrorMessage(
        error.message || "Unable to save changes."
      );
    } finally {
      setSaving(false);
    }
  }

  // ==========================================
  // BIN DISTRIBUTION
  // ==========================================

  function updateBinStatus(id, column, status) {
    if (
      !["g_bin_status", "b_bin_status"].includes(
        column
      )
    ) {
      return;
    }

    if (!binStatuses.includes(status)) return;

    return saveRecord("households", id, {
      [column]: status,
      updated_at: new Date().toISOString(),
    });
  }

  // ==========================================
  // PAYMENT VERIFICATION
  // ==========================================

  function hasSuccessfulPayment(order) {
    const demoSuccess = data.demoPayments.some(
      (payment) =>
        payment.order_id === order.id &&
        payment.status === "success" &&
        Number(payment.amount_paise) ===
          Number(order.total_amount_paise)
    );

    const realSuccess = data.realPayments.some(
      (payment) =>
        payment.order_id === order.id &&
        payment.status === "captured" &&
        payment.verified_at &&
        Number(payment.amount_paise) ===
          Number(order.total_amount_paise)
    );

    return demoSuccess || realSuccess;
  }

  // ==========================================
  // ORDER MANAGEMENT
  // ==========================================

  function allowedOrderStatuses(order) {
    const next =
      orderTransitions[order.status] || [];

    return [
      order.status,

      ...next.filter((status) => {
        if (
          [
            "packed",
            "shipped",
            "delivered",
          ].includes(status)
        ) {
          return hasSuccessfulPayment(order);
        }

        return true;
      }),
    ];
  }

  function updateOrderStatus(order, status) {
    if (
      !allowedOrderStatuses(order).includes(status)
    ) {
      setErrorMessage(
        "This order status change is not allowed."
      );

      return;
    }

    if (status === order.status) return;

    return saveRecord("orders", order.id, {
      status,
      updated_at: new Date().toISOString(),
    });
  }

  // ==========================================
  // WASTE COLLECTION MANAGEMENT
  // ==========================================

  function updateCollectionStatus(record, status) {
    if (!collectionStatuses.includes(status)) {
      return;
    }

    const values = {
      status,
      updated_at: new Date().toISOString(),
    };

    if (
      ["collected", "processed"].includes(status) &&
      !record.collected_at
    ) {
      values.collected_at =
        new Date().toISOString();
    }

    return saveRecord(
      "collections",
      record.id,
      values
    );
  }

  // ==========================================
  // COMPLAINT MANAGEMENT
  // ==========================================

  function updateComplaint(id, status, response) {
    if (!complaintStatuses.includes(status)) {
      return;
    }

    if (
      ["resolved", "closed"].includes(status) &&
      !response.trim()
    ) {
      setErrorMessage(
        "Please provide a resolution response."
      );

      return;
    }

    if (response.trim().length > 2000) {
      setErrorMessage(
        "Response must not exceed 2000 characters."
      );

      return;
    }

    const existing = data.complaints.find(
      (item) => item.id === id
    );

    return saveRecord("complaints", id, {
      status,

      admin_response: response.trim() || null,

      resolved_at: [
        "resolved",
        "closed",
      ].includes(status)
        ? existing?.resolved_at ||
          new Date().toISOString()
        : null,

      updated_at: new Date().toISOString(),
    });
  }

  // ==========================================
  // ADMIN LOGOUT
  // ==========================================

  async function handleLogout() {
    if (loading || saving) return;

    setLoading(true);

    const { error } =
      await supabase.auth.signOut();

    setLoading(false);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setData(emptyData);
    setAdminEmail("");
    setMessage("");
    setErrorMessage("");
    setShowPassword(false);
    setTab("overview");
    setMode("login");

    onBack?.();
  }

  // ==========================================
  // ADMIN LOGIN UI
  // ==========================================

  if (mode === "login") {
    return (
      <div className="gb-admin-page">
        <div className="gb-admin-login">
          <section className="gb-admin-brand">
            <button
              className="gb-admin-back"
              type="button"
              onClick={onBack}
              disabled={loading}
            >
              ← Back to Home
            </button>

            <div className="gb-admin-logo">
              GB
            </div>

            <span className="gb-admin-tag">
              G-BIN &amp; B-BIN
            </span>

            <h1>Admin Control Center</h1>

            <p>
              Manage households, bin distribution,
              orders and municipal operations.
            </p>

            <div className="gb-admin-security">
              🛡️ Secure administrator access
            </div>
          </section>

          <section className="gb-admin-form-section">
            <span className="gb-admin-badge">
              ADMIN PORTAL
            </span>

            <h2>Welcome Back</h2>

            <p className="gb-admin-muted">
              Sign in using your authorised account.
            </p>

            <form onSubmit={handleAdminLogin}>
              <label htmlFor="admin-email">
                Admin Email
              </label>

              <input
                id="admin-email"
                type="email"
                name="admin_email"
                placeholder="Enter admin email"
                autoComplete="username"
                disabled={loading}
                required
              />

              <label htmlFor="admin-password">
                Admin Password
              </label>

              <div className="gb-admin-password">
                <input
                  id="admin-password"
                  type={
                    showPassword
                      ? "text"
                      : "password"
                  }
                  name="admin_password"
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  disabled={loading}
                  required
                />

                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    setShowPassword(
                      (previous) => !previous
                    )
                  }
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {errorMessage && (
                <div
                  className="gb-admin-error"
                  role="alert"
                >
                  {errorMessage}
                </div>
              )}

              <button
                type="submit"
                className="gb-admin-submit"
                disabled={loading}
              >
                {loading
                  ? "Verifying..."
                  : "Secure Admin Login →"}
              </button>
            </form>

            <p className="gb-admin-footnote">
              Only authorised administrator accounts
              can access this portal.
            </p>
          </section>
        </div>
      </div>
    );
  }

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  const profilesById = Object.fromEntries(
    data.profiles.map((item) => [
      item.id,
      item,
    ])
  );

  const householdsById = Object.fromEntries(
    data.households.map((item) => [
      item.id,
      item,
    ])
  );

  const pendingOrders = data.orders.filter(
    (item) => item.status === "pending"
  ).length;

  const distributedSets = data.households.filter(
    (item) =>
      item.g_bin_status === "distributed" &&
      item.b_bin_status === "distributed"
  ).length;

  const successfulDemoPayments =
    data.demoPayments.filter(
      (item) => item.status === "success"
    );

  const demoTotal = successfulDemoPayments.reduce(
    (sum, item) =>
      sum + Number(item.amount_paise || 0),
    0
  );

  const openComplaints = data.complaints.filter(
    (item) =>
      ["pending", "in_progress"].includes(
        item.status
      )
  ).length;

  const processedWaste = data.collections
    .filter(
      (item) => item.status === "processed"
    )
    .reduce(
      (sum, item) =>
        sum + Number(item.actual_weight_kg || 0),
      0
    );

  const distributionRate = data.households.length
    ? Math.round(
        (distributedSets /
          data.households.length) *
          100
      )
    : 0;

  const busy = loading || saving;

  const tabs = [
    ["recycling", "Recycling & Rewards"],
    ["analytics", "Analytics"],
    ["overview", "Overview"],
    ["households", "Households"],
    ["orders", "Orders"],
    ["payments", "Payments"],
    ["collections", "Waste Records"],
    ["complaints", "Complaints"],
    ["workers", "Workers"],
  ];

  // ==========================================
  // ADMIN DASHBOARD UI
  // ==========================================

  return (
    <div className="gb-admin-dashboard">
      {/* HEADER */}

      <header className="gb-admin-topbar">
        <div className="gb-admin-brand-mini">
          <div className="gb-admin-logo small">
            GB
          </div>

          <div>
            <strong>G-Bin &amp; B-Bin</strong>

            <span>ADMIN CONTROL CENTER</span>
          </div>
        </div>

        <div className="gb-admin-top-actions">
          <div className="gb-admin-user">
            <span>Administrator</span>

            <strong>{adminEmail}</strong>
          </div>

          <button
            type="button"
            className="gb-admin-refresh"
            onClick={loadAdminData}
            disabled={busy}
          >
            {loading ? "Loading..." : "↻ Refresh"}
          </button>

          <button
            type="button"
            className="gb-admin-logout"
            onClick={handleLogout}
            disabled={busy}
          >
            Logout
          </button>
        </div>
      </header>

      <main className="gb-admin-content">
        {/* DASHBOARD HEADING */}

        <section className="gb-admin-heading">
          <div>
            <span className="gb-admin-tag">
              MUNICIPAL ADMINISTRATION
            </span>

            <h1>Platform Overview</h1>

            <p>
              Monitor household services and waste
              management operations.
            </p>
          </div>

          <span className="gb-admin-verified">
            ✓ Admin role verified
          </span>
        </section>

        {/* NAVIGATION TABS */}

        <nav className="gb-admin-tabs">
          {tabs.map(([id, name]) => (
            <button
              type="button"
              key={id}
              className={
                tab === id ? "active" : ""
              }
              disabled={busy}
              onClick={() => {
                setTab(id);
                setMessage("");
                setErrorMessage("");
              }}
            >
              {name}

              {id === "complaints" &&
                openComplaints > 0 && (
                  <span>{openComplaints}</span>
                )}
            </button>
          ))}
        </nav>

        {/* ALERTS */}

        {errorMessage && (
          <div
            className="gb-admin-error"
            role="alert"
          >
            {errorMessage}
          </div>
        )}

        {message && (
          <div
            className="gb-admin-success"
            role="status"
          >
            {message}
          </div>
        )}

        {loading && (
          <div className="gb-admin-loading">
            Loading administrator data...
          </div>
        )}

        {/* =====================================
            OVERVIEW
        ===================================== */}

        {tab === "overview" && (
          <>
            <section className="gb-admin-stats">
              {[
                [
                  "REGISTERED PROFILES",
                  data.profiles.length,
                  "Total user profiles",
                ],

                [
                  "HOUSEHOLDS",
                  data.households.length,
                  "Registered households",
                ],

                [
                  "TOTAL ORDERS",
                  data.orders.length,
                  "Shop orders received",
                ],

                [
                  "PENDING ORDERS",
                  pendingOrders,
                  "Awaiting confirmation",
                ],

                [
                  "DISTRIBUTED BIN SETS",
                  distributedSets,
                  "Both bins distributed",
                ],

                [
                  "DEMO PAYMENTS",
                  successfulDemoPayments.length,
                  "Successful simulations",
                ],

                [
                  "OPEN COMPLAINTS",
                  openComplaints,
                  "Pending or in progress",
                ],

                [
                  "PROCESSED WASTE",
                  `${processedWaste.toFixed(2)} kg`,
                  "Recorded actual weight",
                ],
              ].map(
                ([name, value, description]) => (
                  <article key={name}>
                    <span>{name}</span>

                    <strong>{value}</strong>

                    <small>{description}</small>
                  </article>
                )
              )}
            </section>

            <Panel
              title="Bin Distribution Progress"
              description="Households with both bins distributed."
              count={`${distributionRate}%`}
            >
              <div className="gb-admin-progress">
                <div
                  style={{
                    width: `${distributionRate}%`,
                  }}
                />
              </div>

              <p className="gb-admin-note">
                {distributedSets} of{" "}
                {data.households.length} households
                have received both bins.
              </p>
            </Panel>

            <Panel
              title="Demo Payment Summary"
              description="Simulated transactions only."
              count="TEST MODE"
            >
              <div className="gb-admin-demo-total">
                <span>
                  Total simulated payment value
                </span>

                <strong>{money(demoTotal)}</strong>

                <small>
                  This amount is not actual revenue.
                </small>
              </div>
            </Panel>
          </>
        )}

        {/* =====================================
            HOUSEHOLD MANAGEMENT
        ===================================== */}

        {tab === "households" && (
          <Panel
            title="Household Management"
            description="Manage household bin distribution."
            count={`${data.households.length} households`}
          >
            {data.households.length === 0 ? (
              <p className="gb-admin-empty">
                No household records available.
              </p>
            ) : (
              <Table
                headers={[
                  "Household ID",
                  "Owner",
                  "Area",
                  "G-Bin",
                  "B-Bin",
                ]}
              >
                {data.households.map(
                  (household) => {
                    const owner =
                      profilesById[
                        household.owner_id
                      ];

                    return (
                      <tr key={household.id}>
                        <td>
                          <strong>
                            {
                              household.household_code
                            }
                          </strong>
                        </td>

                        <td>
                          <div className="gb-admin-owner">
                            <strong>
                              {owner?.full_name ||
                                "Unknown"}
                            </strong>

                            <span>
                              {owner?.email || "—"}
                            </span>
                          </div>
                        </td>

                        <td>
                          {owner?.area || "—"}
                        </td>

                        <td>
                          <StatusSelect
                            value={
                              household.g_bin_status
                            }
                            options={binStatuses}
                            disabled={busy}
                            onChange={(status) =>
                              updateBinStatus(
                                household.id,
                                "g_bin_status",
                                status
                              )
                            }
                          />
                        </td>

                        <td>
                          <StatusSelect
                            value={
                              household.b_bin_status
                            }
                            options={binStatuses}
                            disabled={busy}
                            onChange={(status) =>
                              updateBinStatus(
                                household.id,
                                "b_bin_status",
                                status
                              )
                            }
                          />
                        </td>
                      </tr>
                    );
                  }
                )}
              </Table>
            )}
          </Panel>
        )}

        {/* =====================================
            SHOP ORDER MANAGEMENT
        ===================================== */}

        {tab === "orders" && (
          <Panel
            title="Shop Order Management"
            description="Confirm orders and manage fulfilment after payment."
            count={`${data.orders.length} orders`}
          >
            {data.orders.length === 0 ? (
              <p className="gb-admin-empty">
                No orders available.
              </p>
            ) : (
              <Table
                headers={[
                  "Order ID",
                  "Household",
                  "Product",
                  "Qty",
                  "Amount",
                  "Demo Payment",
                  "Real Payment",
                  "Order Status",
                ]}
              >
                {data.orders.map((order) => {
                  const payments =
                    data.demoPayments.filter(
                      (item) =>
                        item.order_id === order.id
                    );

                  const success = payments.find(
                    (item) =>
                      item.status === "success"
                  );

                  const demoStatus = success
                    ? "success"
                    : payments[0]?.status ||
                      "pending";

                  return (
                    <tr key={order.id}>
                      <td>
                        #{shortId(order.id)}
                      </td>

                      <td>
                        {householdsById[
                          order.household_id
                        ]?.household_code || "—"}
                      </td>

                      <td>
                        {productNames[
                          order.product_type
                        ] || order.product_type}
                      </td>

                      <td>{order.quantity}</td>

                      <td>
                        <strong>
                          {money(
                            order.total_amount_paise
                          )}
                        </strong>
                      </td>

                      <td>
                        <span
                          className={`gb-admin-status ${demoStatus}`}
                        >
                          {label(demoStatus)}
                        </span>
                      </td>

                      <td>
                        {label(order.payment_status)}
                      </td>

                      <td>
                        <StatusSelect
                          value={order.status}
                          options={
                            allowedOrderStatuses(
                              order
                            )
                          }
                          disabled={busy}
                          onChange={(status) =>
                            updateOrderStatus(
                              order,
                              status
                            )
                          }
                        />

                        {order.status ===
                          "confirmed" &&
                          !hasSuccessfulPayment(
                            order
                          ) && (
                            <small className="gb-admin-waiting">
                              Awaiting payment
                            </small>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Panel>
        )}

        {/* =====================================
            PAYMENT MANAGEMENT
        ===================================== */}

        {tab === "payments" && (
          <>
            <Panel
              title="Demo Payment Transactions"
              description="Academic simulations. No real money collected."
              count={`${data.demoPayments.length} transactions`}
            >
              <div className="gb-admin-demo-total">
                <span>
                  Successful simulated payments
                </span>

                <strong>{money(demoTotal)}</strong>
              </div>

              {data.demoPayments.length === 0 ? (
                <p className="gb-admin-empty">
                  No demo payment transactions.
                </p>
              ) : (
                <Table
                  headers={[
                    "Transaction ID",
                    "Order ID",
                    "Amount",
                    "Status",
                    "Date",
                  ]}
                >
                  {data.demoPayments.map(
                    (payment) => (
                      <tr key={payment.id}>
                        <td>
                          #{shortId(payment.id)}
                        </td>

                        <td>
                          #{shortId(payment.order_id)}
                        </td>

                        <td>
                          {money(payment.amount_paise)}
                        </td>

                        <td>
                          <span
                            className={`gb-admin-status ${payment.status}`}
                          >
                            {label(payment.status)}
                          </span>
                        </td>

                        <td>
                          {new Date(
                            payment.created_at
                          ).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    )
                  )}
                </Table>
              )}
            </Panel>

            <Panel
              title="Real Payment Records"
              description="Actual payment records, separate from demo simulations."
              count={`${data.realPayments.length} records`}
            >
              {data.realPayments.length === 0 ? (
                <p className="gb-admin-empty">
                  No real payment records available.
                </p>
              ) : (
                <Table
                  headers={[
                    "Payment ID",
                    "Order ID",
                    "Amount",
                    "Status",
                    "Verified At",
                  ]}
                >
                  {data.realPayments.map(
                    (payment) => (
                      <tr key={payment.id}>
                        <td>
                          #{shortId(payment.id)}
                        </td>

                        <td>
                          #{shortId(payment.order_id)}
                        </td>

                        <td>
                          {money(payment.amount_paise)}
                        </td>

                        <td>
                          {label(payment.status)}
                        </td>

                        <td>
                          {payment.verified_at
                            ? new Date(
                                payment.verified_at
                              ).toLocaleString("en-IN")
                            : "Not verified"}
                        </td>
                      </tr>
                    )
                  )}
                </Table>
              )}
            </Panel>
          </>
        )}

        {/* =====================================
            WASTE PROCESSING RECORDS
        ===================================== */}

        {tab === "collections" && (
          <Panel
            title="Waste Processing Records"
            description="Manage existing waste-processing records."
            count={`${data.collections.length} records`}
          >
            {data.collections.length === 0 ? (
              <p className="gb-admin-empty">
                No operational records available.
              </p>
            ) : (
              <Table
                headers={[
                  "Household",
                  "Waste Type",
                  "Estimated kg",
                  "Actual kg",
                  "Status",
                ]}
              >
                {data.collections.map(
                  (record) => (
                    <tr key={record.id}>
                      <td>
                        {householdsById[
                          record.household_id
                        ]?.household_code || "—"}
                      </td>

                      <td>
                        {label(record.waste_type)}
                      </td>

                      <td>
                        {record.estimated_weight_kg ??
                          "—"}
                      </td>

                      <td>
                        {record.actual_weight_kg ??
                          "—"}
                      </td>

                      <td>
                        <StatusSelect
                          value={record.status}
                          options={
                            collectionStatuses
                          }
                          disabled={busy}
                          onChange={(status) =>
                            updateCollectionStatus(
                              record,
                              status
                            )
                          }
                        />
                      </td>
                    </tr>
                  )
                )}
              </Table>
            )}
          </Panel>
        )}

        {/* =====================================
            COMPLAINTS AND FEEDBACK
        ===================================== */}

        {tab === "complaints" && (
          <Panel
            title="Complaints & Feedback"
            description="Review household issues and provide resolutions."
            count={`${openComplaints} open complaints`}
          >
            {data.complaints.length === 0 ? (
              <p className="gb-admin-empty">
                No complaints have been submitted yet.
              </p>
            ) : (
              <Table
                headers={[
                  "Complaint ID",
                  "Household",
                  "Category",
                  "Complaint",
                  "Status",
                  "Admin Response",
                  "Action",
                ]}
              >
                {data.complaints.map(
                  (complaint) => (
                    <ComplaintRow
                      key={`${complaint.id}-${complaint.updated_at}`}
                      complaint={complaint}
                      household={
                        householdsById[
                          complaint.household_id
                        ]
                      }
                      onSave={updateComplaint}
                      disabled={busy}
                    />
                  )
                )}
              </Table>
            )}
          </Panel>
        )}

        {/* =====================================
            WORKER MANAGEMENT — PHASE 2

            ACTUAL WORKER COMPONENT
        ===================================== */}

        {tab === "recycling" && <Recycling role="admin" />}
        {tab === "analytics" && <MunicipalityAnalytics />}
        {tab === "workers" && (
          <WorkerManagement />
        )}

        {/* FOOTER */}

        <footer className="gb-admin-footer">
          G-Bin &amp; B-Bin · Municipal
          Administration Portal
        </footer>
      </main>
    </div>
  );
}

export default Admin;