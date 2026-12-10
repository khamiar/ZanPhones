import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw, Search, UsersRound, X } from "lucide-react";
import { Link } from "react-router-dom";

import { getStaff } from "../services/staffService";
import { useAuth } from "../context/AuthContext";
import { canCreateStaff } from "../utils/permissions";
import {
  ALL_STAFF_FILTER,
  UNASSIGNED_BRANCH_FILTER,
  filterStaff,
  getStaffBranchOptions,
} from "../utils/staffDirectory";
import "./StaffManagementPage.css";

const ROLE_OPTIONS = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "ADMIN", label: "Admin" },
  { value: "BRANCH_MANAGER", label: "Branch Manager" },
  { value: "STAFF", label: "Staff" },
];

const INITIAL_FILTERS = {
  search: "",
  role: ALL_STAFF_FILTER,
  branch: ALL_STAFF_FILTER,
  status: ALL_STAFF_FILTER,
};

function getLoadError(error) {
  if (error.response?.status === 401) {
    return "Your session has expired. Sign in again to view staff accounts.";
  }
  if (error.response?.status === 403) {
    return "Your account is not allowed to view staff accounts.";
  }
  if (error instanceof TypeError) {
    return "The staff directory returned an unexpected response. Please retry.";
  }
  return "We couldn't load staff accounts. Check your connection and try again.";
}

function formatRole(role) {
  return ROLE_OPTIONS.find((option) => option.value === role)?.label || "Staff";
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function StaffSkeleton() {
  return (
    <div className="staff-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">Loading staff directory…</span>
      <div className="staff-directory-table-wrap staff-skeleton-desktop" aria-hidden="true">
        <table className="staff-directory-table">
          <thead>
            <tr>
              {Array.from({ length: 7 }, (_, index) => (
                <th key={index}><span className="skeleton staff-skeleton-heading" /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }, (_, row) => (
              <tr key={row}>
                {Array.from({ length: 7 }, (_, column) => (
                  <td key={column}>
                    <span className={`skeleton staff-skeleton-cell staff-skeleton-cell-${column}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="staff-skeleton-mobile" aria-hidden="true">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="staff-mobile-card staff-mobile-skeleton-card" key={index}>
            <span className="skeleton staff-skeleton-heading" />
            <span className="skeleton staff-skeleton-cell" />
            <span className="skeleton staff-skeleton-cell staff-skeleton-cell-short" />
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ active }) {
  return (
    <span className={`staff-status-badge ${active ? "is-active" : "is-inactive"}`}>
      <span className="staff-status-dot" aria-hidden="true" />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

function RoleBadge({ role }) {
  const className = role?.toLowerCase().replaceAll("_", "-") || "unknown";
  return <span className={`staff-role-badge role-${className}`}>{formatRole(role)}</span>;
}

function StaffRows({ staff }) {
  return staff.map((member) => (
    <tr key={member.id}>
      <td className="staff-username">
        <Link className="staff-details-link" to={`/dashboard/staff/${member.id}`}>
          {member.username || "—"}
        </Link>
      </td>
      <td>{member.full_name || "—"}</td>
      <td className="staff-email">{member.email || "—"}</td>
      <td><RoleBadge role={member.role} /></td>
      <td>{member.branch_name || "Unassigned"}</td>
      <td><StatusBadge active={member.is_active} /></td>
      <td>{formatDate(member.date_joined)}</td>
    </tr>
  ));
}

function StaffCards({ staff }) {
  return (
    <ul className="staff-mobile-list">
      {staff.map((member) => (
        <li key={member.id}>
          <article className="staff-mobile-card">
            <header className="staff-mobile-card-header">
              <div className="staff-mobile-identity">
                <span className="staff-mobile-avatar" aria-hidden="true">
                  {(member.full_name || member.username || "S").charAt(0).toUpperCase()}
                </span>
                <div>
                  <h2>{member.full_name || member.username || "Unnamed staff"}</h2>
                  <p>{member.username ? `@${member.username}` : "—"}</p>
                </div>
              </div>
              <div className="staff-mobile-card-actions">
                <StatusBadge active={member.is_active} />
                <Link className="staff-mobile-details-link" to={`/dashboard/staff/${member.id}`}>
                  View details
                </Link>
              </div>
            </header>
            <dl className="staff-mobile-details">
              <div><dt>Email</dt><dd>{member.email || "—"}</dd></div>
              <div><dt>Role</dt><dd><RoleBadge role={member.role} /></dd></div>
              <div><dt>Branch</dt><dd>{member.branch_name || "Unassigned"}</dd></div>
              <div><dt>Date joined</dt><dd>{formatDate(member.date_joined)}</dd></div>
            </dl>
          </article>
        </li>
      ))}
    </ul>
  );
}

export default function StaffManagementPage() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");
  const isMountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const didInitialLoadRef = useRef(false);

  const loadStaff = useCallback(async ({ refresh = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError("");

    try {
      const records = await getStaff();
      if (!Array.isArray(records)) {
        throw new TypeError("Staff directory response must be an array.");
      }
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setStaff(records);
    } catch (requestError) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setError(getLoadError(requestError));
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    if (!didInitialLoadRef.current) {
      didInitialLoadRef.current = true;
      void loadStaff();
    }

    return () => {
      isMountedRef.current = false;
    };
  }, [loadStaff]);

  const branches = useMemo(() => getStaffBranchOptions(staff), [staff]);
  const filteredStaff = useMemo(
    () => filterStaff(staff, filters),
    [staff, filters],
  );
  const hasActiveFilters = Object.entries(filters).some(
    ([key, value]) => value !== (key === "search" ? "" : ALL_STAFF_FILTER),
  );

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
  }

  function clearFilters() {
    setFilters(INITIAL_FILTERS);
  }

  function handleRefresh() {
    void loadStaff({ refresh: true });
  }

  return (
    <section className="staff-directory-page" aria-labelledby="staff-directory-title">
      <header className="staff-directory-header">
        <div className="staff-directory-heading">
          <span className="dashboard-eyebrow">PEOPLE &amp; ACCESS</span>
          <h1 id="staff-directory-title">Staff Management</h1>
          <p>View staff accounts and branch assignments.</p>
        </div>
        <div className="staff-directory-header-actions">
          <div className="staff-total-card" aria-live="polite">
            <span className="staff-total-icon"><UsersRound size={18} aria-hidden="true" /></span>
            <span>
              <strong>
                {staff.length === 0 && (isLoading || error) ? "—" : staff.length}
              </strong>
              <small>Total staff</small>
            </span>
          </div>
          <button
            className="staff-refresh-button"
            type="button"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing}
            aria-label="Refresh staff directory"
          >
            <RefreshCw size={16} aria-hidden="true" className={isRefreshing ? "is-spinning" : ""} />
            {isRefreshing ? "Refreshing…" : "Refresh"}
          </button>
          {canCreateStaff(user) && (
            <Link className="staff-add-button" to="/dashboard/staff/new">
              Add Staff Member
            </Link>
          )}
        </div>
      </header>

      {error && (
        <div className="staff-directory-alert" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
          {staff.length === 0 && !isLoading && (
            <button className="staff-alert-retry" type="button" onClick={() => void loadStaff()}>
              Try again
            </button>
          )}
        </div>
      )}

      {isLoading && staff.length === 0 ? (
        <StaffSkeleton />
      ) : staff.length === 0 && !error ? (
        <div className="staff-directory-empty" role="status">
          <span className="staff-empty-icon"><UsersRound size={22} aria-hidden="true" /></span>
          <h2>No staff accounts found</h2>
          <p>There are no staff accounts in the directory yet.</p>
        </div>
      ) : staff.length > 0 ? (
        <>
          <div className="staff-directory-toolbar">
            <div className="staff-search-field">
              <Search size={17} aria-hidden="true" />
              <label className="visually-hidden" htmlFor="staff-search">Search staff</label>
              <input
                id="staff-search"
                type="search"
                value={filters.search}
                onChange={(event) => updateFilter("search", event.target.value)}
                placeholder="Search username, name, or email"
                autoComplete="off"
              />
              {filters.search && (
                <button type="button" onClick={() => updateFilter("search", "")} aria-label="Clear search">
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="staff-filter-field">
              <label htmlFor="staff-role-filter">Role</label>
              <select id="staff-role-filter" value={filters.role} onChange={(event) => updateFilter("role", event.target.value)}>
                <option value={ALL_STAFF_FILTER}>All roles</option>
                {ROLE_OPTIONS.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
              </select>
            </div>

            <div className="staff-filter-field">
              <label htmlFor="staff-branch-filter">Branch</label>
              <select id="staff-branch-filter" value={filters.branch} onChange={(event) => updateFilter("branch", event.target.value)}>
                <option value={ALL_STAFF_FILTER}>All branches</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.id === UNASSIGNED_BRANCH_FILTER ? "Unassigned" : branch.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="staff-filter-field">
              <label htmlFor="staff-status-filter">Account status</label>
              <select id="staff-status-filter" value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                <option value={ALL_STAFF_FILTER}>All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button className="staff-clear-filters" type="button" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>

          <div className="staff-directory-results" aria-live="polite">
            Showing <strong>{filteredStaff.length}</strong> of <strong>{staff.length}</strong> staff accounts
          </div>

          {filteredStaff.length === 0 ? (
            <div className="staff-directory-empty staff-search-empty" role="status">
              <h2>No matching staff</h2>
              <p>Try changing your search or filters.</p>
              <button className="staff-clear-filters-button" type="button" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="staff-directory-table-wrap">
                <table className="staff-directory-table">
                  <caption className="visually-hidden">Staff accounts and their roles, branches, and status</caption>
                  <thead>
                    <tr>
                      <th scope="col">Username</th>
                      <th scope="col">Full name</th>
                      <th scope="col">Email</th>
                      <th scope="col">Application role</th>
                      <th scope="col">Branch</th>
                      <th scope="col">Status</th>
                      <th scope="col">Date joined</th>
                    </tr>
                  </thead>
                  <tbody><StaffRows staff={filteredStaff} /></tbody>
                </table>
              </div>
              <StaffCards staff={filteredStaff} />
            </>
          )}
        </>
      ) : null}
    </section>
  );
}
