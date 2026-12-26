import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import "./HouseholdReports.css";

const LABELS = {
  properly_segregated: "Properly segregated",
  partially_segregated: "Partially segregated",
  mixed_waste: "Mixed waste",
  not_assessed: "Not assessed",
  collected: "Collected",
  not_collected: "Not collected",
  household_unavailable: "Household unavailable",
};

const formatDate = (value) => {
  if (!value) return "—";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
};

const getToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

async function fetchAllRows(buildQuery) {
  const rows = [];
  const pageSize = 500;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await buildQuery().range(
      offset,
      offset + pageSize - 1
    );

    if (error) throw error;

    rows.push(...(data || []));

    if (!data || data.length < pageSize) break;
  }

  return rows;
}

async function fetchReports(householdId) {
  const [assignments, notifications] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("worker_assignments")
        .select("id")
        .eq("household_id", householdId)
        .order("id")
    ),

    fetchAllRows(() =>
      supabase
        .from("notifications")
        .select(
          "id, title, message, notification_type, is_read, created_at"
        )
        .eq("household_id", householdId)
        .order("created_at", { ascending: false })
        .order("id")
    ),
  ]);

  const assignmentIds = assignments.map((item) => item.id);

  const records = [];

  for (let i = 0; i < assignmentIds.length; i += 100) {
    const batch = assignmentIds.slice(i, i + 100);

    const result = await fetchAllRows(() =>
      supabase
        .from("collection_records")
        .select(
          `id,
          assignment_id,
          collection_date,
          collection_status,
          segregation_status,
          wet_weight_kg,
          dry_weight_kg,
          mixed_weight_kg,
          worker_notes`
        )
        .in("assignment_id", batch)
        .order("collection_date", { ascending: false })
        .order("id")
    );

    records.push(...result);
  }

  records.sort((a, b) =>
    b.collection_date.localeCompare(a.collection_date)
  );

  return { records, notifications };
}

export default function HouseholdReports({
  householdId,
  distributedBins = 0,
  familyMembers = 1,
}) {
  const [records, setRecords] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [period, setPeriod] = useState("30");
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchReports(householdId)
      .then((result) => {
        if (cancelled) return;

        setRecords(result.records);
        setNotifications(result.notifications);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Unable to load reports.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [householdId, refreshKey]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshKey((previous) => previous + 1);
  }, []);

  const markAsRead = async (notificationId) => {
    if (updating) return;

    setUpdating(true);
    setError("");

    try {
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", notificationId)
        .eq("household_id", householdId)
        .select("id")
        .single();

      if (updateError) throw updateError;

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notificationId
            ? { ...item, is_read: true }
            : item
        )
      );
    } catch (err) {
      setError(err.message || "Unable to update notification.");
    } finally {
      setUpdating(false);
    }
  };

  const markAllAsRead = async () => {
    if (updating) return;

    setUpdating(true);
    setError("");

    try {
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("household_id", householdId)
        .eq("is_read", false);

      if (updateError) throw updateError;

      refresh();
    } catch (err) {
      setError(err.message || "Unable to update notifications.");
    } finally {
      setUpdating(false);
    }
  };

  const today = getToday();

  const startDate = new Date(`${today}T00:00:00Z`);

  if (period !== "all") {
    startDate.setUTCDate(
      startDate.getUTCDate() - Number(period) + 1
    );
  }

  const cutoff = startDate.toISOString().slice(0, 10);

  const filteredRecords = records.filter(
    (record) =>
      record.collection_date <= today &&
      (period === "all" || record.collection_date >= cutoff)
  );

  const proper = filteredRecords.filter(
    (record) =>
      record.segregation_status === "properly_segregated"
  ).length;

  const partial = filteredRecords.filter(
    (record) =>
      record.segregation_status === "partially_segregated"
  ).length;

  const mixed = filteredRecords.filter(
    (record) => record.segregation_status === "mixed_waste"
  ).length;

  const assessed = proper + partial + mixed;

  const compliance =
    assessed > 0
      ? Math.round((proper / assessed) * 100)
      : null;

  const collected = filteredRecords.filter(
    (record) => record.collection_status === "collected"
  );

  const getWeight = (field) => {
    const measured = collected.filter(
      (record) => record[field] !== null &&
        record[field] !== undefined
    );

    if (!measured.length) return "—";

    return measured
      .reduce((total, record) => total + Number(record[field]), 0)
      .toFixed(2);
  };

  const wetWeight = getWeight("wet_weight_kg");
  const dryWeight = getWeight("dry_weight_kg");
  const mixedWeight = getWeight("mixed_weight_kg");

  const unreadCount = notifications.filter(
    (item) => !item.is_read
  ).length;

  const visibleNotifications = unreadOnly
    ? notifications.filter((item) => !item.is_read)
    : notifications;

  const distribution = [
    {
      label: "Properly segregated",
      count: proper,
      color: "green",
    },
    {
      label: "Partially segregated",
      count: partial,
      color: "orange",
    },
    {
      label: "Mixed waste",
      count: mixed,
      color: "red",
    },
  ];

  const notificationIcons = {
    appreciation: "✓",
    awareness: "♻",
    warning: "!",
    info: "i",
  };

  return (
    <section className="hr-container">
      <header className="hr-header">
        <div>
          <span className="hr-eyebrow">
            HOUSEHOLD PERFORMANCE
          </span>

          <h2>Reports &amp; Impact</h2>

          <p>
            Track your waste collection, segregation
            performance and household feedback.
          </p>
        </div>

        <button
          type="button"
          className="hr-button"
          onClick={refresh}
          disabled={loading || updating}
        >
          {loading ? "Loading..." : "↻ Refresh"}
        </button>
      </header>

      <nav className="hr-tabs" aria-label="Report sections">
        <button
          type="button"
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>

        <button
          type="button"
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
        >
          Collection History
        </button>

        <button
          type="button"
          className={tab === "notifications" ? "active" : ""}
          onClick={() => setTab("notifications")}
        >
          Notifications

          {unreadCount > 0 && (
            <span className="hr-count">
              {unreadCount}
            </span>
          )}
        </button>
      </nav>

      {error && (
        <div className="hr-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="hr-empty" role="status">
          Loading household records...
        </div>
      ) : (
        <>
          {tab !== "notifications" && (
            <div className="hr-filter">
              <label htmlFor="hr-period">
                Reporting period
              </label>

              <select
                id="hr-period"
                value={period}
                onChange={(event) =>
                  setPeriod(event.target.value)
                }
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="all">All time</option>
              </select>
            </div>
          )}

          {tab === "overview" && (
            <>
              <div className="hr-stats">
                <article className="hr-stat">
                  <span>RECORDED VISITS</span>
                  <strong>{filteredRecords.length}</strong>
                  <p>During selected period</p>
                </article>

                <article className="hr-stat">
                  <span>SUCCESSFUL COLLECTIONS</span>
                  <strong>{collected.length}</strong>
                  <p>Waste collected</p>
                </article>

                <article className="hr-stat hr-green-stat">
                  <span>SEGREGATION COMPLIANCE</span>
                  <strong>
                    {compliance === null
                      ? "—"
                      : `${compliance}%`}
                  </strong>
                  <p>{assessed} assessed visits</p>
                </article>

                <article className="hr-stat">
                  <span>UNREAD NOTIFICATIONS</span>
                  <strong>{unreadCount}</strong>
                  <p>Household feedback</p>
                </article>
              </div>

              <article className="hr-panel">
                <h3>Segregation performance</h3>

                <p className="hr-description">
                  Based on recorded worker assessments.
                </p>

                {assessed === 0 ? (
                  <div className="hr-empty">
                    No segregation assessments available
                    for this period.
                  </div>
                ) : (
                  <div className="hr-bars">
                    {distribution.map((item) => (
                      <div key={item.label}>
                        <div className="hr-bar-label">
                          <span>{item.label}</span>
                          <strong>{item.count}</strong>
                        </div>

                        <div className="hr-track">
                          <div
                            className={`hr-fill ${item.color}`}
                            style={{
                              width: `${
                                (item.count / assessed) * 100
                              }%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="hr-note">
                  Compliance = properly segregated visits
                  divided by assessed visits × 100.
                  Unassessed visits are excluded.
                </p>
              </article>

              <article className="hr-panel">
                <h3>Waste collection summary</h3>

                <p className="hr-description">
                  Recorded weights from successful collections.
                </p>

                <div className="hr-weight-grid">
                  <div className="hr-weight wet">
                    <span>Wet waste</span>
                    <strong>
                      {wetWeight}
                      {wetWeight !== "—" && " kg"}
                    </strong>
                  </div>

                  <div className="hr-weight dry">
                    <span>Dry waste</span>
                    <strong>
                      {dryWeight}
                      {dryWeight !== "—" && " kg"}
                    </strong>
                  </div>

                  <div className="hr-weight mixed">
                    <span>Mixed waste</span>
                    <strong>
                      {mixedWeight}
                      {mixedWeight !== "—" && " kg"}
                    </strong>
                  </div>
                </div>

                <p className="hr-note">
                  A dash indicates that no weight was recorded.
                  These totals do not establish recycling or
                  environmental impact.
                </p>
              </article>

              <article className="hr-panel">
                <h3>Household bin distribution</h3>

                <div className="hr-stats">
                  <div className="hr-stat">
                    <span>DISTRIBUTED BINS</span>
                    <strong>{distributedBins}/2</strong>
                  </div>

                  <div className="hr-stat">
                    <span>DISTRIBUTION PROGRESS</span>
                    <strong>{distributedBins * 50}%</strong>
                  </div>

                  <div className="hr-stat">
                    <span>FAMILY MEMBERS</span>
                    <strong>{familyMembers}</strong>
                  </div>
                </div>
              </article>
            </>
          )}

          {tab === "history" && (
            <article className="hr-panel">
              <h3>Daily collection history</h3>

              <p className="hr-description">
                Records submitted by your assigned
                municipal collection workers.
              </p>

              {filteredRecords.length === 0 ? (
                <div className="hr-empty">
                  <h3>No collection records yet</h3>
                  <p>
                    Collection records will appear here
                    after a worker submits a visit.
                  </p>
                </div>
              ) : (
                <div className="hr-table-wrap">
                  <table className="hr-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Collection</th>
                        <th>Segregation</th>
                        <th>Wet (kg)</th>
                        <th>Dry (kg)</th>
                        <th>Mixed (kg)</th>
                        <th>Worker notes</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredRecords.map((record) => (
                        <tr key={record.id}>
                          <td>
                            {formatDate(record.collection_date)}
                          </td>

                          <td>
                            <span
                              className={`hr-status ${record.collection_status}`}
                            >
                              {LABELS[record.collection_status] ||
                                record.collection_status}
                            </span>
                          </td>

                          <td>
                            <span
                              className={`hr-status ${record.segregation_status}`}
                            >
                              {LABELS[record.segregation_status] ||
                                record.segregation_status}
                            </span>
                          </td>

                          <td>{record.wet_weight_kg ?? "—"}</td>
                          <td>{record.dry_weight_kg ?? "—"}</td>
                          <td>{record.mixed_weight_kg ?? "—"}</td>
                          <td>{record.worker_notes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}

          {tab === "notifications" && (
            <article className="hr-panel">
              <div className="hr-notification-header">
                <div>
                  <h3>Household notifications</h3>
                  <p>{unreadCount} unread notifications</p>
                </div>

                <button
                  type="button"
                  className="hr-button"
                  onClick={markAllAsRead}
                  disabled={updating || unreadCount === 0}
                >
                  Mark all as read
                </button>
              </div>

              <label className="hr-checkbox">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(event) =>
                    setUnreadOnly(event.target.checked)
                  }
                />
                Show unread only
              </label>

              {visibleNotifications.length === 0 ? (
                <div className="hr-empty">
                  <h3>No notifications to display</h3>
                  <p>
                    Household collection feedback will
                    appear here when available.
                  </p>
                </div>
              ) : (
                <div className="hr-notification-list">
                  {visibleNotifications.map((item) => (
                    <article
                      key={item.id}
                      className={`hr-notification ${
                        item.notification_type
                      } ${item.is_read ? "read" : "unread"}`}
                    >
                      <div className="hr-notification-icon">
                        {notificationIcons[item.notification_type] ||
                          "i"}
                      </div>

                      <div className="hr-notification-content">
                        <div className="hr-notification-title">
                          <h4>{item.title}</h4>

                          {!item.is_read && (
                            <span className="hr-new">
                              New
                            </span>
                          )}
                        </div>

                        <p>{item.message}</p>

                        <small>
                          {formatDate(item.created_at)}
                        </small>

                        {!item.is_read && (
                          <button
                            type="button"
                            className="hr-read-button"
                            onClick={() => markAsRead(item.id)}
                            disabled={updating}
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </article>
          )}
        </>
      )}
    </section>
  );
}