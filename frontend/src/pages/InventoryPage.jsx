import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Boxes, LoaderCircle, Plus, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";

import { useAuth } from "../context/AuthContext";
import { getActiveBranches } from "../services/branchService";
import { createStockMovement, getActiveProducts, getBranchStock, getStockMovements } from "../services/inventoryService";
import { canManageInventory } from "../utils/permissions";
import "./InventoryPage.css";

const MOVEMENT_TYPES = [
  ["OPENING", "Opening stock"],
  ["RECEIVED", "Stock received"],
  ["RETURNED", "Customer return"],
  ["DAMAGED", "Damaged stock"],
  ["ADJUSTMENT_IN", "Positive adjustment"],
  ["ADJUSTMENT_OUT", "Negative adjustment"],
];

const INITIAL_FORM = { branch: "", product: "", movement_type: "RECEIVED", quantity: "", note: "" };

function getRequestError(error, fallback) {
  const status = error.response?.status;
  if (status === 401) return "Your session expired. Sign in again to view inventory.";
  if (status === 403) return "Your account cannot access inventory for this branch.";
  if (error instanceof TypeError) return "The inventory service returned an unexpected response.";
  return fallback;
}

function getFormError(error) {
  if (error.response?.status === 401) return "Your session expired. Sign in again to record a movement.";
  if (error.response?.status === 403) return "Your account cannot record stock movements.";
  const data = error.response?.data;
  if (data && typeof data === "object") {
    const messages = Object.values(data).flatMap((value) => Array.isArray(value) ? value : [value]);
    const message = messages.find((value) => typeof value === "string");
    if (message) return message;
  }
  return "We couldn't record this movement. Check the details and try again.";
}

function formatDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(date);
}

function isInbound(type) {
  return ["OPENING", "RECEIVED", "RETURNED", "ADJUSTMENT_IN", "TRANSFER_IN"].includes(type);
}

function InventoryLoading() {
  return (
    <div className="inventory-loading" role="status" aria-live="polite" aria-busy="true">
      <LoaderCircle size={21} aria-hidden="true" />
      <span>Loading branch inventory…</span>
    </div>
  );
}

export default function InventoryPage() {
  const { user } = useAuth();
  const canManage = canManageInventory(user);
  const hasGlobalScope = user?.is_superuser === true || ["SUPER_ADMIN", "ADMIN"].includes(user?.role);
  const [stock, setStock] = useState([]);
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(hasGlobalScope ? "all" : String(user?.branch_id || ""));
  const [form, setForm] = useState({ ...INITIAL_FORM, branch: hasGlobalScope ? "" : String(user?.branch_id || "") });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const isMountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const submitLockRef = useRef(false);
  const initialLoadStartedRef = useRef(false);

  const loadInventory = useCallback(async ({ refresh = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setLoadError("");
    try {
      const [stockRows, movementRows, activeBranches, activeProducts] = await Promise.all([
        getBranchStock(),
        getStockMovements(),
        getActiveBranches(),
        getActiveProducts(),
      ]);
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setStock(stockRows);
      setProducts(activeProducts);
      setMovements(movementRows);
      setBranches(activeBranches);
    } catch (error) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setLoadError(getRequestError(error, "We couldn't load inventory. Check your connection and retry."));
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    if (!initialLoadStartedRef.current) {
      initialLoadStartedRef.current = true;
      Promise.resolve().then(() => {
        if (isMountedRef.current) void loadInventory();
      });
    }
    return () => {
      isMountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, [loadInventory]);

  const visibleStock = useMemo(() => (
    selectedBranch === "all" ? stock : stock.filter((row) => String(row.branch) === selectedBranch)
  ), [stock, selectedBranch]);
  const visibleMovements = useMemo(() => (
    selectedBranch === "all" ? movements : movements.filter((row) => String(row.branch) === selectedBranch)
  ), [movements, selectedBranch]);
  const formStock = useMemo(
    () => stock.filter((row) => String(row.branch) === String(form.branch)),
    [stock, form.branch],
  );
  const selectedProductStock = formStock.find((row) => String(row.product) === String(form.product));
  const totalUnits = visibleStock.reduce((total, row) => total + (Number(row.quantity) || 0), 0);

  function updateForm(name, value) {
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === "branch" ? { product: "" } : {}),
    }));
    setFormError("");
    setSuccessMessage("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canManage || submitLockRef.current) return;
    setFormError("");
    setSuccessMessage("");
    if (!form.branch || !form.product || !form.quantity || !form.note.trim()) {
      setFormError("Choose a branch and product, enter a quantity, and provide a reason.");
      return;
    }
    const quantity = Number(form.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setFormError("Quantity must be a positive whole number.");
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      await createStockMovement({
        branch: Number(form.branch),
        product: Number(form.product),
        movement_type: form.movement_type,
        quantity,
        note: form.note.trim(),
      });
      if (!isMountedRef.current) return;
      setForm({ ...INITIAL_FORM, branch: form.branch });
      setSuccessMessage("Stock movement recorded and inventory updated.");
      await loadInventory({ refresh: true });
    } catch (error) {
      if (isMountedRef.current) setFormError(getFormError(error));
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) setIsSubmitting(false);
    }
  }

  const branchName = (branchId) => branches.find((branch) => String(branch.id) === String(branchId))?.name || "Branch";

  return (
    <section className="inventory-page" aria-labelledby="inventory-title">
      <header className="inventory-page-header">
        <div>
          <span className="dashboard-eyebrow">STOCK CONTROL</span>
          <h1 id="inventory-title">Branch Inventory</h1>
          <p>Review current stock and trace every recorded inventory change.</p>
        </div>
        <button className="inventory-refresh-button" type="button" onClick={() => void loadInventory({ refresh: true })} disabled={isRefreshing || isLoading}>
          <RefreshCw size={16} className={isRefreshing ? "inventory-spin" : ""} aria-hidden="true" />
          {isRefreshing ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {hasGlobalScope && (
        <div className="inventory-filter-row">
          <label htmlFor="inventory-branch-filter">Branch view</label>
          <select id="inventory-branch-filter" value={selectedBranch} onChange={(event) => setSelectedBranch(event.target.value)}>
            <option value="all">All branches</option>
            {branches.map((branch) => <option value={String(branch.id)} key={branch.id}>{branch.name}</option>)}
          </select>
        </div>
      )}

      <div className="inventory-summary-grid" aria-live="polite">
        <article className="inventory-summary-card">
          <span className="inventory-summary-icon"><Boxes size={18} aria-hidden="true" /></span>
          <div><strong>{isLoading ? "—" : visibleStock.length}</strong><span>Product stock lines</span></div>
        </article>
        <article className="inventory-summary-card">
          <span className="inventory-summary-icon is-units"><TrendingUp size={18} aria-hidden="true" /></span>
          <div><strong>{isLoading ? "—" : totalUnits.toLocaleString()}</strong><span>Units in view</span></div>
        </article>
        <article className="inventory-summary-card">
          <span className="inventory-summary-icon is-history"><RefreshCw size={18} aria-hidden="true" /></span>
          <div><strong>{isLoading ? "—" : visibleMovements.length}</strong><span>Ledger entries</span></div>
        </article>
      </div>

      {loadError && (
        <div className="inventory-alert is-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" /><span>{loadError}</span>
          <button type="button" onClick={() => void loadInventory()} disabled={isLoading}>Retry</button>
        </div>
      )}

      {canManage && (
        <section className="inventory-panel" aria-labelledby="movement-form-title">
          <div className="inventory-panel-heading">
            <span className="inventory-panel-icon"><Plus size={17} aria-hidden="true" /></span>
            <div><h2 id="movement-form-title">Record stock movement</h2><p>Every entry updates the balance and becomes part of the permanent ledger.</p></div>
          </div>
          {formError && <div className="inventory-alert is-error" role="alert"><AlertCircle size={17} aria-hidden="true" /><span>{formError}</span></div>}
          {successMessage && <div className="inventory-alert is-success" role="status">{successMessage}</div>}
          <form className="inventory-movement-form" onSubmit={handleSubmit}>
            <div className="inventory-field">
              <label htmlFor="movement-branch">Branch</label>
              {hasGlobalScope ? (
                <select id="movement-branch" value={form.branch} onChange={(event) => updateForm("branch", event.target.value)} required>
                  <option value="">Select a branch</option>
                  {branches.map((branch) => <option value={String(branch.id)} key={branch.id}>{branch.name}</option>)}
                </select>
              ) : (
                <input id="movement-branch" value={user?.branch_name || branchName(user?.branch_id)} readOnly aria-readonly="true" />
              )}
            </div>
            <div className="inventory-field">
              <label htmlFor="movement-product">Product</label>
              <select id="movement-product" value={form.product} onChange={(event) => updateForm("product", event.target.value)} required disabled={!form.branch || products.length === 0}>
                <option value="">{products.length ? "Select a product" : "No active products available"}</option>
                {products.map((product) => {
                  const branchStock = formStock.find((row) => String(row.product) === String(product.id));
                  return <option value={String(product.id)} key={product.id}>{product.name} · {branchStock?.quantity ?? 0} in stock</option>;
                })}
              </select>
              {form.product && <small className="inventory-field-hint">Current balance: {Number(selectedProductStock?.quantity || 0).toLocaleString()} units</small>}
            </div>
            <div className="inventory-field">
              <label htmlFor="movement-type">Movement type</label>
              <select id="movement-type" value={form.movement_type} onChange={(event) => updateForm("movement_type", event.target.value)}>
                {MOVEMENT_TYPES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </div>
            <div className="inventory-field">
              <label htmlFor="movement-quantity">Quantity</label>
              <input id="movement-quantity" type="number" min="1" step="1" inputMode="numeric" value={form.quantity} onChange={(event) => updateForm("quantity", event.target.value)} required />
            </div>
            <div className="inventory-field inventory-note-field">
              <label htmlFor="movement-note">Reason / note</label>
              <input id="movement-note" value={form.note} onChange={(event) => updateForm("note", event.target.value)} maxLength={2000} placeholder="Add a short reason for this change" required />
            </div>
            <button className="inventory-submit-button" type="submit" disabled={isSubmitting || !canManage}>
              {isSubmitting ? <LoaderCircle className="inventory-spin" size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              {isSubmitting ? "Saving movement…" : "Record movement"}
            </button>
          </form>
          <p className="inventory-form-note">Sales are added automatically during checkout. Branch transfers are not available yet.</p>
        </section>
      )}

      <section className="inventory-panel" aria-labelledby="current-stock-title">
        <div className="inventory-panel-heading inventory-table-heading">
          <div><h2 id="current-stock-title">Current stock</h2><p>{selectedBranch === "all" ? "Stock balances across authorized branches." : `Stock currently held at ${branchName(selectedBranch)}.`}</p></div>
        </div>
        {isLoading ? <InventoryLoading /> : visibleStock.length === 0 ? (
          <div className="inventory-empty"><Boxes size={22} aria-hidden="true" /><h3>No stock records found</h3><p>There are no inventory balances in this view yet.</p></div>
        ) : (
          <>
            <div className="inventory-table-wrap">
              <table className="inventory-table">
                <thead><tr><th scope="col">Product</th><th scope="col">Branch</th><th scope="col">Available units</th><th scope="col">Last balance update</th></tr></thead>
                <tbody>{visibleStock.map((row) => (
                  <tr key={row.id}><th scope="row">{row.product_name || "Product"}</th><td>{row.branch_name || branchName(row.branch)}</td><td><span className={`inventory-quantity ${Number(row.quantity) === 0 ? "is-empty" : ""}`}>{Number(row.quantity).toLocaleString()}</span></td><td>{formatDate(row.updated_at)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <ul className="inventory-mobile-list">{visibleStock.map((row) => (
              <li className="inventory-mobile-card" key={row.id}>
                <div><strong>{row.product_name || "Product"}</strong><span>{row.branch_name || branchName(row.branch)}</span></div>
                <b className={`inventory-quantity ${Number(row.quantity) === 0 ? "is-empty" : ""}`}>{Number(row.quantity).toLocaleString()} units</b>
                <small>Updated {formatDate(row.updated_at)}</small>
              </li>
            ))}</ul>
          </>
        )}
      </section>

      <section className="inventory-panel" aria-labelledby="movement-history-title">
        <div className="inventory-panel-heading inventory-table-heading">
          <div><h2 id="movement-history-title">Movement history</h2><p>Ledger entries are read-only and retained for audit.</p></div>
        </div>
        {isLoading ? <InventoryLoading /> : visibleMovements.length === 0 ? (
          <div className="inventory-empty"><RefreshCw size={21} aria-hidden="true" /><h3>No movements recorded</h3><p>New stock changes will appear here. Existing balances are added as opening snapshots when the ledger migration is installed.</p></div>
        ) : (
          <>
            <div className="inventory-table-wrap">
              <table className="inventory-table inventory-history-table">
                <thead><tr><th scope="col">Movement</th><th scope="col">Product</th><th scope="col">Branch</th><th scope="col">Quantity</th><th scope="col">Recorded by</th><th scope="col">Reason</th><th scope="col">Date</th></tr></thead>
                <tbody>{visibleMovements.map((movement) => (
                  <tr key={movement.id}>
                    <th scope="row">{movement.movement_type_label || movement.movement_type}</th>
                    <td>{movement.product_name || "Product"}</td>
                    <td>{movement.branch_name || branchName(movement.branch)}</td>
                    <td><span className={`inventory-movement-quantity ${isInbound(movement.movement_type) ? "is-inbound" : "is-outbound"}`}>{isInbound(movement.movement_type) ? <TrendingUp size={14} aria-hidden="true" /> : <TrendingDown size={14} aria-hidden="true" />}{isInbound(movement.movement_type) ? "+" : "−"}{Number(movement.quantity).toLocaleString()}</span></td>
                    <td>{movement.performed_by_name || "System / unknown"}</td>
                    <td>{movement.note || "—"}</td>
                    <td>{formatDate(movement.created_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <ul className="inventory-history-mobile-list">
              {visibleMovements.map((movement) => (
                <li className="inventory-mobile-card" key={movement.id}>
                  <div><strong>{movement.product_name || "Product"}</strong><span>{movement.movement_type_label || movement.movement_type} · {movement.branch_name || branchName(movement.branch)}</span></div>
                  <b className={`inventory-movement-quantity ${isInbound(movement.movement_type) ? "is-inbound" : "is-outbound"}`}>{isInbound(movement.movement_type) ? "+" : "−"}{Number(movement.quantity).toLocaleString()}</b>
                  <small>{movement.performed_by_name || "System / unknown"} · {formatDate(movement.created_at)}{movement.note ? ` · ${movement.note}` : ""}</small>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </section>
  );
}
