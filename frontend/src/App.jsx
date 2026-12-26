import Recycling from "./components/Recycling";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "./lib/supabaseClient";
import Admin from "./components/Admin/GBinAdmin";
import WorkerLogin from "./components/Worker/WorkerLogin";
import WorkerDashboard from "./components/Worker/WorkerDashboard";
import Shop from "./Shop";
import "./App.css";
import HouseholdReports from "./components/Household/HouseholdReports";

// Household registration and profile validation.
const validName = (value) => value.trim().length >= 10 && /^[A-Za-z]+(?: +[A-Za-z]+)*$/.test(value.trim());
const validPhone = (value) => /^[0-9]{10}$/.test(value);
const validPassword = (value) => value.length >= 8 && /[A-Z]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
const digitsOnly = (event) => {
  event.currentTarget.value = event.currentTarget.value.replace(/[^0-9]/g, "").slice(0, 10);
};

const PAGE_PATHS = {
  home: "/",
  "user-login": "/login",
  "admin-login": "/admin",
  "worker-login": "/worker-login",
  "worker-dashboard": "/worker-dashboard",
  register: "/register",
  forgot: "/forgot-password",
  "reset-password": "/reset-password",
  dashboard: "/dashboard",
  guide: "/segregation-guide",
  shop: "/shop",
  reports: "/reports",
  recycling: "/recycling",
  account: "/account",
  complaints: "/complaints",
  "privacy-policy": "/privacy-policy",
};

const PATH_PAGES = Object.fromEntries(
  Object.entries(PAGE_PATHS).map(([name, path]) => [
    path,
    name,
  ])
);

const PAGE_SEO = {
  home: {
    title: "Smart Waste Segregation",
    description:
      "Smart household waste segregation and management system.",
  },
  "user-login": {
    title: "User Login",
    description: "Sign in to your household account.",
  },
  "admin-login": {
    title: "Admin Portal",
    description: "Authorized administrator portal.",
  },
  "worker-login": {
    title: "Worker Login",
    description: "Authorized municipal worker portal.",
  },
  "worker-dashboard": {
    title: "Worker Dashboard",
    description: "Manage household assignments and collections.",
  },
  register: {
    title: "Create Account",
    description: "Register your household.",
  },
  forgot: {
    title: "Forgot Password",
    description: "Request an account recovery link.",
  },
  "reset-password": {
    title: "Reset Password",
    description: "Update your account password.",
  },
  dashboard: {
    title: "Household Dashboard",
    description: "Manage your household waste segregation.",
  },
  guide: {
    title: "Waste Segregation Guide",
    description: "Learn how to segregate household waste.",
  },
  shop: {
    title: "Bin Shop",
    description: "Explore G-Bin and B-Bin products.",
  },
  reports: {
    title: "Reports & Impact",
    description: "View household waste management records.",
  },
  account: {
    title: "My Account",
    description: "Manage your household profile.",
  },
  complaints: {
    title: "Complaints",
    description: "Submit and track household complaints.",
  },
  "privacy-policy": {
    title: "Privacy Policy",
    description: "Learn how household information is handled.",
  },
  "not-found": {
    title: "Page Not Found",
    description: "The requested page could not be found.",
  },
};

const PROTECTED_PAGES = new Set([
  "dashboard",
  "guide",
  "shop",
  "reports",
  "recycling",
  "account",
  "complaints",
]);

const INITIAL_PROFILE = {
  id: "",
  householdId: "",
  fullName: "User",
  email: "",
  phone: "",
  address: "",
  area: "",
  familyMembers: 1,
  householdCode: "",
  gBinStatus: "pending",
  bBinStatus: "pending",
};

const NAV_ITEMS = [
  { id: "recycling", icon: "♻", label: "Dry Waste & Rewards" },
  {
    id: "dashboard",
    icon: "⌂",
    label: "Dashboard",
  },
  {
    id: "guide",
    icon: "♻",
    label: "Segregation Guide",
  },
  {
    id: "shop",
    icon: "▣",
    label: "G-Bin & B-Bin Shop",
  },
  {
    id: "reports",
    icon: "▥",
    label: "Reports",
  },
  {
    id: "complaints",
    icon: "✉",
    label: "Complaints",
  },
  {
    id: "account",
    icon: "◉",
    label: "My Account",
  },
];

const PAGE_TITLES = {
  recycling: "Dry Waste & Rewards",
  dashboard: "Your Dashboard",
  guide: "Waste Segregation Guide",
  shop: "G-Bin & B-Bin Shop",
  reports: "Reports & Impact",
  account: "My Account",
  complaints: "Complaints & Support",
};

const COMPLAINT_CATEGORIES = [
  ["bin_damage", "Damaged Bin"],
  ["missed_collection", "Missed Collection"],
  ["mixed_waste", "Mixed Waste"],
  ["order_issue", "Order Issue"],
  ["worker_issue", "Worker Issue"],
  ["feedback", "Feedback"],
  ["other", "Other"],
];

const binStatusLabel = (status) => {
  if (status === "distributed") {
    return "Distributed";
  }

  if (status === "damaged") {
    return "Needs attention";
  }

  return "Pending distribution";
};

const readable = (value) =>
  String(value || "Not available").replaceAll("_", " ");

const formatDate = (value) => {
  if (!value) return "—";

  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
  });
};

// ==========================================
// PASSWORD FIELD
// ==========================================

function PasswordField({
  id = "login-password",
  name = "password",
  placeholder = "Enter your password",
  autoComplete = "current-password",
  minLength,
}) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="password-field">
      <input
        id={id}
        type={showPassword ? "text" : "password"}
        name={name}
        placeholder={placeholder}
        autoComplete={autoComplete}
        minLength={minLength}
        required
      />

      <button
        type="button"
        className="password-toggle"
        aria-label={
          showPassword ? "Hide password" : "Show password"
        }
        aria-pressed={showPassword}
        onClick={() => setShowPassword((previous) => !previous)}
      >
        {showPassword ? "Hide" : "Show"}
      </button>
    </div>
  );
}

// ==========================================
// COMMON MESSAGE COMPONENT
// ==========================================

function Message({ error, success }) {
  return (
    <>
      {error && (
        <div
          role="alert"
          style={{
            padding: "14px",
            margin: "15px 0",
            borderRadius: "10px",
            background: "#fff0f0",
            color: "#a42c2c",
            border: "1px solid #efcccc",
          }}
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          style={{
            padding: "14px",
            margin: "15px 0",
            borderRadius: "10px",
            background: "#e7f8ec",
            color: "#18703f",
            border: "1px solid #cce8d5",
          }}
        >
          {success}
        </div>
      )}
    </>
  );
}

// ==========================================
// COMPLAINTS COMPONENT
// ==========================================

async function fetchComplaintsData(householdId) {
  const { data, error } = await supabase
    .from("complaints")
    .select("*")
    .eq("household_id", householdId)
    .order("created_at", {
      ascending: false,
    });

  if (error) throw error;

  return data || [];
}

function ComplaintsPage({ householdId }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;

    fetchComplaintsData(householdId)
      .then((rows) => {
        if (!cancelled) setComplaints(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [householdId]);

  const refreshComplaints = async () => {
    setLoading(true);
    setError("");

    try {
      setComplaints(
        await fetchComplaintsData(householdId)
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleComplaint = async (event) => {
    event.preventDefault();

    if (submitting) return;

    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    const category = String(
      form.get("category") || ""
    );

    const subject = String(
      form.get("subject") || ""
    ).trim();

    const description = String(
      form.get("description") || ""
    ).trim();

    if (
      !COMPLAINT_CATEGORIES.some(
        ([value]) => value === category
      )
    ) {
      setError("Select a valid complaint category.");
      return;
    }

    if (
      !subject ||
      subject.length > 150 ||
      !description ||
      description.length > 2000
    ) {
      setError("Enter a valid subject and description.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const { error: insertError } = await supabase
        .from("complaints")
        .insert({
          household_id: householdId,
          category,
          subject,
          description,
        });

      if (insertError) throw insertError;

      formElement.reset();

      setSuccess("Complaint submitted successfully.");

      await refreshComplaints();
    } catch (err) {
      setError(err.message || "Unable to submit complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="content-panel">
      <div className="panel-heading">
        <span className="eyebrow">
          HOUSEHOLD SUPPORT
        </span>

        <h2>Complaints &amp; Feedback</h2>

        <p>
          Report collection problems, damaged bins,
          order issues and other concerns.
        </p>
      </div>

      <Message error={error} success={success} />

      <form
        className="register-grid"
        onSubmit={handleComplaint}
      >
        <div className="form-group full-width">
          <label htmlFor="complaint-category">
            Category
          </label>

          <select
            id="complaint-category"
            name="category"
            required
            defaultValue=""
            style={{
              padding: "14px",
              border: "1px solid #dce6de",
              borderRadius: "12px",
              background: "#fcfefd",
            }}
          >
            <option value="">
              Select complaint category
            </option>

            {COMPLAINT_CATEGORIES.map(
              ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            )}
          </select>
        </div>

        <div className="form-group full-width">
          <label htmlFor="complaint-subject">
            Subject
          </label>

          <input
            id="complaint-subject"
            name="subject"
            maxLength={150}
            placeholder="Enter complaint subject"
            required
          />
        </div>

        <div className="form-group full-width">
          <label htmlFor="complaint-description">
            Description
          </label>

          <textarea
            id="complaint-description"
            name="description"
            rows={5}
            maxLength={2000}
            placeholder="Describe your issue..."
            required
          />
        </div>

        <button
          type="submit"
          className="primary-btn full-width"
          disabled={submitting}
        >
          {submitting
            ? "Submitting..."
            : "Submit Complaint"}
        </button>
      </form>

      <div className="section-heading">
        <div>
          <h2>Complaint History</h2>
          <p>Track your submitted complaints.</p>
        </div>

        <button
          type="button"
          className="text-btn"
          onClick={refreshComplaints}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading ? (
        <p>Loading complaints...</p>
      ) : complaints.length === 0 ? (
        <div className="empty-report">
          <h3>No complaints submitted</h3>
          <p>Your complaints will appear here.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "15px" }}>
          {complaints.map((complaint) => (
            <article
              className="account-field"
              key={complaint.id}
            >
              <span>
                {readable(complaint.category)}
              </span>

              <h3>{complaint.subject}</h3>

              <p>{complaint.description}</p>

              <p>
                Status:{" "}
                <strong>
                  {readable(complaint.status)}
                </strong>
              </p>

              <p className="note">
                Submitted:{" "}
                {formatDate(complaint.created_at)}
              </p>

              {complaint.admin_response && (
                <div
                  style={{
                    background: "#eef7f1",
                    padding: "15px",
                    borderRadius: "10px",
                    marginTop: "12px",
                  }}
                >
                  <strong>Administrator Response</strong>

                  <p>{complaint.admin_response}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// ==========================================
// ACCOUNT COMPONENT
// ==========================================

function AccountPage({ profile, onSaved, onLogout }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const saveProfile = async (event) => {
    event.preventDefault();

    if (saving) return;

    const form = new FormData(event.currentTarget);

    const fullName = String(
      form.get("full_name") || ""
    ).trim();

    const phone = String(
      form.get("phone") || ""
    ).trim();

    const area = String(
      form.get("area") || ""
    ).trim();

    const address = String(
      form.get("address") || ""
    ).trim();

    const familyMembers = Number(
      form.get("family_members")
    );

    if (!validName(fullName)) {
      setError("Full name must contain at least 10 characters, using letters and spaces only.");
      return;
    }
    if (!validPhone(phone)) {
      setError("Mobile number must contain exactly 10 digits.");
      return;
    }
    if (!fullName || !phone || !area || !address) {
      setError("Please fill in all required fields.");
      return;
    }

    if (
      !Number.isInteger(familyMembers) ||
      familyMembers < 1 ||
      familyMembers > 100
    ) {
      setError("Enter a valid family member count.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      if (
        !auth.user ||
        auth.user.id !== profile.id ||
        auth.user.app_metadata?.account_type === "worker"
      ) {
        throw new Error("Invalid household session.");
      }

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          phone,
          area,
          address,
          family_members: familyMembers,
        })
        .eq("id", auth.user.id)
        .select("id")
        .single();

      if (updateError) throw updateError;

      onSaved({
        ...profile,
        fullName,
        phone,
        area,
        address,
        familyMembers,
      });

      setEditing(false);
      setSuccess("Profile updated successfully.");
    } catch (err) {
      setError(err.message || "Unable to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    ["Full Name", profile.fullName],
    ["Email Address", profile.email],
    ["Mobile Number", profile.phone],
    ["Household ID", profile.householdCode],
    ["Area / City", profile.area],
    ["Family Members", profile.familyMembers],
    ["Address", profile.address],
    ["Green Bin Status", binStatusLabel(profile.gBinStatus)],
    ["Blue Bin Status", binStatusLabel(profile.bBinStatus)],
  ];

  return (
    <section className="content-panel">
      <div className="panel-heading">
        <span className="eyebrow">
          YOUR ACCOUNT
        </span>

        <h2>Household Profile</h2>

        <p>
          Review and update your household information.
        </p>
      </div>

      <Message error={error} success={success} />

      {!editing ? (
        <>
          <div className="account-grid">
            {fields.map(([label, value]) => (
              <div
                key={label}
                className={
                  label === "Address"
                    ? "account-field full-width"
                    : "account-field"
                }
              >
                <span>{label}</span>

                <strong>{value || "—"}</strong>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="primary-btn"
            style={{ marginTop: "20px" }}
            onClick={() => {
              setError("");
              setSuccess("");
              setEditing(true);
            }}
          >
            Edit Profile
          </button>
        </>
      ) : (
        <form
          className="register-grid"
          onSubmit={saveProfile}
        >
          <div className="form-group">
            <label htmlFor="edit-name">
              Full Name
            </label>

            <input
              id="edit-name"
              name="full_name"
              defaultValue={profile.fullName}
              minLength={10}
              pattern="[A-Za-z ]{10,}"
              title="At least 10 characters; letters and spaces only"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="edit-phone">
              Mobile Number
            </label>

            <input
              id="edit-phone"
              name="phone"
              type="tel"
              defaultValue={profile.phone}
              inputMode="numeric"
              maxLength={10}
              minLength={10}
              pattern="[0-9]{10}"
              onInput={digitsOnly}
              title="Enter exactly 10 digits"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="edit-area">
              Area / City
            </label>

            <input
              id="edit-area"
              name="area"
              defaultValue={profile.area}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="edit-family">
              Family Members
            </label>

            <input
              id="edit-family"
              name="family_members"
              type="number"
              min={1}
              max={100}
              defaultValue={profile.familyMembers}
              required
            />
          </div>

          <div className="form-group full-width">
            <label htmlFor="edit-address">
              Full Address
            </label>

            <textarea
              id="edit-address"
              name="address"
              rows={4}
              defaultValue={profile.address}
              required
            />
          </div>

          <button
            type="submit"
            className="primary-btn"
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>

          <button
            type="button"
            className="text-btn"
            disabled={saving}
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </form>
      )}

      <div className="section-heading">
        <div>
          <h2>Account Security</h2>
          <p>Manage your current session.</p>
        </div>
      </div>

      <button
        type="button"
        className="logout-btn"
        onClick={onLogout}
        style={{ maxWidth: "220px" }}
      >
        ↪ Log out
      </button>
    </section>
  );
}

// ==========================================
// MAIN APPLICATION
// ==========================================

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const currentPath =
    location.pathname.replace(/\/+$/, "") || "/";

  const page =
    PATH_PAGES[currentPath] || "not-found";

  const protectedPageKey =
    `${location.key}:${page}`;

  const [profile, setProfile] =
    useState(INITIAL_PROFILE);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [verifiedProtectedPage, setVerifiedProtectedPage] =
    useState("");

  const [recoveryReady, setRecoveryReady] =
    useState(false);

  const [recoveryError, setRecoveryError] =
    useState("");

  const setPage = (nextPage) => {
    const nextPath =
      PAGE_PATHS[nextPage] || "/not-found";

    if (location.pathname !== nextPath) {
      navigate(nextPath);
    }
  };

  // ==========================================
  // SEO AND METADATA
  // ==========================================

  useEffect(() => {
    const seo =
      PAGE_SEO[page] || PAGE_SEO["not-found"];

    document.title =
      `${seo.title} | G-Bin & B-Bin`;

    const upsertMeta = (
      selector,
      attribute,
      value,
      content
    ) => {
      let element =
        document.head.querySelector(selector);

      if (!element) {
        element =
          document.createElement("meta");

        element.setAttribute(attribute, value);

        document.head.appendChild(element);
      }

      element.setAttribute("content", content);
    };

    const robots =
      page === "home" ||
      page === "privacy-policy"
        ? "index, follow"
        : "noindex, nofollow";

    upsertMeta(
      'meta[name="description"]',
      "name",
      "description",
      seo.description
    );

    upsertMeta(
      'meta[name="robots"]',
      "name",
      "robots",
      robots
    );

    upsertMeta(
      'meta[property="og:title"]',
      "property",
      "og:title",
      document.title
    );

    upsertMeta(
      'meta[property="og:description"]',
      "property",
      "og:description",
      seo.description
    );
  }, [page]);

  // ==========================================
  // AUTH SESSION EVENTS
  // ==========================================

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event) => {
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryReady(true);
          setRecoveryError("");

          navigate("/reset-password", {
            replace: true,
          });
        }

        if (event === "SIGNED_OUT") {
          setProfile(INITIAL_PROFILE);
          setVerifiedProtectedPage("");
          setRecoveryReady(false);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [navigate]);

  // ==========================================
  // LOAD HOUSEHOLD PROFILE
  // ==========================================

  const loadProfile = useCallback(
    async (user, isCancelled = () => false) => {
      if (
        !user ||
        user.app_metadata?.account_type === "worker"
      ) {
        return false;
      }

      const [
        profileResult,
        householdResult,
        adminResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, full_name, phone, email, address, area, family_members"
          )
          .eq("id", user.id)
          .maybeSingle(),

        supabase
          .from("households")
          .select(
            "id, household_code, g_bin_status, b_bin_status"
          )
          .eq("owner_id", user.id)
          .maybeSingle(),

        supabase.rpc("is_admin"),
      ]);

      if (isCancelled()) return false;

      if (
        profileResult.error ||
        householdResult.error ||
        adminResult.error
      ) {
        throw new Error(
          profileResult.error?.message ||
            householdResult.error?.message ||
            adminResult.error?.message ||
            "Unable to load account details."
        );
      }

      if (
        adminResult.data ||
        !profileResult.data ||
        !householdResult.data
      ) {
        return false;
      }

      const p = profileResult.data;
      const h = householdResult.data;

      setProfile({
        id: user.id,

        householdId: h.id,

        fullName:
          p.full_name ||
          user.user_metadata?.full_name ||
          "User",

        email: p.email || user.email || "",

        phone:
          p.phone ||
          user.user_metadata?.phone ||
          "",

        address: p.address || "",

        area: p.area || "",

        familyMembers: p.family_members || 1,

        householdCode: h.household_code || "",

        gBinStatus: h.g_bin_status || "pending",

        bBinStatus: h.b_bin_status || "pending",
      });

      return true;
    },
    []
  );

  // ==========================================
  // PROTECTED HOUSEHOLD ROUTES
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    if (!PROTECTED_PAGES.has(page)) {
      return;
    }

    const verifyUserSession = async () => {
      try {
        const { data, error } =
          await supabase.auth.getUser();

        if (cancelled) return;

        if (error || !data.user) {
          setProfile(INITIAL_PROFILE);

          navigate("/login", {
            replace: true,
          });

          return;
        }

        const loaded = await loadProfile(
          data.user,
          () => cancelled
        );

        if (cancelled) return;

        if (loaded) {
          setVerifiedProtectedPage(
            protectedPageKey
          );
        } else {
          setProfile(INITIAL_PROFILE);

          navigate("/login", {
            replace: true,
          });
        }
      } catch (error) {
        if (!cancelled) {
          console.error(
            "Session verification failed:",
            error
          );

          setProfile(INITIAL_PROFILE);

          navigate("/login", {
            replace: true,
          });
        }
      }
    };

    verifyUserSession();

    return () => {
      cancelled = true;
    };
  }, [
    page,
    protectedPageKey,
    navigate,
    loadProfile,
  ]);

  // ==========================================
  // USER REGISTRATION
  // ==========================================

  const handleRegister = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const form = new FormData(event.currentTarget);

    const fullName = String(
      form.get("full_name") || ""
    ).trim();

    const phone = String(
      form.get("phone") || ""
    ).trim();

    const email = String(
      form.get("email") || ""
    ).trim();

    const area = String(
      form.get("area") || ""
    ).trim();

    const address = String(
      form.get("address") || ""
    ).trim();

    const familyMembers = Number(
      form.get("family_members")
    );

    const password = String(
      form.get("password") || ""
    );

    const confirmPassword = String(
      form.get("confirm_password") || ""
    );

    if (
      !fullName ||
      !phone ||
      !email ||
      !area ||
      !address
    ) {
      alert("Please fill in all required fields.");
      return;
    }

    if (
      !Number.isInteger(familyMembers) ||
      familyMembers < 1 ||
      familyMembers > 100
    ) {
      alert("Enter a valid number of family members.");
      return;
    }

    if (!validName(fullName)) {
      alert("Full name must contain at least 10 characters, using letters and spaces only.");
      return;
    }
    if (!validPhone(phone)) {
      alert("Mobile number must contain exactly 10 digits.");
      return;
    }
    if (!validPassword(password)) {
      alert("Password must have at least 8 characters, one uppercase letter and one special character.");
      return;
    }

    if (password !== confirmPassword) {
      alert("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { data, error } =
        await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone,
              address,
              area,
              family_members: familyMembers,
            },
          },
        });

      if (error) throw error;

      if (data.session && data.user) {
        const loaded = await loadProfile(data.user);

        if (loaded) {
          setPage("dashboard");

          alert("Registration successful!");
        } else {
          await supabase.auth.signOut();

          alert(
            "Account created, but household access could not be verified. Contact the administrator."
          );

          setPage("user-login");
        }
      } else {
        alert(
          "Registration submitted. Please check your email for confirmation, then log in."
        );

        setPage("user-login");
      }
    } catch (error) {
      alert(
        error.code === "over_email_send_rate_limit" || /email rate limit/i.test(error.message || "")
          ? "Email sending limit reached. Please try again later."
          : error.message || "Registration failed."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================
  // HOUSEHOLD LOGIN
  // ==========================================

  const handleUserLogin = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const form = new FormData(event.currentTarget);

    const email = String(
      form.get("email") || ""
    ).trim();

    const password = String(
      form.get("password") || ""
    );

    if (!email || !password) {
      alert("Please enter your email and password.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (error) throw error;

      if (!data.user) {
        throw new Error("Unable to verify account.");
      }

      if (
        data.user.app_metadata?.account_type === "worker"
      ) {
        await supabase.auth.signOut();

        alert(
          "This is a worker account. Please use the Worker Portal."
        );

        setPage("worker-login");

        return;
      }

      const loaded = await loadProfile(data.user);

      if (!loaded) {
        await supabase.auth.signOut();

        throw new Error(
          "Access denied. A registered household account is required."
        );
      }

      setPage("dashboard");
    } catch (error) {
      alert(
        error.message || "Unable to log in."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================
  // FORGOT PASSWORD
  // ==========================================

  const handleForgotPassword = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const form = new FormData(event.currentTarget);

    const email = String(
      form.get("email") || ""
    ).trim();

    if (!email) {
      alert("Enter your registered email address.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo:
              `${window.location.origin}/reset-password`,
          }
        );

      if (error) throw error;

      alert(
        "If the account is eligible, a password-reset email will be sent."
      );

      setPage("user-login");
    } catch (error) {
      alert(
        error.message || "Password reset failed."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================
  // RESET PASSWORD
  // ==========================================

  const handleResetPassword = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setRecoveryError("");

    if (!recoveryReady) {
      setRecoveryError(
        "Open a valid password recovery link from your email."
      );
      return;
    }

    const form = new FormData(event.currentTarget);

    const password = String(
      form.get("password") || ""
    );

    const confirmPassword = String(
      form.get("confirm_password") || ""
    );

    if (password.length < 12) {
      setRecoveryError(
        "Use a password containing at least 12 characters."
      );
      return;
    }

    if (!validPassword(password)) {
      setRecoveryError("Include at least one uppercase letter and one special character.");
      return;
    }

    if (password !== confirmPassword) {
      setRecoveryError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      if (!auth.user) {
        throw new Error(
          "Recovery session expired. Request a new reset link."
        );
      }

      const { error } =
        await supabase.auth.updateUser({
          password,
        });

      if (error) throw error;

      const { error: logoutError } =
        await supabase.auth.signOut();

      if (logoutError) {
        throw new Error(
          "Password updated, but logout failed. Please log out manually."
        );
      }

      setRecoveryReady(false);

      alert("Password updated successfully.");

      navigate("/", {
        replace: true,
      });
    } catch (error) {
      setRecoveryError(
        error.message || "Unable to update password."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = async () => {
    try {
      const { error } =
        await supabase.auth.signOut();

      if (error) throw error;

      setProfile(INITIAL_PROFILE);
      setVerifiedProtectedPage("");

      navigate("/", {
        replace: true,
      });
    } catch (error) {
      alert(
        error.message || "Unable to log out."
      );
    }
  };

  // ==========================================
  // DASHBOARD CALCULATIONS
  // ==========================================

  const distributedBins = [
    profile.gBinStatus,
    profile.bBinStatus,
  ].filter(
    (status) => status === "distributed"
  ).length;

  const distributionProgress =
    (distributedBins / 2) * 100;

  const needsAttention =
    profile.gBinStatus === "damaged" ||
    profile.bBinStatus === "damaged";

  const firstName =
    profile.fullName.trim().split(/\s+/)[0] ||
    "User";

  const activeNav = NAV_ITEMS.find(
    (item) => item.id === page
  );

  // ==========================================
  // SESSION LOADING
  // ==========================================

  if (
    PROTECTED_PAGES.has(page) &&
    verifiedProtectedPage !== protectedPageKey
  ) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          color: "#173b28",
          background: "#eef7f1",
          fontFamily: "Inter, Arial, sans-serif",
        }}
      >
        Checking your account session...
      </div>
    );
  }

  // ==========================================
  // HOME PAGE
  // ==========================================

  if (page === "home") {
    return (
      <div className="page">
        <div className="auth-shell">
          <section className="brand-section">
            <div className="brand-logo">
              GB
            </div>

            <div className="brand-title">
              G-Bin &amp; B-Bin
            </div>

            <p className="brand-subtitle">
              Smart Waste Segregation and
              Management System
            </p>

            <p className="brand-description">
              A smarter way to segregate waste
              and build cleaner communities.
            </p>
          </section>

          <section className="role-section">
            <span className="eyebrow">
              WELCOME
            </span>

            <h2>Get started</h2>

            <p className="role-text">
              Choose your portal to continue.
            </p>

            <div className="role-cards">
              <button
                type="button"
                className="role-card user-role"
                onClick={() => setPage("user-login")}
              >
                <div className="role-icon">
                  👤
                </div>

                <div className="role-content">
                  <h3>User Portal</h3>

                  <p>
                    Access your household dashboard,
                    shop and account.
                  </p>
                </div>

                <span className="arrow">
                  →
                </span>
              </button>

              <button
                type="button"
                className="role-card admin-role"
                onClick={() => setPage("admin-login")}
              >
                <div className="role-icon">
                  🛡️
                </div>

                <div className="role-content">
                  <h3>Admin Portal</h3>

                  <p>
                    Manage households, workers,
                    orders and bin distribution.
                  </p>
                </div>

                <span className="arrow">
                  →
                </span>
              </button>

              <button
                type="button"
                className="role-card worker-role"
                style={{
                  background:
                    "linear-gradient(135deg, #fffdf6, #f8f4e7)",
                }}
                onClick={() => setPage("worker-login")}
              >
                <div
                  className="role-icon"
                  style={{
                    background: "#f2e8c9",
                  }}
                >
                  👷
                </div>

                <div className="role-content">
                  <h3>Worker Portal</h3>

                  <p>
                    Manage assigned households,
                    attendance and daily waste
                    collection.
                  </p>
                </div>

                <span className="arrow">
                  →
                </span>
              </button>
            </div>

            <p className="security-note">
              🌱 Better segregation.
              A cleaner tomorrow.
            </p>

            <button
              type="button"
              className="forgot-link"
              onClick={() => setPage("privacy-policy")}
            >
              Privacy Policy
            </button>
          </section>
        </div>
      </div>
    );
  }

  // ==========================================
  // ADMIN PORTAL
  // ==========================================

  if (page === "admin-login") {
    return (
      <Admin
        onBack={() => setPage("home")}
      />
    );
  }

  // ==========================================
  // WORKER LOGIN
  // ==========================================

  if (page === "worker-login") {
    return <WorkerLogin />;
  }

  // ==========================================
  // WORKER DASHBOARD
  // ==========================================

  if (page === "worker-dashboard") {
    return <WorkerDashboard />;
  }

  // ==========================================
  // USER LOGIN PAGE
  // ==========================================

  if (page === "user-login") {
    return (
      <div className="page">
        <div className="login-layout">
          <section className="login-brand-panel">
            <button
              type="button"
              className="back-link"
              onClick={() => setPage("home")}
            >
              ← Back to Home
            </button>

            <div className="large-logo">
              GB
            </div>

            <h1>G-Bin &amp; B-Bin</h1>

            <p>
              Smart Waste Segregation
              <br />
              &amp; Management System
            </p>

            <div className="eco-card">
              ♻

              <span>
                Segregate today.
                Build a cleaner tomorrow.
              </span>
            </div>
          </section>

          <section className="login-form-panel">
            <span className="form-badge">
              USER PORTAL
            </span>

            <h2>Welcome Back</h2>

            <p className="form-intro">
              Sign in to your household account.
            </p>

            <form onSubmit={handleUserLogin}>
              <label htmlFor="login-email">
                Email Address
              </label>

              <input
                id="login-email"
                type="email"
                name="email"
                placeholder="Enter your email"
                autoComplete="email"
                required
              />

              <label htmlFor="login-password">
                Password
              </label>

              <PasswordField
                key={location.key}
              />

              <button
                type="button"
                className="forgot-link"
                onClick={() => setPage("forgot")}
              >
                Forgot password?
              </button>

              <button
                className="primary-btn"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? "Signing in..."
                  : "Login →"}
              </button>
            </form>

            <p className="form-footer">
              New to G-Bin &amp; B-Bin?{" "}

              <button
                type="button"
                onClick={() => setPage("register")}
              >
                Create account
              </button>
            </p>
          </section>
        </div>
      </div>
    );
  }

  // ==========================================
  // REGISTRATION PAGE
  // ==========================================

  if (page === "register") {
    return (
      <div className="page">
        <div className="register-layout">
          <button
            type="button"
            className="back-link"
            onClick={() => setPage("user-login")}
          >
            ← Back to Login
          </button>

          <div className="small-logo">
            GB
          </div>

          <span className="form-badge">
            USER REGISTRATION
          </span>

          <h2>Create your account</h2>

          <p className="form-intro">
            Register your household with
            G-Bin &amp; B-Bin.
          </p>

          <form
            className="register-grid"
            onSubmit={handleRegister}
          >
            <div className="form-group">
              <label htmlFor="full-name">
                Full Name
              </label>

              <input
                id="full-name"
                name="full_name"
                placeholder="Enter your full name"
                autoComplete="name"
                minLength={10}
                pattern="[A-Za-z ]{10,}"
                title="At least 10 characters; letters and spaces only"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="phone">
                Mobile Number
              </label>

              <input
                id="phone"
                name="phone"
                type="tel"
                placeholder="Enter 10-digit mobile number"
                inputMode="numeric"
                maxLength={10}
                minLength={10}
                pattern="[0-9]{10}"
                onInput={digitsOnly}
                title="Enter exactly 10 digits without country code"
                autoComplete="tel-national"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="register-email">
                Email Address
              </label>

              <input
                id="register-email"
                name="email"
                type="email"
                placeholder="Enter email address"
                autoComplete="email"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="area">
                Area / City
              </label>

              <input
                id="area"
                name="area"
                placeholder="Enter your area"
                required
              />
            </div>

            <div className="form-group full-width">
              <label htmlFor="address">
                Full Address
              </label>

              <textarea
                id="address"
                name="address"
                rows={3}
                placeholder="Enter complete address"
                autoComplete="street-address"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="family-members">
                Family Members
              </label>

              <input
                id="family-members"
                name="family_members"
                type="number"
                min={1}
                max={100}
                defaultValue={1}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="register-password">
                Password
              </label>

              <input
                id="register-password"
                name="password"
                type="password"
                minLength={8}
                title="At least 8 characters, one uppercase and one special character"
                placeholder="8+ characters, uppercase and special character"
                autoComplete="new-password"
                required
              />
            </div>

            <div className="form-group full-width">
              <label htmlFor="confirm-password">
                Confirm Password
              </label>

              <input
                id="confirm-password"
                name="confirm_password"
                type="password"
                minLength={8}
                placeholder="Confirm your password"
                autoComplete="new-password"
                required
              />
            </div>

            <button
              className="primary-btn full-width"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Creating account..."
                : "Create Account →"}
            </button>
          </form>

          <p className="note">
            Email confirmation may be required.
            Real mobile OTP and Aadhaar verification
            are not enabled yet.
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // FORGOT PASSWORD PAGE
  // ==========================================

  if (page === "forgot") {
    return (
      <div className="page">
        <div className="simple-card">
          <button
            type="button"
            className="back-link"
            onClick={() => setPage("user-login")}
          >
            ← Back to Login
          </button>

          <div className="large-logo">
            GB
          </div>

          <span className="form-badge">
            ACCOUNT RECOVERY
          </span>

          <h2>Reset your password</h2>

          <p className="form-intro">
            Enter your registered email
            to request a reset link.
          </p>

          <form onSubmit={handleForgotPassword}>
            <label htmlFor="recovery-email">
              Email Address
            </label>

            <input
              id="recovery-email"
              type="email"
              name="email"
              placeholder="Registered email"
              autoComplete="email"
              required
            />

            <button
              className="primary-btn"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Sending..."
                : "Send Reset Link →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================
  // RESET PASSWORD PAGE
  // ==========================================

  if (page === "reset-password") {
    return (
      <div className="page">
        <div className="simple-card">
          <button
            type="button"
            className="back-link"
            onClick={() => setPage("forgot")}
          >
            ← Request New Link
          </button>

          <div className="small-logo">
            GB
          </div>

          <span className="form-badge">
            ACCOUNT SECURITY
          </span>

          <h2>Create New Password</h2>

          <p className="form-intro">
            Choose a strong password for your account.
          </p>

          <Message error={recoveryError} />

          {!recoveryReady ? (
            <p className="note">
              A valid recovery session is required.
              Open the password reset link sent
              to your registered email.
            </p>
          ) : (
            <form onSubmit={handleResetPassword}>
              <div className="form-group">
                <label htmlFor="new-password">
                  New Password
                </label>

                <input
                  id="new-password"
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                  required
                />
              </div>

              <div
                className="form-group"
                style={{ marginTop: "15px" }}
              >
                <label htmlFor="new-confirm-password">
                  Confirm Password
                </label>

                <input
                  id="new-confirm-password"
                  name="confirm_password"
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="primary-btn"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? "Updating..."
                  : "Update Password"}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // PRIVACY POLICY
  // ==========================================

  if (page === "privacy-policy") {
    return (
      <div className="page">
        <main
          className="content-panel"
          style={{
            width: "min(900px, 100%)",
            margin: "32px auto",
            lineHeight: 1.7,
          }}
        >
          <button
            type="button"
            className="back-link"
            onClick={() => setPage("home")}
          >
            ← Back to Home
          </button>

          <div className="panel-heading">
            <span className="eyebrow">
              G-BIN &amp; B-BIN
            </span>

            <h2>Privacy Policy</h2>

            <p>
              Draft project privacy notice.
              Review before public launch.
            </p>
          </div>

          <h2>Information we collect</h2>

          <p>
            The application may collect names,
            email addresses, phone numbers,
            household addresses, family-member
            counts, order information, worker
            records, attendance, complaints
            and waste collection records.
            Authentication is handled through
            Supabase.
          </p>

          <br />

          <h2>How information is used</h2>

          <p>
            Information is used to manage household
            accounts, bin distribution, shop orders,
            worker assignments, collection tracking,
            complaints and administrator operations.
          </p>

          <br />

          <h2>Database and access</h2>

          <p>
            The project uses Supabase for authentication
            and application data. Database access is
            controlled by configured access policies.
            These policies must be reviewed and tested
            before production deployment.
          </p>

          <br />

          <h2>Sharing and external services</h2>

          <p>
            Authorized collection workers may access
            household information necessary for their
            assigned collection duties. Administrators
            manage operational records.
          </p>

          <p>
            The current shop demonstration does not
            process real payments. Future payment,
            SMS and verification integrations must
            be disclosed before public use.
          </p>

          <br />

          <h2>Data retention and contact</h2>

          <p>
            The project owner must define a data
            retention and account deletion process
            before public launch. Privacy enquiries
            should be directed to the project team's
            officially published contact details.
          </p>

          <p className="note">
            This is an initial project notice,
            not a legal review.
          </p>
        </main>
      </div>
    );
  }

  // ==========================================
  // HOUSEHOLD DASHBOARD LAYOUT
  // ==========================================

  if (PROTECTED_PAGES.has(page)) {
    return (
      <div className="dashboard-layout">

        {/* SIDEBAR */}

        <aside className="sidebar">
          <div className="sidebar-brand">
            <div className="sidebar-logo">
              GB
            </div>

            <div>
              <strong>
                G-Bin &amp; B-Bin
              </strong>

              <span>
                SMART WASTE SYSTEM
              </span>
            </div>
          </div>

          <div className="sidebar-caption">
            WORKSPACE
          </div>

          <nav
            className="sidebar-nav"
            aria-label="Dashboard navigation"
          >
            {NAV_ITEMS.map((item) => (
              <button
                type="button"
                key={item.id}
                className={
                  page === item.id
                    ? "nav-item active"
                    : "nav-item"
                }
                aria-current={
                  page === item.id
                    ? "page"
                    : undefined
                }
                onClick={() => setPage(item.id)}
              >
                <span
                  className="nav-icon"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>

                {item.label}

                {page === item.id && (
                  <span className="nav-indicator" />
                )}
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-tip">
              <span>🌱</span>

              <strong>
                Small change, big impact
              </strong>

              <p>
                Separate waste at the source
                to support recovery.
              </p>
            </div>

            <button
              type="button"
              className="logout-btn"
              onClick={handleLogout}
            >
              ↪ Log out
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT */}

        <main className="dashboard-main">

          {/* TOPBAR */}

          <header className="topbar">
            <div>
              <div className="breadcrumb">
                Workspace / {activeNav?.label}
              </div>

              <h1>{PAGE_TITLES[page]}</h1>
            </div>

            <div className="topbar-user">
              <div className="user-avatar">
                {firstName.charAt(0).toUpperCase()}
              </div>

              <div>
                <strong>{profile.fullName}</strong>

                <span>Household member</span>
              </div>
            </div>
          </header>

          <div className="dashboard-content">

            {/* DASHBOARD HOME */}

            {page === "dashboard" && (
              <>
                <section className="welcome-banner">
                  <div className="welcome-copy">
                    <span className="banner-tag">
                      YOUR GREEN JOURNEY
                    </span>

                    <h2>Hello, {firstName}! 🌿</h2>

                    <p>
                      Better waste segregation starts
                      at home. Keep wet waste and dry
                      recyclable materials separate.
                      Together, we can build a cleaner
                      and greener community.
                    </p>

                    <button
                      type="button"
                      className="banner-btn"
                      onClick={() => setPage("guide")}
                    >
                      Explore segregation guide →
                    </button>
                  </div>

                  <div
                    className="banner-art"
                    aria-hidden="true"
                  >
                    <div className="art-circle">
                      <span>♻</span>
                    </div>

                    <div className="art-leaf leaf-one">
                      🌿
                    </div>

                    <div className="art-leaf leaf-two">
                      🍃
                    </div>
                  </div>
                </section>

                {/* HOUSEHOLD OVERVIEW */}

                <div className="section-heading">
                  <div>
                    <h2>Household overview</h2>

                    <p>
                      Your registered household information.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => setPage("account")}
                  >
                    View account →
                  </button>
                </div>

                <section className="overview-grid">
                  <article className="overview-card">
                    <div className="overview-icon">
                      ⌂
                    </div>

                    <span className="card-label">
                      HOUSEHOLD ID
                    </span>

                    <h3>
                      {profile.householdCode ||
                        "Not assigned"}
                    </h3>

                    <p>
                      {profile.area ||
                        "Your unique household code"}
                    </p>
                  </article>

                  <article className="overview-card">
                    <div className="overview-icon green-icon">
                      ♧
                    </div>

                    <span className="card-label">
                      GREEN BIN
                    </span>

                    <h3>
                      {binStatusLabel(profile.gBinStatus)}
                    </h3>

                    <p>Biodegradable waste</p>
                  </article>

                  <article className="overview-card">
                    <div className="overview-icon blue-icon">
                      ♧
                    </div>

                    <span className="card-label">
                      BLUE BIN
                    </span>

                    <h3>
                      {binStatusLabel(profile.bBinStatus)}
                    </h3>

                    <p>Dry recyclable waste</p>
                  </article>
                </section>

                {/* DISTRIBUTION PROGRESS */}

                <section className="distribution-panel">
                  <div className="distribution-header">
                    <div>
                      <span className="eyebrow">
                        HOUSEHOLD PROGRESS
                      </span>

                      <h2>Bin Distribution Progress</h2>

                      <p>
                        Track your household bin
                        distribution status.
                      </p>
                    </div>

                    <div className="distribution-percentage">
                      {distributionProgress}%
                    </div>
                  </div>

                  <div
                    className="distribution-track"
                    role="progressbar"
                    aria-label="Bin distribution progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={distributionProgress}
                  >
                    <div
                      className="distribution-fill"
                      style={{
                        width: `${distributionProgress}%`,
                      }}
                    />
                  </div>

                  <div className="distribution-footer">
                    <span>
                      {distributedBins} of 2 bins
                      currently marked distributed
                    </span>

                    <strong>
                      {needsAttention
                        ? "Needs attention"
                        : distributedBins === 2
                        ? "Distribution complete"
                        : "Distribution pending"}
                    </strong>
                  </div>

                  {needsAttention && (
                    <p
                      className="note"
                      style={{ color: "#a45e19" }}
                    >
                      One or more bins need attention.
                      Contact the project administrator
                      or submit a complaint.
                    </p>
                  )}
                </section>

                {/* KNOW YOUR BINS */}

                <div className="section-heading">
                  <div>
                    <h2>Know your bins</h2>

                    <p>
                      Use the right bin for proper segregation.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => setPage("guide")}
                  >
                    Full guide →
                  </button>
                </div>

                <section className="bin-grid">
                  <article className="bin-card green-bin-card">
                    <div
                      className="bin-illustration"
                      aria-hidden="true"
                    >
                      <div className="bin-lid" />

                      <div className="bin-body">
                        G
                      </div>
                    </div>

                    <div className="bin-details">
                      <span className="bin-label">
                        BIODEGRADABLE
                      </span>

                      <h3>G-Bin</h3>

                      <p>
                        Fruit and vegetable peels,
                        suitable food scraps and
                        locally accepted organic waste.
                      </p>

                      <button
                        type="button"
                        onClick={() => setPage("guide")}
                      >
                        What goes inside? →
                      </button>
                    </div>
                  </article>

                  <article className="bin-card blue-bin-card">
                    <div
                      className="bin-illustration blue-bin-illustration"
                      aria-hidden="true"
                    >
                      <div className="bin-lid" />

                      <div className="bin-body">
                        B
                      </div>
                    </div>

                    <div className="bin-details">
                      <span className="bin-label">
                        DRY RECYCLABLES
                      </span>

                      <h3>B-Bin</h3>

                      <p>
                        Clean paper, accepted plastic
                        packaging, metal cans and
                        other accepted recyclables.
                      </p>

                      <button
                        type="button"
                        onClick={() => setPage("guide")}
                      >
                        What goes inside? →
                      </button>
                    </div>
                  </article>
                </section>

                {/* COLLECTION INFORMATION */}

                <div className="regular-collection-note">
                  <span>🚛</span>

                  <p>
                    <strong>
                      Regular household collection
                    </strong>

                    <br />

                    Follow your local waste collection
                    service schedule and instructions.
                    Keep wet and dry waste separate
                    before handing it over.
                  </p>
                </div>

                {/* QUICK ACTIONS */}

                <div className="section-heading">
                  <div>
                    <h2>Quick actions</h2>

                    <p>
                      Access important features from one place.
                    </p>
                  </div>
                </div>

                <section className="bottom-shortcuts">
                  {[
                    [
                      "shop",
                      "🛍️",
                      "Explore the shop",
                      "View bins and combo options",
                    ],
                    [
                      "reports",
                      "📊",
                      "Reports & impact",
                      "View household progress",
                    ],
                    [
                      "guide",
                      "♻️",
                      "Segregation guide",
                      "Learn proper waste separation",
                    ],
                    [
                      "complaints",
                      "✉️",
                      "Complaints",
                      "Report collection and bin issues",
                    ],
                    [
                      "account",
                      "👤",
                      "My account",
                      "Manage your household profile",
                    ],
                  ].map(
                    ([id, icon, title, description]) => (
                      <button
                        type="button"
                        key={id}
                        onClick={() => setPage(id)}
                      >
                        <span>{icon}</span>

                        <div>
                          <strong>{title}</strong>

                          <small>{description}</small>
                        </div>

                        <span className="shortcut-arrow">
                          →
                        </span>
                      </button>
                    )
                  )}
                </section>
              </>
            )}

            {/* SEGREGATION GUIDE */}

            {page === "guide" && (
              <section className="content-panel">
                <div className="panel-heading">
                  <span className="eyebrow">
                    SEGREGATE AT SOURCE
                  </span>

                  <h2>
                    Know what goes into each bin
                  </h2>

                  <p>
                    Follow guidance provided by your
                    local waste collection service.
                  </p>
                </div>

                <div className="guide-grid">
                  <article className="guide-card green-guide">
                    <div className="guide-icon">
                      🌿
                    </div>

                    <h3>G-Bin — Biodegradable</h3>

                    <p className="guide-subtitle">
                      Suitable organic waste
                    </p>

                    <ul>
                      <li>Fruit and vegetable peels</li>
                      <li>Suitable food scraps</li>
                      <li>Tea leaves and coffee grounds</li>
                      <li>
                        Other locally accepted organic waste
                      </li>
                    </ul>

                    <div className="guide-tip">
                      Keep plastic packaging and unsuitable
                      materials out of organic waste.
                    </div>
                  </article>

                  <article className="guide-card blue-guide">
                    <div className="guide-icon">
                      ♻️
                    </div>

                    <h3>B-Bin — Dry recyclables</h3>

                    <p className="guide-subtitle">
                      Clean accepted materials
                    </p>

                    <ul>
                      <li>Clean paper and cardboard</li>
                      <li>Accepted plastic containers</li>
                      <li>Metal cans and containers</li>
                      <li>
                        Other locally accepted recyclables
                      </li>
                    </ul>

                    <div className="guide-tip">
                      Keep recyclable items dry
                      and reasonably clean.
                    </div>
                  </article>
                </div>

                <div className="warning-note">
                  <strong>
                    Special waste needs separate handling.
                  </strong>

                  <p>
                    Batteries, e-waste, sanitary waste,
                    broken glass and household hazardous
                    waste require safe handling according
                    to local collection instructions.
                  </p>
                </div>

                <div className="section-heading">
                  <div>
                    <h2>Simple daily habits</h2>

                    <p>
                      Make segregation part of your daily routine.
                    </p>
                  </div>
                </div>

                <div className="guide-grid">
                  {[
                    [
                      "01. Separate at the source",
                      "Avoid mixing food waste with recyclable materials.",
                    ],
                    [
                      "02. Keep dry waste clean",
                      "Empty suitable recyclable containers before disposal.",
                    ],
                    [
                      "03. Maintain your bins",
                      "Keep bins clean and report damage to the project team.",
                    ],
                    [
                      "04. Follow collection instructions",
                      "Hand over waste according to the local collection process.",
                    ],
                  ].map(([title, description]) => (
                    <article
                      className="account-field"
                      key={title}
                    >
                      <strong>{title}</strong>

                      <p className="note">
                        {description}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* SHOP */}

            {page === "shop" && <Shop />}

            {/* REPORTS */}

                        {/* REPORTS */}

            {page === "recycling" && <Recycling role="household" />}
            {page === "reports" && (
              <HouseholdReports
                key={profile.householdId}
                householdId={profile.householdId}
                distributedBins={distributedBins}
                familyMembers={profile.familyMembers}
              />
            )}

            {/* COMPLAINTS */}

            {page === "complaints" && (
              <ComplaintsPage
                key={profile.householdId}
                householdId={profile.householdId}
              />
            )}

            {/* MY ACCOUNT */}

            {page === "account" && (
              <AccountPage
                key={profile.id}
                profile={profile}
                onSaved={setProfile}
                onLogout={handleLogout}
              />
            )}
          </div>
        </main>
      </div>
    );
  }

  // ==========================================
  // CUSTOM 404 PAGE
  // ==========================================

  return (
    <div className="page">
      <main
        className="simple-card"
        style={{
          width: "min(560px, 100%)",
          textAlign: "center",
        }}
      >
        <div
          className="large-logo"
          style={{
            margin: "0 auto 24px",
          }}
        >
          GB
        </div>

        <span className="eyebrow">
          ERROR 404
        </span>

        <h1
          style={{
            color: "#173b28",
            marginBottom: "12px",
          }}
        >
          Page not found
        </h1>

        <p className="form-intro">
          The page you are trying to open
          does not exist or may have moved.
        </p>

        <button
          type="button"
          className="primary-btn"
          onClick={() => setPage("home")}
        >
          Back to Home
        </button>
      </main>
    </div>
  );
}

export default App;