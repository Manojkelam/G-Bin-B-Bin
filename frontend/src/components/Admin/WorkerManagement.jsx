import { useEffect, useState, useCallback } from "react";
import { supabase } from "../../lib/supabaseClient";
import "./WorkerManagement.css";

const initialData = {
  wards: [],
  workers: [],
  households: [],
  assignments: [],
  safety: [],
  attendance: [],
  records: [],
};

const today = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

const label = (value) =>
  String(value || "").replaceAll("_", " ");

const tables = [
  ["wards", "wards"],
  ["workers", "workers"],
  ["households", "households"],
  ["assignments", "worker_assignments"],
  ["safety", "worker_safety"],
  ["attendance", "worker_attendance"],
  ["records", "collection_records"],
];

async function verifyAdmin() {
  const { data, error } = await supabase.rpc("is_admin");

  if (error) throw error;

  if (data !== true) {
    throw new Error("Administrator access required.");
  }
}

async function fetchWorkerData() {
  await verifyAdmin();

  const results = await Promise.all(
    tables.map(([, table]) =>
      supabase.from(table).select("*")
    )
  );

  const failed = results.find((result) => result.error);

  if (failed) throw failed.error;

  return Object.fromEntries(
    tables.map(([key], i) => [
      key,
      results[i].data || [],
    ])
  );
}

async function createWorkerAccount(details) {
  const { data, error } =
    await supabase.functions.invoke("smooth-action", {
      body: details,
    });

  if (error) {
    let message =
      error.message || "Unable to create worker account.";

    if (
      error.context &&
      typeof error.context.json === "function"
    ) {
      try {
        const response = await error.context.json();

        if (response?.error) {
          message = response.error;
        }

        if (response?.user_id) {
          message += ` Account UID: ${response.user_id}`;
        }
      } catch {
        // Retain the original error message.
      }
    }

    throw new Error(message);
  }

  if (data?.success !== true) {
    throw new Error(
      data?.error || "Worker account creation was not confirmed."
    );
  }

  return { data, error: null };
}

function formatTime(value) {
  if (!value) return "—";

  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
  });
}

function WorkerManagement() {
  const [data, setData] = useState(initialData);
  const [tab, setTab] = useState("workers");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // =====================================
  // INITIAL DATA LOADING
  // =====================================

  useEffect(() => {
    let cancelled = false;

    fetchWorkerData()
      .then((result) => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err.message || "Unable to load worker data."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // =====================================
  // MANUAL REFRESH
  // =====================================

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await fetchWorkerData();

      setData(result);

      return true;
    } catch (err) {
      setError(
        err.message || "Unable to refresh worker data."
      );

      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  // =====================================
  // DATABASE OPERATIONS
  // =====================================

  async function run(action, success, form) {
    if (saving || loading) return false;

    setSaving(true);
    setMessage("");
    setError("");

    try {
      await verifyAdmin();

      const result = await action();

      if (result.error) throw result.error;

      form?.reset();

      const refreshed = await load();

      setMessage(
        refreshed
          ? success
          : `${success} Please refresh to view updated records.`
      );

      return true;
    } catch (err) {
      setError(
        err.message || "Unable to save changes."
      );

      return false;
    } finally {
      setSaving(false);
    }
  }

  // =====================================
  // CREATE WARD
  // =====================================

  function createWard(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const f = new FormData(form);

    const wardNumber = String(
      f.get("number") || ""
    ).trim();

    const wardName = String(
      f.get("name") || ""
    ).trim();

    const area = String(
      f.get("area") || ""
    ).trim();

    if (!wardNumber || !wardName || !area) {
      setError("Please complete all ward details.");
      return;
    }

    if (
      wardNumber.length > 30 ||
      wardName.length > 150 ||
      area.length > 150
    ) {
      setError("Ward details exceed the allowed length.");
      return;
    }

    run(
      () =>
        supabase.from("wards").insert({
          ward_number: wardNumber,
          ward_name: wardName,
          area_name: area,
        }),
      "Ward created successfully.",
      form
    );
  }

  // =====================================
  // AUTOMATIC WORKER ACCOUNT CREATION
  // =====================================

  async function registerWorker(e) {
    e.preventDefault();

    if (saving || loading) return;

    const form = e.currentTarget;
    const f = new FormData(form);

    const fullName = String(
      f.get("name") || ""
    ).trim();

    const email = String(
      f.get("email") || ""
    )
      .trim()
      .toLowerCase();

    const phone = String(
      f.get("phone") || ""
    ).trim();

    const password = String(
      f.get("password") || ""
    );

    const wardId = String(
      f.get("ward") || ""
    );

    setError("");
    setMessage("");

    if (
      !fullName ||
      !email ||
      !phone ||
      !password ||
      !wardId
    ) {
      setError("Please complete all worker details.");
      return;
    }

    if (fullName.length > 150) {
      setError("Worker name is too long.");
      return;
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      setError("Enter a valid email address.");
      return;
    }

    if (!/^\+?[0-9]{10,15}$/.test(phone)) {
      setError("Enter a valid mobile number.");
      return;
    }

    if (
      password.length < 12 ||
      password.length > 72 ||
      new TextEncoder().encode(password).length > 72
    ) {
      setError(
        "Password must contain at least 12 characters and fit within 72 bytes."
      );

      return;
    }

    if (
      !data.wards.some(
        (w) => w.id === wardId && w.is_active
      )
    ) {
      setError("Select an active ward.");
      return;
    }

    const success = await run(
      () =>
        createWorkerAccount({
          full_name: fullName,
          email,
          phone,
          password,
          ward_id: wardId,
        }),
      "Worker account created successfully.",
      form
    );

    if (success) {
      setShowPassword(false);
    }
  }

  // =====================================
  // ASSIGN HOUSEHOLD
  // =====================================

  function assignHousehold(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const f = new FormData(form);

    const workerId = String(
      f.get("worker") || ""
    );

    const householdId = String(
      f.get("household") || ""
    );

    if (!workerId || !householdId) {
      setError("Select a worker and household.");
      return;
    }

    if (
      !data.workers.some(
        (w) =>
          w.id === workerId &&
          w.status === "active"
      )
    ) {
      setError("Select an active worker.");
      return;
    }

    if (
      data.assignments.some(
        (a) =>
          a.household_id === householdId &&
          a.is_active
      )
    ) {
      setError("This household is already assigned.");
      return;
    }

    run(
      () =>
        supabase
          .from("worker_assignments")
          .insert({
            worker_id: workerId,
            household_id: householdId,
            assigned_date: today(),
          }),
      "Household assigned successfully.",
      form
    );
  }

  // =====================================
  // UPDATE DATABASE RECORD
  // =====================================

  function update(table, id, values) {
    run(
      () =>
        supabase
          .from(table)
          .update(values)
          .eq("id", id)
          .select("id")
          .single(),
      "Changes saved successfully."
    );
  }

  // =====================================
  // SAFETY AND TRAINING
  // =====================================

  function saveSafety(e, workerId) {
    e.preventDefault();

    const f = new FormData(e.currentTarget);

    const trainingCompleted = f.has("training");

    const trainingDate =
      f.get("training_date") || null;

    if (trainingCompleted && !trainingDate) {
      setError(
        "Select the training completion date."
      );

      return;
    }

    if (trainingDate && trainingDate > today()) {
      setError(
        "Training date cannot be in the future."
      );

      return;
    }

    const values = {
      worker_id: workerId,
      gloves_provided: f.has("gloves"),
      mask_provided: f.has("mask"),
      boots_provided: f.has("boots"),
      uniform_provided: f.has("uniform"),
      training_completed: trainingCompleted,
      training_date: trainingCompleted
        ? trainingDate
        : null,
      updated_at: new Date().toISOString(),
    };

    run(
      () =>
        supabase
          .from("worker_safety")
          .upsert(values, {
            onConflict: "worker_id",
          }),
      "Safety and training records saved."
    );
  }

  // =====================================
  // DASHBOARD CALCULATIONS
  // =====================================

  const busy = loading || saving;

  const activeWorkers = data.workers.filter(
    (w) => w.status === "active"
  );

  const activeWards = data.wards.filter(
    (w) => w.is_active
  );

  const activeAssignments = data.assignments.filter(
    (a) => a.is_active
  );

  const assignedHouseholdCount = new Set(
    activeAssignments.map((a) => a.household_id)
  ).size;

  const unassigned = data.households.filter(
    (h) =>
      !activeAssignments.some(
        (a) => a.household_id === h.id
      )
  );

  const todaysRecords = data.records.filter(
    (r) => r.collection_date === today()
  );

  const wardName = (id) =>
    data.wards.find((w) => w.id === id)
      ?.ward_name || "—";

  const workerName = (id) =>
    data.workers.find((w) => w.id === id)
      ?.full_name || "—";

  const householdCode = (id) =>
    data.households.find((h) => h.id === id)
      ?.household_code || "—";

  const tabs = [
    ["workers", "Workers"],
    ["wards", "Wards"],
    ["assignments", "Assignments"],
    ["safety", "Safety & Training"],
    ["attendance", "Attendance"],
    ["records", "Daily Collections"],
  ];

  // =====================================
  // MAIN UI
  // =====================================

  return (
    <div className="wm">
      <div className="wm-heading">
        <div>
          <small>MUNICIPAL OPERATIONS</small>

          <h2>Worker Management</h2>

          <p>
            Manage collection teams and household services.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          disabled={busy}
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {/* STATISTICS */}

      <div className="wm-stats">
        {[
          ["Total Workers", data.workers.length],
          ["Active Workers", activeWorkers.length],
          ["Assigned Households", assignedHouseholdCount],
          ["Today's Visits", todaysRecords.length],
        ].map(([name, value]) => (
          <article key={name}>
            <span>{name}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>

      {/* NAVIGATION */}

      <nav className="wm-tabs">
        {tabs.map(([id, name]) => (
          <button
            type="button"
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
            disabled={busy}
          >
            {name}
          </button>
        ))}
      </nav>

      {/* ALERTS */}

      {error && (
        <p className="gb-admin-error" role="alert">
          {error}
        </p>
      )}

      {message && (
        <p className="gb-admin-success" role="status">
          {message}
        </p>
      )}

      {loading && (
        <div className="gb-admin-loading">
          Loading municipal records...
        </div>
      )}

      {/* =====================================
          WARD MANAGEMENT
      ===================================== */}

      {tab === "wards" && (
        <section className="wm-panel">
          <h3>Create municipal ward</h3>

          <form
            className="wm-form"
            onSubmit={createWard}
          >
            <label>
              Ward Number

              <input
                name="number"
                placeholder="Example: 01"
                maxLength={30}
                disabled={busy}
                required
              />
            </label>

            <label>
              Ward Name

              <input
                name="name"
                placeholder="Enter ward name"
                maxLength={150}
                disabled={busy}
                required
              />
            </label>

            <label>
              Area

              <input
                name="area"
                placeholder="Enter area name"
                maxLength={150}
                disabled={busy}
                required
              />
            </label>

            <button type="submit" disabled={busy}>
              {saving ? "Saving..." : "Create Ward"}
            </button>
          </form>

          <div className="wm-list">
            {data.wards.map((w) => (
              <article key={w.id}>
                <strong>
                  {w.ward_number} — {w.ward_name}
                </strong>

                <p>{w.area_name}</p>

                <p>
                  Status:{" "}
                  {w.is_active ? "Active" : "Inactive"}
                </p>
              </article>
            ))}

            {!loading && !data.wards.length && (
              <p>No wards created.</p>
            )}
          </div>
        </section>
      )}

      {/* =====================================
          WORKER MANAGEMENT
      ===================================== */}

      {tab === "workers" && (
        <section className="wm-panel">
          <div className="wm-register-heading">
            <div>
              <small>ACCOUNT PROVISIONING</small>

              <h3>Register collection worker</h3>

              <p>
                Create a dedicated worker login account
                and assign a municipal ward.
              </p>
            </div>

            <span className="wm-secure-tag">
              Admin only
            </span>
          </div>

          <div className="wm-info">
            Worker authentication accounts are created
            through the secure server function.
            No manual Authentication User UID is required.
          </div>

          <form
            className="wm-form"
            onSubmit={registerWorker}
            autoComplete="off"
          >
            <label>
              Full Name

              <input
                name="name"
                placeholder="Enter worker name"
                maxLength={150}
                disabled={busy}
                required
              />
            </label>

            <label>
              Email Address

              <input
                name="email"
                type="email"
                placeholder="worker@example.com"
                autoComplete="off"
                maxLength={254}
                disabled={busy}
                required
              />
            </label>

            <label>
              Mobile Number

              <input
                name="phone"
                type="tel"
                placeholder="Enter mobile number"
                maxLength={16}
                disabled={busy}
                required
              />
            </label>

            <label>
              Assigned Ward

              <select
                name="ward"
                required
                defaultValue=""
                disabled={busy}
              >
                <option value="" disabled>
                  Select ward
                </option>

                {activeWards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.ward_number} — {w.ward_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="wm-full">
              Worker Password

              <div className="wm-password">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Minimum 12 characters"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  disabled={busy}
                  required
                />

                <button
                  type="button"
                  className="wm-password-toggle"
                  disabled={busy}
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

              <span className="wm-field-help">
                Use a unique password with at least
                12 characters.
              </span>
            </label>

            <div className="wm-info wm-full">
              Share the login credentials privately
              with the assigned worker. Passwords are
              not stored in the worker management table.
            </div>

            <button
              type="submit"
              disabled={busy || !activeWards.length}
            >
              {saving
                ? "Creating Worker Account..."
                : "Create Worker Account"}
            </button>
          </form>

          {!loading && !activeWards.length && (
            <p className="gb-admin-note">
              Create an active ward before registering workers.
            </p>
          )}

          <div className="wm-section-heading">
            <h3>Registered workers</h3>

            <span>
              {data.workers.length} workers
            </span>
          </div>

          <div className="wm-list">
            {data.workers.map((w) => (
              <article key={w.id}>
                <div className="wm-worker-top">
                  <small>{w.worker_code}</small>

                  <span
                    className={`wm-status wm-status-${w.status}`}
                  >
                    {label(w.status)}
                  </span>
                </div>

                <h3>{w.full_name}</h3>

                <p>Mobile: {w.phone || "—"}</p>

                <p>Ward: {wardName(w.ward_id)}</p>

                <p>
                  Households:{" "}
                  {
                    activeAssignments.filter(
                      (a) => a.worker_id === w.id
                    ).length
                  }
                </p>

                <label>
                  Worker status

                  <select
                    value={w.status}
                    disabled={busy}
                    onChange={(e) =>
                      update("workers", w.id, {
                        status: e.target.value,
                        updated_at:
                          new Date().toISOString(),
                      })
                    }
                  >
                    <option value="active">
                      Active
                    </option>

                    <option value="inactive">
                      Inactive
                    </option>

                    <option value="on_leave">
                      On Leave
                    </option>
                  </select>
                </label>
              </article>
            ))}

            {!loading && !data.workers.length && (
              <p>No workers registered.</p>
            )}
          </div>
        </section>
      )}

      {/* =====================================
          HOUSEHOLD ASSIGNMENTS
      ===================================== */}

      {tab === "assignments" && (
        <section className="wm-panel">
          <h3>Assign households to workers</h3>

          <p>
            Assign a primary collection worker
            to each household.
          </p>

          <form
            className="wm-form"
            onSubmit={assignHousehold}
          >
            <label>
              Collection Worker

              <select
                name="worker"
                required
                defaultValue=""
                disabled={busy}
              >
                <option value="" disabled>
                  Select worker
                </option>

                {activeWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name} — {wardName(w.ward_id)}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Unassigned Household

              <select
                name="household"
                required
                defaultValue=""
                disabled={busy}
              >
                <option value="" disabled>
                  Select household
                </option>

                {unassigned.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.household_code}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={
                busy ||
                !activeWorkers.length ||
                !unassigned.length
              }
            >
              {saving
                ? "Assigning..."
                : "Assign Household"}
            </button>
          </form>

          <div className="wm-list">
            {activeAssignments.map((a) => (
              <article key={a.id}>
                <strong>
                  {householdCode(a.household_id)}
                </strong>

                <p>
                  Worker: {workerName(a.worker_id)}
                </p>

                <p>Assigned: {a.assigned_date}</p>

                <button
                  type="button"
                  className="wm-danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "End this assignment?"
                      )
                    ) {
                      update(
                        "worker_assignments",
                        a.id,
                        { is_active: false }
                      );
                    }
                  }}
                >
                  End Assignment
                </button>
              </article>
            ))}

            {!loading && !activeAssignments.length && (
              <p>No active assignments.</p>
            )}
          </div>
        </section>
      )}

      {/* =====================================
          SAFETY AND TRAINING
      ===================================== */}

      {tab === "safety" && (
        <section className="wm-panel">
          <h3>Worker safety and training</h3>

          <p>
            Record protective equipment distribution
            and completed training.
          </p>

          <div className="wm-list">
            {data.workers.map((w) => {
              const s =
                data.safety.find(
                  (item) => item.worker_id === w.id
                ) || {};

              return (
                <article key={`${w.id}-${s.updated_at}`}>
                  <small>{w.worker_code}</small>

                  <h3>{w.full_name}</h3>

                  <form
                    className="wm-checks"
                    onSubmit={(e) =>
                      saveSafety(e, w.id)
                    }
                  >
                    {[
                      [
                        "gloves",
                        "Gloves provided",
                        s.gloves_provided,
                      ],
                      [
                        "mask",
                        "Mask provided",
                        s.mask_provided,
                      ],
                      [
                        "boots",
                        "Boots provided",
                        s.boots_provided,
                      ],
                      [
                        "uniform",
                        "Uniform provided",
                        s.uniform_provided,
                      ],
                      [
                        "training",
                        "Training completed",
                        s.training_completed,
                      ],
                    ].map(([name, text, checked]) => (
                      <label key={name}>
                        <input
                          type="checkbox"
                          name={name}
                          defaultChecked={!!checked}
                          disabled={busy}
                        />

                        {text}
                      </label>
                    ))}

                    <label>
                      Training date

                      <input
                        type="date"
                        name="training_date"
                        max={today()}
                        defaultValue={
                          s.training_date || ""
                        }
                        disabled={busy}
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                    >
                      Save Safety Record
                    </button>
                  </form>
                </article>
              );
            })}

            {!loading && !data.workers.length && (
              <p>Register workers first.</p>
            )}
          </div>
        </section>
      )}

      {/* =====================================
          ATTENDANCE
      ===================================== */}

      {tab === "attendance" && (
        <section className="wm-panel">
          <h3>Worker attendance history</h3>

          <p>
            Recorded worker check-in and check-out times.
          </p>

          <div className="gb-admin-table-wrap">
            <table className="gb-admin-table">
              <thead>
                <tr>
                  <th>Worker</th>
                  <th>Date</th>
                  <th>Check In</th>
                  <th>Check Out</th>
                </tr>
              </thead>

              <tbody>
                {data.attendance.map((a) => (
                  <tr key={a.id}>
                    <td>{workerName(a.worker_id)}</td>

                    <td>{a.attendance_date}</td>

                    <td>{formatTime(a.check_in)}</td>

                    <td>
                      {a.check_out
                        ? formatTime(a.check_out)
                        : "Not checked out"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!loading && !data.attendance.length && (
            <p>No attendance records.</p>
          )}
        </section>
      )}

      {/* =====================================
          DAILY COLLECTION RECORDS
      ===================================== */}

      {tab === "records" && (
        <section className="wm-panel">
          <h3>Daily collection monitoring</h3>

          <p>
            Review household collection visits and
            worker-reported segregation observations.
          </p>

          <div className="gb-admin-table-wrap">
            <table className="gb-admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Household</th>
                  <th>Worker</th>
                  <th>Collection</th>
                  <th>Segregation</th>
                  <th>Wet kg</th>
                  <th>Dry kg</th>
                  <th>Mixed kg</th>
                  <th>Notes</th>
                </tr>
              </thead>

              <tbody>
                {data.records.map((r) => {
                  const a = data.assignments.find(
                    (item) =>
                      item.id === r.assignment_id
                  );

                  return (
                    <tr key={r.id}>
                      <td>{r.collection_date}</td>

                      <td>
                        {householdCode(a?.household_id)}
                      </td>

                      <td>
                        {workerName(a?.worker_id)}
                      </td>

                      <td>
                        {label(r.collection_status)}
                      </td>

                      <td>
                        <span
                          className={`wm-status wm-status-${r.segregation_status}`}
                        >
                          {label(r.segregation_status)}
                        </span>
                      </td>

                      <td>{r.wet_weight_kg ?? "—"}</td>

                      <td>{r.dry_weight_kg ?? "—"}</td>

                      <td>{r.mixed_weight_kg ?? "—"}</td>

                      <td>{r.worker_notes || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!loading && !data.records.length && (
            <p>No collection records yet.</p>
          )}
        </section>
      )}
    </div>
  );
}

export default WorkerManagement;