import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff, LoaderCircle, UserPlus } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { createStaff } from "../services/staffService";
import { getActiveBranches } from "../services/branchService";
import { getCreatableStaffRoles } from "../utils/permissions";
import "./StaffManagementPage.css";

const ROLE_LABELS = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  BRANCH_MANAGER: "Branch Manager",
  STAFF: "Staff",
};

const FORM_FIELDS = new Set([
  "username",
  "password",
  "role",
  "email",
  "first_name",
  "last_name",
  "branch",
]);

function collectMessages(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectMessages);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectMessages);
  }
  return [];
}

function getCreateErrors(error) {
  const status = error.response?.status;
  if (status === 401) {
    return {
      fields: {},
      general: ["Your session has expired. Sign in again to create an account."],
    };
  }
  if (status === 403) {
    return {
      fields: {},
      general: ["Your account is not allowed to create staff accounts."],
    };
  }

  const data = error.response?.data;
  const fields = {};
  const general = [];
  if (data && typeof data === "object" && !Array.isArray(data)) {
    for (const [key, value] of Object.entries(data)) {
      const messages = collectMessages(value);
      if (FORM_FIELDS.has(key)) fields[key] = messages.join(" ");
      else general.push(...messages);
    }
  }

  if (!Object.keys(fields).length && !general.length) {
    general.push("We couldn't create the account. Check the details and try again.");
  }
  return { fields, general };
}

function FieldError({ id, message }) {
  return message ? <p className="staff-form-field-error" id={id}>{message}</p> : null;
}

export default function StaffCreatePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const allowedRoles = getCreatableStaffRoles(user);
  const isBranchManager = user.role === "BRANCH_MANAGER";
  const [form, setForm] = useState({
    username: "",
    password: "",
    first_name: "",
    last_name: "",
    email: "",
    role: "STAFF",
    branch: "",
  });
  const [branches, setBranches] = useState([]);
  const [isLoadingBranches, setIsLoadingBranches] = useState(false);
  const [branchesLoaded, setBranchesLoaded] = useState(false);
  const [branchError, setBranchError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [generalErrors, setGeneralErrors] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [createdWithoutId, setCreatedWithoutId] = useState(false);
  const isMountedRef = useRef(false);
  const branchLoadStartedRef = useRef(false);
  const submitLockRef = useRef(false);

  const loadBranches = useCallback(async () => {
    setIsLoadingBranches(true);
    setBranchError("");
    try {
      const activeBranches = await getActiveBranches();
      if (!isMountedRef.current) return;
      setBranches(activeBranches);
      setBranchesLoaded(true);
    } catch {
      if (!isMountedRef.current) return;
      setBranchError("Active branches couldn't be loaded. Retry or continue without a branch if it is optional.");
    } finally {
      if (isMountedRef.current) setIsLoadingBranches(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    if (!isBranchManager && !branchLoadStartedRef.current) {
      branchLoadStartedRef.current = true;
      void loadBranches();
    }
    return () => {
      isMountedRef.current = false;
    };
  }, [isBranchManager, loadBranches]);

  const branchRequired = form.role === "BRANCH_MANAGER";
  const roleErrorId = "staff-role-error";
  const branchErrorId = "staff-branch-error";

  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    setGeneralErrors([]);
  }

  function validateForm() {
    const errors = {};
    if (!form.username.trim()) errors.username = "Enter a username.";
    if (!form.password) errors.password = "Enter a temporary password.";
    if (!allowedRoles.includes(form.role)) errors.role = "Choose a role you are allowed to create.";

    if (branchRequired) {
      if (!branchesLoaded || branchError) {
        errors.branch = "Load active branches before creating a Branch Manager account.";
      } else if (branches.length === 0) {
        errors.branch = "No active branches are available for a Branch Manager account.";
      } else if (!form.branch) {
        errors.branch = "Choose an active branch for this Branch Manager.";
      }
    }

    setFieldErrors(errors);
    setGeneralErrors([]);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitLockRef.current || createdWithoutId || !validateForm()) return;

    submitLockRef.current = true;
    setIsSubmitting(true);
    const payload = {
      username: form.username.trim(),
      password: form.password,
      role: form.role,
    };
    if (form.email.trim()) payload.email = form.email.trim();
    if (form.first_name.trim()) payload.first_name = form.first_name.trim();
    if (form.last_name.trim()) payload.last_name = form.last_name.trim();
    if (!isBranchManager && form.branch) payload.branch = Number(form.branch);

    try {
      const created = await createStaff(payload);
      const createdId = Number(created?.id);
      if (Number.isSafeInteger(createdId) && createdId > 0) {
        navigate(`/dashboard/staff/${encodeURIComponent(createdId)}`, {
          replace: true,
          state: { successMessage: "Staff account created successfully." },
        });
      } else {
        setSuccessMessage("Staff account created successfully. Return to the directory to view it.");
        setCreatedWithoutId(true);
        setForm((current) => ({ ...current, password: "" }));
      }
    } catch (error) {
      const normalized = getCreateErrors(error);
      setFieldErrors(normalized.fields);
      setGeneralErrors(normalized.general);
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) setIsSubmitting(false);
    }
  }

  return (
    <section className="staff-form-page" aria-labelledby="staff-create-title">
      <Link className="staff-form-back-link" to="/dashboard/staff">
        <ArrowLeft size={16} aria-hidden="true" /> Back to Staff Management
      </Link>

      <header className="staff-form-page-heading">
        <span className="dashboard-eyebrow">PEOPLE &amp; ACCESS</span>
        <h1 id="staff-create-title">Add Staff Member</h1>
        <p>Create a staff account for the Zan Phones workspace.</p>
      </header>

      {generalErrors.length > 0 && (
        <div className="staff-form-alert is-error" role="alert">
          <strong>We couldn’t create this account.</strong>
          <ul>{generalErrors.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}</ul>
        </div>
      )}
      {successMessage && (
        <div className="staff-form-alert is-success" role="status">
          <strong>{successMessage}</strong>
          <Link to="/dashboard/staff">Return to directory</Link>
        </div>
      )}

      {!isBranchManager && branchError && (
        <div className="staff-branch-load-alert" role="status">
          <span>{branchError}</span>
          <button type="button" onClick={() => void loadBranches()} disabled={isLoadingBranches}>
            {isLoadingBranches ? "Loading…" : "Retry"}
          </button>
        </div>
      )}

      <form className="staff-create-form" onSubmit={handleSubmit} noValidate>
        <div className="staff-form-section-heading">
          <span className="staff-form-section-icon"><UserPlus size={18} aria-hidden="true" /></span>
          <div>
            <h2>Account information</h2>
            <p>Fields marked required must be completed.</p>
          </div>
        </div>

        <div className="staff-form-grid">
          <div className="staff-form-field">
            <label htmlFor="staff-create-username">Username <span aria-hidden="true">*</span></label>
            <input
              autoComplete="username"
              id="staff-create-username"
              name="username"
              value={form.username}
              onChange={(event) => updateField("username", event.target.value)}
              required
              aria-invalid={Boolean(fieldErrors.username)}
              aria-describedby={fieldErrors.username ? "staff-username-error" : undefined}
              disabled={createdWithoutId}
            />
            <FieldError id="staff-username-error" message={fieldErrors.username} />
          </div>

          <div className="staff-form-field">
            <label htmlFor="staff-create-password">Temporary password <span aria-hidden="true">*</span></label>
            <div className="staff-password-input">
              <input
                autoComplete="new-password"
                id="staff-create-password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(event) => updateField("password", event.target.value)}
                required
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "staff-password-error" : undefined}
                disabled={createdWithoutId}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide temporary password" : "Show temporary password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}
                disabled={createdWithoutId}
              >
                {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </div>
            <FieldError id="staff-password-error" message={fieldErrors.password} />
            <small className="staff-form-help">Password strength and policy are checked by the server.</small>
          </div>

          <div className="staff-form-field">
            <label htmlFor="staff-create-first-name">First name <span>(optional)</span></label>
            <input
              autoComplete="given-name"
              id="staff-create-first-name"
              name="first_name"
              value={form.first_name}
              onChange={(event) => updateField("first_name", event.target.value)}
              aria-invalid={Boolean(fieldErrors.first_name)}
              aria-describedby={fieldErrors.first_name ? "staff-first-name-error" : undefined}
              disabled={createdWithoutId}
            />
            <FieldError id="staff-first-name-error" message={fieldErrors.first_name} />
          </div>

          <div className="staff-form-field">
            <label htmlFor="staff-create-last-name">Last name <span>(optional)</span></label>
            <input
              autoComplete="family-name"
              id="staff-create-last-name"
              name="last_name"
              value={form.last_name}
              onChange={(event) => updateField("last_name", event.target.value)}
              aria-invalid={Boolean(fieldErrors.last_name)}
              aria-describedby={fieldErrors.last_name ? "staff-last-name-error" : undefined}
              disabled={createdWithoutId}
            />
            <FieldError id="staff-last-name-error" message={fieldErrors.last_name} />
          </div>

          <div className="staff-form-field">
            <label htmlFor="staff-create-email">Email <span>(optional)</span></label>
            <input
              autoComplete="email"
              id="staff-create-email"
              name="email"
              type="email"
              value={form.email}
              onChange={(event) => updateField("email", event.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "staff-email-error" : undefined}
              disabled={createdWithoutId}
            />
            <FieldError id="staff-email-error" message={fieldErrors.email} />
          </div>

          <div className="staff-form-field">
            {isBranchManager ? (
              <>
                <span className="staff-form-static-label">Application role <span aria-hidden="true">*</span></span>
                <div className="staff-form-static-value">
                  <strong>Staff</strong>
                  <small>
                    {user.branch_name
                      ? `New accounts are assigned to ${user.branch_name}.`
                      : "New accounts are assigned to your branch."}
                  </small>
                </div>
              </>
            ) : (
              <>
                <label htmlFor="staff-create-role">Application role <span aria-hidden="true">*</span></label>
                <select
                  id="staff-create-role"
                  name="role"
                  value={form.role}
                  onChange={(event) => {
                    updateField("role", event.target.value);
                    setFieldErrors((current) => ({ ...current, branch: undefined }));
                  }}
                  required
                  aria-invalid={Boolean(fieldErrors.role)}
                  aria-describedby={fieldErrors.role ? roleErrorId : undefined}
                  disabled={createdWithoutId}
                >
                  {allowedRoles.map((role) => (
                    <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                  ))}
                </select>
              </>
            )}
            <FieldError id={roleErrorId} message={fieldErrors.role} />
          </div>

          {!isBranchManager && (
            <div className="staff-form-field">
              <label htmlFor="staff-create-branch">
                Branch <span>{branchRequired ? "*" : "(optional)"}</span>
              </label>
              <select
                id="staff-create-branch"
                name="branch"
                value={form.branch}
                onChange={(event) => updateField("branch", event.target.value)}
                required={branchRequired}
                aria-invalid={Boolean(fieldErrors.branch)}
                aria-describedby={fieldErrors.branch ? branchErrorId : undefined}
                disabled={isLoadingBranches || branches.length === 0 || createdWithoutId}
              >
                <option value="">
                  {isLoadingBranches
                    ? "Loading active branches…"
                    : branches.length
                      ? branchRequired ? "Select a branch" : "No branch assignment"
                      : "No active branches available"}
                </option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
              <FieldError id={branchErrorId} message={fieldErrors.branch} />
              {!fieldErrors.branch && (
                <small className="staff-form-help">
                  {branchRequired
                    ? "A Branch Manager must be assigned to an active branch."
                    : "Branch assignment is optional for this role."}
                </small>
              )}
            </div>
          )}
        </div>

        {!isBranchManager && branchesLoaded && branches.length === 0 && (
          <p className="staff-form-inline-note">No active branches were returned. You can create roles that do not require a branch.</p>
        )}

        <footer className="staff-form-actions">
          <Link className="staff-form-cancel" to="/dashboard/staff">Cancel</Link>
          <button
            className="staff-form-submit"
            type="submit"
            disabled={isSubmitting || createdWithoutId || (branchRequired && isLoadingBranches)}
          >
            {isSubmitting ? (
              <><LoaderCircle className="staff-form-spinner" size={17} aria-hidden="true" /> Creating account…</>
            ) : (
              "Create Staff Account"
            )}
          </button>
        </footer>
      </form>
    </section>
  );
}
