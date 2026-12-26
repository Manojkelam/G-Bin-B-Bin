import Recycling from "../Recycling";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabaseClient";
import "./Worker.css";

const getToday = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
};

const readable = (value) =>
  String(value || "Not available").replaceAll("_", " ");

const formatTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
      })
    : "Not recorded";

const initialForm = {
  assignment_id: "",
  collection_status: "collected",
  segregation_status: "not_assessed",
  wet_weight_kg: "",
  dry_weight_kg: "",
  mixed_weight_kg: "",
  worker_notes: "",
};

const tabs = [
  ["recycling", "Dry Waste Deposits"],
  ["overview", "Overview"],
  ["households", "Assigned Households"],
  ["collection", "Record Collection"],
  ["attendance", "Attendance"],
  ["history", "Collection History"],
  ["safety", "Safety & Training"],
];

const safetyItems = [
  ["Gloves", "gloves_provided"],
  ["Mask", "mask_provided"],
  ["Safety Boots", "boots_provided"],
  ["Uniform", "uniform_provided"],
  ["Training", "training_completed"],
];

export default function WorkerDashboard() {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [tab, setTab] = useState("overview");
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // ==========================================
  // LOAD WORKER DASHBOARD
  // ==========================================

  const loadDashboard = useCallback(async () => {
    const { data: auth, error: authError } =
      await supabase.auth.getUser();

    if (authError || !auth.user) {
      navigate("/worker-login", { replace: true });
      return null;
    }

    const { data: allowed, error: roleError } =
      await supabase.rpc("is_worker");

    if (roleError) throw roleError;

    if (
      !allowed ||
      auth.user.app_metadata?.account_type !== "worker"
    ) {
      navigate("/worker-login", { replace: true });
      return null;
    }

    const { data: worker, error: workerError } =
      await supabase
        .from("workers")
        .select("*")
        .eq("user_id", auth.user.id)
        .single();

    if (workerError) throw workerError;

    const today = getToday();

    const results = await Promise.all([
      supabase
        .from("wards")
        .select("*")
        .eq("id", worker.ward_id)
        .maybeSingle(),

      supabase.rpc("get_worker_households"),

      supabase
        .from("worker_attendance")
        .select("*")
        .eq("worker_id", worker.id)
        .eq("attendance_date", today)
        .maybeSingle(),

      supabase
        .from("worker_safety")
        .select("*")
        .eq("worker_id", worker.id)
        .maybeSingle(),

      supabase
        .from("worker_assignments")
        .select("id")
        .eq("worker_id", worker.id),
    ]);

    for (const result of results) {
      if (result.error) throw result.error;
    }

    const assignmentIds = (results[4].data || []).map(
      (item) => item.id
    );

    let records = [];
    let todayRecords = [];

    if (assignmentIds.length > 0) {
      const [historyResult, todayResult] =
        await Promise.all([
          supabase
            .from("collection_records")
            .select("*")
            .in("assignment_id", assignmentIds)
            .order("collection_date", {
              ascending: false,
            })
            .order("created_at", {
              ascending: false,
            })
            .limit(100),

          supabase
            .from("collection_records")
            .select("*")
            .in("assignment_id", assignmentIds)
            .eq("collection_date", today),
        ]);

      if (historyResult.error) {
        throw historyResult.error;
      }

      if (todayResult.error) {
        throw todayResult.error;
      }

      records = historyResult.data || [];
      todayRecords = todayResult.data || [];
    }

    return {
      worker,
      ward: results[0].data,
      households: results[1].data || [],
      attendance: results[2].data,
      safety: results[3].data,
      records,
      todayRecords,
      today,
    };
  }, [navigate]);

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    loadDashboard()
      .then((result) => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err.message || "Unable to load dashboard."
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
  }, [loadDashboard]);

  // ==========================================
  // REFRESH DASHBOARD
  // ==========================================

  const refresh = async () => {
    if (busy) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await loadDashboard();
      setData(result);
    } catch (err) {
      setError(
        err.message || "Unable to refresh dashboard."
      );
    } finally {
      setBusy(false);
    }
  };

  // ==========================================
  // COMMON DATABASE ACTION
  // ==========================================

  const performAction = async (action, successMessage) => {
    if (busy) return false;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const { data: allowed, error: roleError } =
        await supabase.rpc("is_worker");

      if (roleError) throw roleError;

      if (!allowed) {
        throw new Error(
          "Active worker access is required."
        );
      }

      const result = await action();

      if (result.error) {
        throw result.error;
      }

      setMessage(successMessage);

      try {
        setData(await loadDashboard());
      } catch (refreshError) {
        setError(
          "Record saved, but dashboard refresh failed: " +
            refreshError.message
        );
      }

      return true;
    } catch (err) {
      setError(err.message || "Operation failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  // ==========================================
  // WORKER ATTENDANCE
  // ==========================================

  const checkIn = async () => {
    if (!data || busy || data.attendance) return;

    await performAction(
      () =>
        supabase
          .from("worker_attendance")
          .insert({
            worker_id: data.worker.id,
          })
          .select("id")
          .single(),

      "Check-in recorded successfully."
    );
  };

  const checkOut = async () => {
    if (
      !data?.attendance ||
      data.attendance.check_out ||
      busy
    ) {
      return;
    }

    await performAction(
      () =>
        supabase
          .from("worker_attendance")
          .update({
            check_out: new Date().toISOString(),
          })
          .eq("id", data.attendance.id)
          .is("check_out", null)
          .select("id")
          .single(),

      "Check-out recorded successfully."
    );
  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const logout = async () => {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const { error: logoutError } =
        await supabase.auth.signOut();

      if (logoutError) throw logoutError;

      navigate("/worker-login", {
        replace: true,
      });
    } catch (err) {
      setError(err.message || "Unable to log out.");
    } finally {
      setBusy(false);
    }
  };

  // ==========================================
  // COLLECTION FORM
  // ==========================================

  const updateForm = (key, value) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const changeCollectionStatus = (value) => {
    setForm((previous) => ({
      ...previous,
      collection_status: value,
      segregation_status:
        value === "household_unavailable"
          ? "not_assessed"
          : previous.segregation_status,
      wet_weight_kg:
        value === "collected"
          ? previous.wet_weight_kg
          : "",
      dry_weight_kg:
        value === "collected"
          ? previous.dry_weight_kg
          : "",
      mixed_weight_kg:
        value === "collected"
          ? previous.mixed_weight_kg
          : "",
    }));
  };

  const saveCollection = async (event) => {
    event.preventDefault();

    if (!data || busy) return;

    setError("");
    setMessage("");

    if (data.today !== getToday()) {
      setError(
        "The date has changed. Refresh the dashboard before recording a visit."
      );
      return;
    }

    if (!form.assignment_id) {
      setError("Please select a household.");
      return;
    }

    const validAssignment = data.households.some(
      (household) =>
        household.assignment_id === form.assignment_id
    );

    if (!validAssignment) {
      setError("Invalid household assignment.");
      return;
    }

    const alreadyRecorded = data.todayRecords.some(
      (record) =>
        record.assignment_id === form.assignment_id
    );

    if (alreadyRecorded) {
      setError(
        "A collection record already exists for this household today."
      );
      return;
    }

    const collected =
      form.collection_status === "collected";

    const segregation =
      form.collection_status === "household_unavailable"
        ? "not_assessed"
        : form.segregation_status;

    const weight = (value) =>
      !collected || value === ""
        ? null
        : Number(value);

    const wetWeight = weight(form.wet_weight_kg);
    const dryWeight = weight(form.dry_weight_kg);

    const mixedWeight =
      segregation === "properly_segregated"
        ? null
        : weight(form.mixed_weight_kg);

    const weights = [
      wetWeight,
      dryWeight,
      mixedWeight,
    ];

    const invalidWeight = weights.some(
      (value) =>
        value !== null &&
        (!Number.isFinite(value) || value < 0)
    );

    if (invalidWeight) {
      setError("Enter valid non-negative waste weights.");
      return;
    }

    if (form.worker_notes.trim().length > 1000) {
      setError("Worker notes cannot exceed 1000 characters.");
      return;
    }

    const payload = {
      assignment_id: form.assignment_id,
      collection_date: getToday(),
      collection_status: form.collection_status,
      segregation_status: segregation,
      wet_weight_kg: wetWeight,
      dry_weight_kg: dryWeight,
      mixed_weight_kg: mixedWeight,
      worker_notes: form.worker_notes.trim() || null,
    };

    const saved = await performAction(
      () =>
        supabase
          .from("collection_records")
          .insert(payload)
          .select("id")
          .single(),

      "Collection record saved successfully."
    );

    if (saved) {
      setForm(initialForm);
    }
  };

  // ==========================================
  // LOADING SCREEN
  // ==========================================

  if (loading) {
    return (
      <div className="worker-loading">
        <h2>G-Bin &amp; B-Bin</h2>
        <p>Loading worker dashboard...</p>
      </div>
    );
  }

  // ==========================================
  // ACCESS ERROR
  // ==========================================

  if (!data) {
    return (
      <div className="worker-loading">
        <h2>Worker Portal</h2>

        <p role="alert">
          {error || "Worker access required."}
        </p>

        <button
          type="button"
          className="worker-primary"
          onClick={() =>
            navigate("/worker-login", {
              replace: true,
            })
          }
        >
          Back to Login
        </button>
      </div>
    );
  }

  // ==========================================
  // DASHBOARD CALCULATIONS
  // ==========================================

  const todayRecords = data.todayRecords;

  const completedIds = new Set(
    todayRecords.map(
      (record) => record.assignment_id
    )
  );

  const completedHouseholds = data.households.filter(
    (household) =>
      completedIds.has(household.assignment_id)
  );

  const pending = data.households.filter(
    (household) =>
      !completedIds.has(household.assignment_id)
  );

  const collectedToday = todayRecords.filter(
    (record) =>
      record.collection_status === "collected"
  ).length;

  const properToday = todayRecords.filter(
    (record) =>
      record.segregation_status ===
      "properly_segregated"
  ).length;

  const mixedToday = todayRecords.filter(
    (record) =>
      record.segregation_status === "mixed_waste"
  ).length;

  const attendanceStatus = !data.attendance
    ? "Not checked in"
    : data.attendance.check_out
    ? "Checked out"
    : "Checked in";

  const visitProgress = data.households.length
    ? Math.round(
        (completedHouseholds.length /
          data.households.length) *
          100
      )
    : 0;

  // ==========================================
  // MAIN DASHBOARD
  // ==========================================

  return (
    <div className="worker-dashboard">
      {/* SIDEBAR */}

      <aside className="worker-sidebar">
        <div className="worker-logo">GB</div>

        <h2>G-Bin &amp; B-Bin</h2>

        <p>WORKER PORTAL</p>

        <nav aria-label="Worker navigation">
          {tabs.map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={tab === id ? "active" : ""}
              aria-current={
                tab === id ? "page" : undefined
              }
              onClick={() => {
                setTab(id);
                setError("");
                setMessage("");
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="worker-logout"
          disabled={busy}
          onClick={logout}
        >
          Log out
        </button>
      </aside>

      {/* MAIN CONTENT */}

      <main className="worker-main">
        <header className="worker-header">
          <div>
            <span className="worker-tag">
              MUNICIPAL OPERATIONS
            </span>

            <h1>Worker Dashboard</h1>

            <p>
              {data.worker.full_name} ·{" "}
              {data.worker.worker_code}
            </p>
          </div>

          <button
            type="button"
            className="worker-primary"
            disabled={busy}
            onClick={refresh}
          >
            {busy ? "Please wait..." : "Refresh"}
          </button>
        </header>

        {/* ERROR AND SUCCESS MESSAGES */}

        {error && (
          <div
            className="worker-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {message && (
          <div
            className="worker-success"
            role="status"
          >
            {message}
          </div>
        )}

        {/* ==================================
            OVERVIEW
        ================================== */}

        {tab === "recycling" && <Recycling role="worker" />}
        {tab === "overview" && (
          <>
            <section className="worker-banner">
              <h2>
                Hello, {data.worker.full_name}! 👋
              </h2>

              <p>
                Welcome to your municipal waste
                collection dashboard.
              </p>

              <p>
                Ward {data.ward?.ward_number || "—"}
                {" — "}
                {data.ward?.ward_name ||
                  "Not available"}
              </p>

              <p>
                Area:{" "}
                {data.ward?.area_name ||
                  "Not available"}
              </p>

              <p>Date: {data.today}</p>
            </section>

            <div className="worker-stats">
              {[
                [
                  "Assigned Households",
                  data.households.length,
                ],
                [
                  "Recorded Visits",
                  completedHouseholds.length,
                ],
                ["Pending Visits", pending.length],
                ["Collected Today", collectedToday],
              ].map(([label, value]) => (
                <article
                  key={label}
                  className="worker-card"
                >
                  <p>{label}</p>
                  <h2>{value}</h2>
                </article>
              ))}
            </div>

            <section className="worker-card">
              <h2>Today's Collection Progress</h2>

              <p>
                {completedHouseholds.length} of{" "}
                {data.households.length} assigned
                households visited and recorded.
              </p>

              <div
                role="progressbar"
                aria-label="Daily visit progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={visitProgress}
                style={{
                  height: "12px",
                  background: "#e5eee8",
                  borderRadius: "20px",
                  overflow: "hidden",
                  margin: "18px 0",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${visitProgress}%`,
                    background: "#188752",
                    borderRadius: "20px",
                    transition: "width 0.3s",
                  }}
                />
              </div>

              <strong>
                {visitProgress}% completed
              </strong>

              <p>
                This measures recorded visits, not
                segregation compliance.
              </p>
            </section>

            <div className="worker-stats">
              <article className="worker-card">
                <p>Proper Segregation</p>
                <h2>{properToday}</h2>
              </article>

              <article className="worker-card">
                <p>Mixed Waste</p>
                <h2>{mixedToday}</h2>
              </article>
            </div>

            <section className="worker-card">
              <h2>Daily Attendance</h2>

              <p>
                Current status:{" "}
                <strong>{attendanceStatus}</strong>
              </p>

              <button
                type="button"
                className="worker-primary"
                onClick={() => setTab("attendance")}
              >
                Manage Attendance
              </button>
            </section>

            <section className="worker-card">
              <h2>Quick Actions</h2>

              <div className="worker-actions">
                <button
                  type="button"
                  className="worker-primary"
                  onClick={() =>
                    setTab("households")
                  }
                >
                  View Households
                </button>

                <button
                  type="button"
                  className="worker-primary"
                  onClick={() =>
                    setTab("collection")
                  }
                >
                  Record Collection
                </button>

                <button
                  type="button"
                  className="worker-primary"
                  onClick={() => setTab("safety")}
                >
                  Safety Status
                </button>
              </div>
            </section>
          </>
        )}

        {/* ==================================
            ASSIGNED HOUSEHOLDS
        ================================== */}

        {tab === "households" && (
          <section className="worker-card">
            <h2>Assigned Households</h2>

            <p>
              Total assigned households:{" "}
              {data.households.length}
            </p>

            {!data.households.length && (
              <p>
                No households assigned yet. Contact
                your municipal administrator.
              </p>
            )}

            <div className="worker-households">
              {data.households.map((household) => {
                const completed = completedIds.has(
                  household.assignment_id
                );

                return (
                  <article
                    key={household.assignment_id}
                    className="worker-household"
                  >
                    <span className="worker-tag">
                      {household.household_code}
                    </span>

                    <h3>{household.full_name}</h3>

                    <p>
                      Address:{" "}
                      {household.address ||
                        "Not available"}
                    </p>

                    <p>
                      Area:{" "}
                      {household.area ||
                        "Not available"}
                    </p>

                    <p>
                      G-Bin:{" "}
                      {readable(
                        household.g_bin_status
                      )}
                    </p>

                    <p>
                      B-Bin:{" "}
                      {readable(
                        household.b_bin_status
                      )}
                    </p>

                    <p
                      className={
                        completed
                          ? "worker-good"
                          : "worker-pending"
                      }
                    >
                      {completed
                        ? "Visit recorded today"
                        : "Visit pending"}
                    </p>

                    <button
                      type="button"
                      className="worker-primary"
                      disabled={completed || busy}
                      onClick={() => {
                        setForm({
                          ...initialForm,
                          assignment_id:
                            household.assignment_id,
                        });

                        setError("");
                        setMessage("");
                        setTab("collection");
                      }}
                    >
                      {completed
                        ? "Visit Recorded"
                        : "Record Visit"}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* ==================================
            RECORD COLLECTION
        ================================== */}

        {tab === "collection" && (
          <section className="worker-card">
            <h2>Record Daily Collection</h2>

            <p>
              Record actual household collection
              and segregation observations.
            </p>

            <p>
              Pending households: {pending.length}
            </p>

            {!pending.length && (
              <div className="worker-success">
                No pending assigned households
                for today.
              </div>
            )}

            <form
              className="worker-form"
              onSubmit={saveCollection}
            >
              <label htmlFor="worker-household">
                Select Household
              </label>

              <select
                id="worker-household"
                value={form.assignment_id}
                required
                onChange={(event) =>
                  updateForm(
                    "assignment_id",
                    event.target.value
                  )
                }
              >
                <option value="">
                  Select household
                </option>

                {pending.map((household) => (
                  <option
                    key={household.assignment_id}
                    value={household.assignment_id}
                  >
                    {household.household_code}
                    {" — "}
                    {household.full_name}
                  </option>
                ))}
              </select>

              <label htmlFor="collection-status">
                Collection Status
              </label>

              <select
                id="collection-status"
                value={form.collection_status}
                onChange={(event) =>
                  changeCollectionStatus(
                    event.target.value
                  )
                }
              >
                <option value="collected">
                  Collected
                </option>

                <option value="not_collected">
                  Not Collected
                </option>

                <option value="household_unavailable">
                  Household Unavailable
                </option>
              </select>

              {form.collection_status !==
                "household_unavailable" && (
                <>
                  <label htmlFor="segregation-status">
                    Segregation Status
                  </label>

                  <select
                    id="segregation-status"
                    value={form.segregation_status}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        segregation_status:
                          event.target.value,
                        mixed_weight_kg:
                          event.target.value ===
                          "properly_segregated"
                            ? ""
                            : previous.mixed_weight_kg,
                      }))
                    }
                  >
                    <option value="not_assessed">
                      Not Assessed
                    </option>

                    <option value="properly_segregated">
                      Properly Segregated
                    </option>

                    <option value="partially_segregated">
                      Partially Segregated
                    </option>

                    <option value="mixed_waste">
                      Mixed Waste
                    </option>
                  </select>
                </>
              )}

              {form.collection_status ===
                "collected" && (
                <>
                  <p>
                    Enter measured weights only.
                    Leave unknown weights blank.
                  </p>

                  <div className="worker-weight-grid">
                    {[
                      [
                        "Wet Waste (kg)",
                        "wet_weight_kg",
                      ],
                      [
                        "Dry Waste (kg)",
                        "dry_weight_kg",
                      ],
                      [
                        "Mixed Waste (kg)",
                        "mixed_weight_kg",
                      ],
                    ]
                      .filter(
                        ([, key]) =>
                          key !== "mixed_weight_kg" ||
                          form.segregation_status !==
                            "properly_segregated"
                      )
                      .map(([label, key]) => (
                        <div key={key}>
                          <label htmlFor={key}>
                            {label}
                          </label>

                          <input
                            id={key}
                            type="number"
                            min="0"
                            step="0.01"
                            value={form[key]}
                            placeholder="Optional"
                            onChange={(event) =>
                              updateForm(
                                key,
                                event.target.value
                              )
                            }
                          />
                        </div>
                      ))}
                  </div>
                </>
              )}

              <label htmlFor="worker-notes">
                Worker Notes
              </label>

              <textarea
                id="worker-notes"
                rows={4}
                maxLength={1000}
                value={form.worker_notes}
                placeholder="Enter collection observations..."
                onChange={(event) =>
                  updateForm(
                    "worker_notes",
                    event.target.value
                  )
                }
              />

              <p>
                {form.worker_notes.length}/1000
                characters
              </p>

              <button
                type="submit"
                className="worker-primary"
                disabled={
                  busy ||
                  !pending.length ||
                  !form.assignment_id
                }
              >
                {busy
                  ? "Saving..."
                  : "Save Collection Record"}
              </button>
            </form>
          </section>
        )}

        {/* ==================================
            ATTENDANCE
        ================================== */}

        {tab === "attendance" && (
          <section className="worker-card">
            <h2>Daily Attendance</h2>

            <p>
              Worker: {data.worker.full_name}
            </p>

            <p>
              Worker ID: {data.worker.worker_code}
            </p>

            <p>Date: {data.today}</p>

            <p>
              Status:{" "}
              <strong>{attendanceStatus}</strong>
            </p>

            <p>
              Check-in:{" "}
              {formatTime(
                data.attendance?.check_in
              )}
            </p>

            <p>
              Check-out:{" "}
              {formatTime(
                data.attendance?.check_out
              )}
            </p>

            <div className="worker-actions">
              <button
                type="button"
                className="worker-primary"
                disabled={
                  busy || !!data.attendance
                }
                onClick={checkIn}
              >
                Check In
              </button>

              <button
                type="button"
                className="worker-primary"
                disabled={
                  busy ||
                  !data.attendance ||
                  !!data.attendance.check_out
                }
                onClick={checkOut}
              >
                Check Out
              </button>
            </div>

            {data.attendance?.check_out && (
              <div className="worker-success">
                Today's attendance is complete.
              </div>
            )}
          </section>
        )}

        {/* ==================================
            COLLECTION HISTORY
        ================================== */}

        {tab === "history" && (
          <section className="worker-card">
            <h2>Collection History</h2>

            <p>
              Latest 100 collection records.
            </p>

            {!data.records.length ? (
              <p>
                No collection records available.
              </p>
            ) : (
              <div className="worker-table-wrap">
                <table className="worker-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Household</th>
                      <th>Collection</th>
                      <th>Segregation</th>
                      <th>Wet kg</th>
                      <th>Dry kg</th>
                      <th>Mixed kg</th>
                      <th>Notes</th>
                    </tr>
                  </thead>

                  <tbody>
                    {data.records.map((record) => (
                      <tr key={record.id}>
                        <td>
                          {record.collection_date}
                        </td>

                        <td>
                          {data.households.find(
                            (household) =>
                              household.assignment_id ===
                              record.assignment_id
                          )?.household_code ||
                            "Past assignment"}
                        </td>

                        <td>
                          {readable(
                            record.collection_status
                          )}
                        </td>

                        <td>
                          {readable(
                            record.segregation_status
                          )}
                        </td>

                        <td>
                          {record.wet_weight_kg ??
                            "—"}
                        </td>

                        <td>
                          {record.dry_weight_kg ??
                            "—"}
                        </td>

                        <td>
                          {record.mixed_weight_kg ??
                            "—"}
                        </td>

                        <td>
                          {record.worker_notes ||
                            "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ==================================
            SAFETY AND TRAINING
        ================================== */}

        {tab === "safety" && (
          <section className="worker-card">
            <h2>Safety &amp; Training</h2>

            <p>
              Safety equipment and training records
              maintained by the municipality.
            </p>

            {!data.safety && (
              <p>
                No safety record available.
                Contact your administrator.
              </p>
            )}

            {safetyItems.map(([label, key]) => (
              <div
                className="worker-safety-row"
                key={key}
              >
                <strong>{label}</strong>

                <span
                  className={
                    data.safety?.[key]
                      ? "worker-good"
                      : "worker-pending"
                  }
                >
                  {!data.safety
                    ? "Not recorded"
                    : data.safety[key]
                    ? key === "training_completed"
                      ? "Completed"
                      : "Provided"
                    : "Pending"}
                </span>
              </div>
            ))}

            <p>
              Training Date:{" "}
              {data.safety?.training_date ||
                "Not recorded"}
            </p>

            <p>
              Administrator Notes:{" "}
              {data.safety?.notes || "No notes"}
            </p>

            <div
              style={{
                padding: "18px",
                marginTop: "20px",
                borderRadius: "12px",
                background: "#fff7e6",
                color: "#875b16",
              }}
            >
              <strong>Safety Reminder</strong>

              <p>
                Use appropriate protective equipment
                while collecting waste. Avoid direct
                contact with hazardous materials and
                report unsafe working conditions to
                your supervisor.
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}