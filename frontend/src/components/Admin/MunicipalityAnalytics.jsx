import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import "./MunicipalityAnalytics.css";

const initialData = {
  wards: [],
  households: [],
  workers: [],
  assignments: [],
  records: [],
  attendance: [],
  safety: [],
};

function todayIST() {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dateFromToday(days) {
  const date = new Date(`${todayIST()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function percent(value, total) {
  return total > 0
    ? `${Math.round((value / total) * 100)}%`
    : "—";
}

function readable(value) {
  return String(value || "Unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function fetchRows(table, columns, orderColumn = "id") {
  const rows = [];
  const pageSize = 500;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`${table}: ${error.message}`);
    }

    rows.push(...(data || []));

    if (!data || data.length < pageSize) {
      break;
    }
  }

  return rows;
}

async function fetchAnalytics() {
  const { data: auth, error: authError } =
    await supabase.auth.getUser();

  if (authError || !auth.user) {
    throw new Error("Administrator session not found.");
  }

  const { data: isAdmin, error: roleError } =
    await supabase.rpc("is_admin");

  if (roleError) throw roleError;

  if (isAdmin !== true) {
    throw new Error("Administrator access denied.");
  }

  const [
    wards,
    households,
    workers,
    assignments,
    records,
    attendance,
    safety,
  ] = await Promise.all([
    fetchRows(
      "wards",
      "id, ward_number, ward_name, area_name, is_active"
    ),

    fetchRows(
      "households",
      "id, household_code, ward_id, g_bin_status, b_bin_status"
    ),

    fetchRows(
      "workers",
      "id, worker_code, full_name, ward_id, status"
    ),

    fetchRows(
      "worker_assignments",
      "id, worker_id, household_id, assigned_date, is_active"
    ),

    fetchRows(
      "collection_records",
      "id, assignment_id, collection_date, collection_status, segregation_status, wet_weight_kg, dry_weight_kg, mixed_weight_kg"
    ),

    fetchRows(
      "worker_attendance",
      "id, worker_id, attendance_date, check_in, check_out"
    ),

    fetchRows(
      "worker_safety",
      "id, worker_id, gloves_provided, mask_provided, boots_provided, uniform_provided, training_completed"
    ),
  ]);

  return {
    wards,
    households,
    workers,
    assignments,
    records,
    attendance,
    safety,
  };
}

function summarize(records) {
  const proper = records.filter(
    (r) => r.segregation_status === "properly_segregated"
  ).length;

  const partial = records.filter(
    (r) => r.segregation_status === "partially_segregated"
  ).length;

  const mixed = records.filter(
    (r) => r.segregation_status === "mixed_waste"
  ).length;

  const assessed = proper + partial + mixed;

  const collected = records.filter(
    (r) => r.collection_status === "collected"
  );

  const notCollected = records.filter(
    (r) => r.collection_status === "not_collected"
  ).length;

  const unavailable = records.filter(
    (r) => r.collection_status === "household_unavailable"
  ).length;

  function weight(column) {
    const measured = collected.filter(
      (r) =>
        r[column] !== null &&
        r[column] !== undefined &&
        Number.isFinite(Number(r[column]))
    );

    if (measured.length === 0) return null;

    return measured.reduce(
      (sum, r) => sum + Number(r[column]),
      0
    );
  }

  return {
    visits: records.length,
    proper,
    partial,
    mixed,
    assessed,
    notAssessed: records.length - assessed,
    collected: collected.length,
    notCollected,
    unavailable,
    compliance: percent(proper, assessed),
    collectionRate: percent(collected.length, records.length),
    wet: weight("wet_weight_kg"),
    dry: weight("dry_weight_kg"),
    mixedWeight: weight("mixed_weight_kg"),
  };
}

function kg(value) {
  return value === null
    ? "Not recorded"
    : `${value.toFixed(2)} kg`;
}

function Stat({ title, value, description, tone = "" }) {
  return (
    <article className={`ma-stat ${tone}`}>
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{description}</small>
    </article>
  );
}

function Panel({ title, description, children }) {
  return (
    <section className="ma-panel">
      <div className="ma-panel-heading">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {children}
    </section>
  );
}

function Table({ headers, rows }) {
  return (
    <div className="ma-table-wrap">
      <table className="ma-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={headers.length}
                className="ma-empty"
              >
                No records available.
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.id}>
                {row.cells.map((cell, index) => (
                  <td key={index}>{cell}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function Bar({ label, value, total, tone }) {
  const width = total
    ? (value / total) * 100
    : 0;

  return (
    <div className="ma-bar-item">
      <div className="ma-bar-label">
        <span>{label}</span>
        <strong>
          {value} ({percent(value, total)})
        </strong>
      </div>

      <div className="ma-bar-track">
        <div
          className={`ma-bar-fill ${tone}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function downloadCSV(filename, rows) {
  const escapeCell = (value) => {
    let text = String(value ?? "");

    if (/^[\s]*[=+\-@\t\r\n]/.test(text)) {
      text = `'${text}`;
    }

    return `"${text.replaceAll('"', '""')}"`;
  };

  const csv = rows
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MunicipalityAnalytics() {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [period, setPeriod] = useState("30");
  const [wardFilter, setWardFilter] = useState("all");
  const [tab, setTab] = useState("overview");

  useEffect(() => {
    let cancelled = false;

    fetchAnalytics()
      .then((result) => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err.message || "Unable to load analytics."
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
  }, [refreshKey]);

  function refresh() {
    setLoading(true);
    setError("");
    setRefreshKey((previous) => previous + 1);
  }

  const today = todayIST();

  const startDate =
    period === "all"
      ? null
      : dateFromToday(Number(period) - 1);

  const inPeriod = (date) =>
    date &&
    date <= today &&
    (!startDate || date >= startDate);

  const assignmentsById = new Map(
    data.assignments.map((a) => [a.id, a])
  );

  const householdsById = new Map(
    data.households.map((h) => [h.id, h])
  );

  const wardsById = new Map(
    data.wards.map((w) => [w.id, w])
  );

  const safetyByWorker = new Map(
    data.safety.map((s) => [s.worker_id, s])
  );

  function wardName(id) {
    const ward = wardsById.get(id);

    return ward
      ? `Ward ${ward.ward_number} - ${ward.ward_name}`
      : "Unassigned ward";
  }

  function matchesWard(id) {
    if (wardFilter === "all") return true;

    if (wardFilter === "unassigned") {
      return !id;
    }

    return id === wardFilter;
  }

  const households = data.households.filter(
    (h) => matchesWard(h.ward_id)
  );

  const householdIds = new Set(
    households.map((h) => h.id)
  );

  const workers = data.workers.filter(
    (w) => matchesWard(w.ward_id)
  );

  const activeWorkers = workers.filter(
    (w) => w.status === "active"
  );

  const activeWorkerIds = new Set(
    data.workers
      .filter((w) => w.status === "active")
      .map((w) => w.id)
  );

  const activeAssignments = data.assignments.filter(
    (a) =>
      a.is_active &&
      a.assigned_date <= today &&
      activeWorkerIds.has(a.worker_id) &&
      householdIds.has(a.household_id)
  );

  const assignedHouseholdIds = new Set(
    activeAssignments.map((a) => a.household_id)
  );

  const records = data.records.filter((r) => {
    const assignment =
      assignmentsById.get(r.assignment_id);

    return (
      inPeriod(r.collection_date) &&
      assignment &&
      householdIds.has(assignment.household_id)
    );
  });

  const stats = summarize(records);

  const visitedHouseholds = new Set(
    records.map(
      (r) =>
        assignmentsById.get(r.assignment_id)?.household_id
    )
  );

  const distributedSets = households.filter(
    (h) =>
      h.g_bin_status === "distributed" &&
      h.b_bin_status === "distributed"
  ).length;

  const attendanceToday = data.attendance.filter(
    (a) => a.attendance_date === today && a.check_in
  );

  const checkedInToday = activeWorkers.filter(
    (w) =>
      attendanceToday.some((a) => a.worker_id === w.id)
  ).length;

  function hasFullPPE(workerId) {
    const safety = safetyByWorker.get(workerId);

    return Boolean(
      safety?.gloves_provided &&
      safety?.mask_provided &&
      safety?.boots_provided &&
      safety?.uniform_provided
    );
  }

  const fullyEquipped = activeWorkers.filter(
    (w) => hasFullPPE(w.id)
  ).length;

  const trainedWorkers = activeWorkers.filter(
    (w) =>
      safetyByWorker.get(w.id)?.training_completed
  ).length;

  const wardGroups = [
    ...data.wards.map((w) => ({
      id: w.id,
      name: wardName(w.id),
    })),
    {
      id: "unassigned",
      name: "Unassigned ward",
    },
  ].filter(
    (w) =>
      wardFilter === "all" ||
      wardFilter === w.id
  );

  const wardRows = wardGroups.map((ward) => {
    const group = households.filter(
      (h) =>
        ward.id === "unassigned"
          ? !h.ward_id
          : h.ward_id === ward.id
    );

    const ids = new Set(
      group.map((h) => h.id)
    );

    const wardRecords = records.filter(
      (r) =>
        ids.has(
          assignmentsById.get(r.assignment_id)
            ?.household_id
        )
    );

    const result = summarize(wardRecords);

    return {
      id: ward.id,
      name: ward.name,
      households: group.length,
      assigned: group.filter(
        (h) => assignedHouseholdIds.has(h.id)
      ).length,
      ...result,
    };
  });

  const mixedByHousehold = new Map();

  records.forEach((record) => {
    if (record.segregation_status !== "mixed_waste") {
      return;
    }

    const householdId =
      assignmentsById.get(record.assignment_id)
        ?.household_id;

    if (!householdId) return;

    if (!mixedByHousehold.has(householdId)) {
      mixedByHousehold.set(householdId, new Set());
    }

    mixedByHousehold
      .get(householdId)
      .add(record.collection_date);
  });

  const repeatedMixed = Array.from(
    mixedByHousehold.entries()
  )
    .filter(([, dates]) => dates.size >= 2)
    .map(([id, dates]) => ({
      id,
      code:
        householdsById.get(id)?.household_code || id,
      ward: wardName(
        householdsById.get(id)?.ward_id
      ),
      count: dates.size,
      latest: Array.from(dates).sort().at(-1),
    }))
    .sort((a, b) => b.count - a.count);

  const workerRows = workers.map((worker) => {
    const workerRecords = data.records.filter(
      (r) =>
        inPeriod(r.collection_date) &&
        assignmentsById.get(r.assignment_id)
          ?.worker_id === worker.id
    );

    const result = summarize(workerRecords);

    const attendance = data.attendance.filter(
      (a) =>
        a.worker_id === worker.id &&
        inPeriod(a.attendance_date) &&
        a.check_in
    );

    return {
      id: worker.id,
      name: worker.full_name,
      code: worker.worker_code,
      ward: wardName(worker.ward_id),
      status: readable(worker.status),
      assigned: new Set(
        data.assignments
          .filter(
            (a) =>
              a.worker_id === worker.id &&
              a.is_active &&
              a.assigned_date <= today &&
              worker.status === "active"
          )
          .map((a) => a.household_id)
      ).size,
      attendance: new Set(
        attendance.map((a) => a.attendance_date)
      ).size,
      ppe: hasFullPPE(worker.id),
      trained: Boolean(
        safetyByWorker.get(worker.id)?.training_completed
      ),
      ...result,
    };
  });

  const dailyMap = new Map();

  records.forEach((record) => {
    const date = record.collection_date;

    if (!dailyMap.has(date)) {
      dailyMap.set(date, []);
    }

    dailyMap.get(date).push(record);
  });

  const dailyRows = Array.from(
    dailyMap.entries()
  )
    .map(([date, entries]) => ({
      id: date,
      date,
      ...summarize(entries),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  function exportReport() {
    if (loading || error) return;

    if (tab === "wards") {
      downloadCSV(
        `ward-report-${today}.csv`,
        [
          [
            "Ward",
            "Households",
            "Assigned",
            "Visits",
            "Collected",
            "Proper",
            "Partial",
            "Mixed",
            "Compliance",
          ],
          ...wardRows.map((w) => [
            w.name,
            w.households,
            w.assigned,
            w.visits,
            w.collected,
            w.proper,
            w.partial,
            w.mixed,
            w.compliance,
          ]),
        ]
      );

      return;
    }

    if (tab === "workers") {
      downloadCSV(
        `worker-report-${today}.csv`,
        [
          [
            "Worker Code",
            "Worker",
            "Ward",
            "Status",
            "Assigned",
            "Visits",
            "Collected",
            "Attendance Days",
            "Full PPE",
            "Training",
          ],
          ...workerRows.map((w) => [
            w.code,
            w.name,
            w.ward,
            w.status,
            w.assigned,
            w.visits,
            w.collected,
            w.attendance,
            w.ppe ? "Yes" : "No",
            w.trained ? "Yes" : "No",
          ]),
        ]
      );

      return;
    }

    if (tab === "followup") {
      downloadCSV(
        `household-followup-${today}.csv`,
        [
          [
            "Household",
            "Ward",
            "Mixed Waste Days",
            "Latest Observation",
          ],
          ...repeatedMixed.map((h) => [
            h.code,
            h.ward,
            h.count,
            h.latest,
          ]),
        ]
      );

      return;
    }

    downloadCSV(
      `collection-report-${today}.csv`,
      [
        [
          "Date",
          "Visits",
          "Collected",
          "Not Collected",
          "Unavailable",
          "Proper",
          "Partial",
          "Mixed",
          "Compliance",
          "Wet kg",
          "Dry kg",
          "Mixed kg",
        ],
        ...dailyRows.map((d) => [
          d.date,
          d.visits,
          d.collected,
          d.notCollected,
          d.unavailable,
          d.proper,
          d.partial,
          d.mixed,
          d.compliance,
          d.wet,
          d.dry,
          d.mixedWeight,
        ]),
      ]
    );
  }

  const tabs = [
    ["overview", "Overview"],
    ["wards", "Ward Analytics"],
    ["daily", "Daily Collections"],
    ["workers", "Workers & Safety"],
    ["followup", "Household Follow-up"],
  ];

  return (
    <div className="ma-container">
      <header className="ma-header">
        <div>
          <span className="ma-eyebrow">
            MUNICIPAL INTELLIGENCE
          </span>

          <h2>Municipality Analytics</h2>

          <p>
            Monitor waste segregation, collection
            records and worker welfare.
          </p>
        </div>

        <div className="ma-actions">
          <button
            type="button"
            className="ma-button ma-secondary"
            onClick={refresh}
            disabled={loading}
          >
            {loading ? "Loading..." : "Refresh"}
          </button>

          <button
            type="button"
            className="ma-button"
            onClick={exportReport}
            disabled={loading || Boolean(error)}
          >
            Export CSV
          </button>
        </div>
      </header>

      <div className="ma-filters">
        <label>
          Reporting Period

          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="all">All time</option>
          </select>
        </label>

        <label>
          Ward

          <select
            value={wardFilter}
            onChange={(e) =>
              setWardFilter(e.target.value)
            }
          >
            <option value="all">All wards</option>

            {data.wards.map((ward) => (
              <option key={ward.id} value={ward.id}>
                {wardName(ward.id)}
              </option>
            ))}

            <option value="unassigned">
              Unassigned ward
            </option>
          </select>
        </label>

        <div className="ma-period">
          <span>Selected dates (IST)</span>
          <strong>
            {startDate || "All history"} to {today}
          </strong>
        </div>
      </div>

      <nav className="ma-tabs">
        {tabs.map(([id, name]) => (
          <button
            type="button"
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </nav>

      {error ? (
        <div className="ma-error" role="alert">
          {error}
        </div>
      ) : loading ? (
        <div className="ma-empty" role="status">
          Loading municipality records...
        </div>
      ) : (
        <>
          {tab === "overview" && (
            <>
              <section className="ma-stats">
                <Stat
                  title="Registered Households"
                  value={households.length}
                  description="Current household records"
                />

                <Stat
                  title="Assignment Coverage"
                  value={percent(
                    assignedHouseholdIds.size,
                    households.length
                  )}
                  description={`${assignedHouseholdIds.size} assigned households`}
                  tone="green"
                />

                <Stat
                  title="Bin Distribution"
                  value={percent(
                    distributedSets,
                    households.length
                  )}
                  description={`${distributedSets} households with both bins`}
                />

                <Stat
                  title="Recorded Visits"
                  value={stats.visits}
                  description={`${visitedHouseholds.size} unique households visited`}
                />

                <Stat
                  title="Successful Collections"
                  value={stats.collected}
                  description={`${stats.collectionRate} of recorded visits`}
                  tone="green"
                />

                <Stat
                  title="Segregation Compliance"
                  value={stats.compliance}
                  description={`${stats.assessed} assessed visits`}
                  tone="green"
                />

                <Stat
                  title="Mixed Waste Observations"
                  value={stats.mixed}
                  description="During selected period"
                  tone="orange"
                />

                <Stat
                  title="Repeated Mixed Waste"
                  value={repeatedMixed.length}
                  description="Households with 2+ mixed waste days"
                  tone="orange"
                />
              </section>

              <div className="ma-two-columns">
                <Panel
                  title="Segregation Breakdown"
                  description="Based on recorded assessments."
                >
                  <Bar
                    label="Properly segregated"
                    value={stats.proper}
                    total={stats.assessed}
                    tone="green"
                  />

                  <Bar
                    label="Partially segregated"
                    value={stats.partial}
                    total={stats.assessed}
                    tone="orange"
                  />

                  <Bar
                    label="Mixed waste"
                    value={stats.mixed}
                    total={stats.assessed}
                    tone="red"
                  />

                  <p className="ma-note">
                    Not assessed: {stats.notAssessed}.
                    These visits are excluded from
                    compliance calculations.
                  </p>
                </Panel>

                <Panel
                  title="Collection Outcomes"
                  description="Outcomes of recorded visits."
                >
                  <Bar
                    label="Collected"
                    value={stats.collected}
                    total={stats.visits}
                    tone="green"
                  />

                  <Bar
                    label="Not collected"
                    value={stats.notCollected}
                    total={stats.visits}
                    tone="red"
                  />

                  <Bar
                    label="Household unavailable"
                    value={stats.unavailable}
                    total={stats.visits}
                    tone="orange"
                  />
                </Panel>
              </div>

              <Panel
                title="Recorded Waste Quantities"
                description="Measured weights from successful collections."
              >
                <div className="ma-weight-grid">
                  <Stat
                    title="Wet Waste"
                    value={kg(stats.wet)}
                    description="Recorded wet weight"
                    tone="green"
                  />

                  <Stat
                    title="Dry Waste"
                    value={kg(stats.dry)}
                    description="Recorded dry weight"
                    tone="blue"
                  />

                  <Stat
                    title="Mixed Waste"
                    value={kg(stats.mixedWeight)}
                    description="Recorded mixed weight"
                    tone="orange"
                  />
                </div>

                <p className="ma-note">
                  Missing measurements are not treated
                  as zero waste.
                </p>
              </Panel>

              <Panel
                title="Current Worker Welfare"
                description="Current safety and attendance records."
              >
                <div className="ma-stats">
                  <Stat
                    title="Active Workers"
                    value={activeWorkers.length}
                    description="Currently active"
                  />

                  <Stat
                    title="Checked In Today"
                    value={checkedInToday}
                    description="Active workers with check-in"
                  />

                  <Stat
                    title="Complete PPE"
                    value={`${fullyEquipped}/${activeWorkers.length}`}
                    description="All four equipment items recorded"
                  />

                  <Stat
                    title="Training Completed"
                    value={`${trainedWorkers}/${activeWorkers.length}`}
                    description="Active trained workers"
                  />
                </div>
              </Panel>
            </>
          )}

          {tab === "wards" && (
            <Panel
              title="Ward-wise Performance"
              description="Households grouped by their current registered ward."
            >
              <Table
                headers={[
                  "Ward",
                  "Households",
                  "Assigned",
                  "Visits",
                  "Collected",
                  "Proper",
                  "Partial",
                  "Mixed",
                  "Compliance",
                ]}
                rows={wardRows.map((w) => ({
                  id: w.id,
                  cells: [
                    w.name,
                    w.households,
                    w.assigned,
                    w.visits,
                    w.collected,
                    w.proper,
                    w.partial,
                    w.mixed,
                    w.compliance,
                  ],
                }))}
              />

              <p className="ma-note">
                Historical records are grouped using
                current household ward assignments.
              </p>
            </Panel>
          )}

          {tab === "daily" && (
            <Panel
              title="Daily Collection Report"
              description="Daily waste collection and segregation observations."
            >
              <Table
                headers={[
                  "Date",
                  "Visits",
                  "Collected",
                  "Not Collected",
                  "Unavailable",
                  "Proper",
                  "Partial",
                  "Mixed",
                  "Compliance",
                  "Wet kg",
                  "Dry kg",
                  "Mixed kg",
                ]}
                rows={dailyRows.map((d) => ({
                  id: d.id,
                  cells: [
                    d.date,
                    d.visits,
                    d.collected,
                    d.notCollected,
                    d.unavailable,
                    d.proper,
                    d.partial,
                    d.mixed,
                    d.compliance,
                    d.wet?.toFixed(2) ?? "—",
                    d.dry?.toFixed(2) ?? "—",
                    d.mixedWeight?.toFixed(2) ?? "—",
                  ],
                }))}
              />
            </Panel>
          )}

          {tab === "workers" && (
            <>
              <Panel
                title="Worker Activity"
                description="Recorded activity and attendance during the selected period."
              >
                <Table
                  headers={[
                    "Worker",
                    "Code",
                    "Ward",
                    "Status",
                    "Assigned",
                    "Visits",
                    "Collected",
                    "Attendance Days",
                  ]}
                  rows={workerRows.map((w) => ({
                    id: w.id,
                    cells: [
                      w.name,
                      w.code,
                      w.ward,
                      w.status,
                      w.assigned,
                      w.visits,
                      w.collected,
                      w.attendance,
                    ],
                  }))}
                />

                <p className="ma-note">
                  Workers are filtered by their current
                  ward. Activity includes all their
                  recorded visits during the period.
                </p>
              </Panel>

              <Panel
                title="Safety & Training"
                description="Current recorded equipment and training status."
              >
                <Table
                  headers={[
                    "Worker",
                    "Gloves",
                    "Mask",
                    "Boots",
                    "Uniform",
                    "Training",
                  ]}
                  rows={workers.map((worker) => {
                    const s = safetyByWorker.get(
                      worker.id
                    );

                    const status = (value) =>
                      !s
                        ? "Not recorded"
                        : value
                        ? "Provided"
                        : "Pending";

                    return {
                      id: worker.id,
                      cells: [
                        worker.full_name,
                        status(s?.gloves_provided),
                        status(s?.mask_provided),
                        status(s?.boots_provided),
                        status(s?.uniform_provided),
                        !s
                          ? "Not recorded"
                          : s.training_completed
                          ? "Completed"
                          : "Pending",
                      ],
                    };
                  })}
                />
              </Panel>
            </>
          )}

          {tab === "followup" && (
            <Panel
              title="Households Requiring Follow-up"
              description="Households with mixed waste recorded on at least two different days in the selected period."
            >
              <div className="ma-awareness">
                Prioritize awareness, guidance and
                verification of collection conditions.
                These observations do not automatically
                establish a legal violation or impose a fine.
              </div>

              <Table
                headers={[
                  "Household Code",
                  "Ward",
                  "Mixed Waste Days",
                  "Latest Observation",
                  "Suggested Action",
                ]}
                rows={repeatedMixed.map((h) => ({
                  id: h.id,
                  cells: [
                    h.code,
                    h.ward,
                    h.count,
                    h.latest,
                    "Awareness and follow-up",
                  ],
                }))}
              />
            </Panel>
          )}

          <footer className="ma-footer">
            Analytics are based on recorded observations.
            Unrecorded visits are not counted as missed
            collections. Current coverage and safety
            indicators are independent of the date filter.
          </footer>
        </>
      )}
    </div>
  );
}