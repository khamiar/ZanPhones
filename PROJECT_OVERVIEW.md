# Zan Phones Project Overview

## Project summary

Zan Phones & Accessories is a retail storefront and staff workspace for phone and accessory sales in Zanzibar, Tanzania. Customers browse products, use a browser-persisted cart, choose a branch and currency, and place a public checkout order. Staff sign in to a protected workspace where authorized users can view and manage staff accounts. Sensitive operations are authorized by Django; React route and navigation checks provide the matching user experience only.

## Technology

### Frontend

- React 19, Vite 8, React Router 7
- Axios shared API client
- Bootstrap 5, project CSS, and lucide-react
- Cart state in React context and localStorage
- Staff access token in memory; refresh token in sessionStorage

### Backend

- Django, Django REST Framework, PostgreSQL, psycopg
- Custom `accounts.User` model and SimpleJWT with refresh rotation/blacklisting
- drf-spectacular Swagger/OpenAPI, django-cors-headers, Pillow

## Repository layout

- `frontend/src/App.jsx`: page imports, route tree, and route-level authorization composition
- `frontend/src/main.jsx`: React root; wraps `App` with `AuthProvider` and `CartProvider`
- `frontend/src/layouts/`: shared storefront and staff workspace shell
- `frontend/src/pages/`: public storefront, login, dashboard, and staff account pages
- `frontend/src/components/`: reusable product, cart, loading, and route-protection components
- `frontend/src/context/`: authentication and cart state providers
- `frontend/src/services/`: shared Axios client and API-specific branch/staff services
- `frontend/src/utils/`: role helpers, staff-directory filtering, and safe profile payload construction
- `backend/config/`: Django settings and root URL inclusion
- `backend/accounts/`: custom user, authentication, staff API, and authorization
- `backend/products/`, `backend/branches/`, `backend/orders/`, `backend/core/`: catalog, locations/inventory, checkout/orders, and currency configuration

## Frontend route and component flow

`main.jsx` creates the React root and mounts both providers. `AuthProvider` restores a staff session before protected routes decide where to render. `CartProvider` makes cart actions and contents available to storefront pages. `App.jsx` owns React Router routes; nearly all pages render inside `MainLayout`, whose `Outlet` displays the selected route. `/login` is outside that layout. The layout keeps storefront links public and adds workspace navigation only for a signed-in user who passes the coarse staff-management role helper.

| Route | Page | Access and purpose |
|---|---|---|
| `/` | `HomePage` | Public landing page and product list without search/filter/sort/pagination controls |
| `/products` | `ProductsPage` → `ProductList` | Public catalog with search, category filter, sorting, and client-side pagination |
| `/products/:id` | `ProductDetailsPage` | Public product detail, images, quantity, and add-to-cart flow |
| `/cart` | `CartPage` | Public cart review and quantity/removal actions |
| `/checkout` | `CheckoutPage` | Public customer, branch, currency, and order submission flow |
| `/login` | `LoginPage` | Public staff sign-in; successful login returns to a saved path or `/dashboard` |
| `/dashboard` | `StaffDashboardPage` | Any authenticated staff account; profile, branch/role indicators, inventory entry point, logout, and future-tool placeholders |
| `/dashboard/inventory` | `InventoryPage` | Authenticated inventory view; assigned-branch staff can read, while authorized admins/managers can record manual movements |
| `/dashboard/staff` | `StaffManagementPage` | Roles allowed by `canAccessStaffManagement`; directory/search/filter/refresh/create entry point |
| `/dashboard/staff/new` | `StaffCreatePage` | Roles allowed by `canCreateStaff`; creates an account through the staff API |
| `/dashboard/staff/:id` | `StaffDetailsPage` | Roles allowed by `canManageStaff`; profile and server-provided lifecycle capabilities/actions |
| `/dashboard/staff/:id/edit` | `StaffEditPage` | Route requires `canManageStaff`; edit action is shown only when the record says `capabilities.can_edit` |

`ProtectedRoute` waits for authentication restoration, redirects anonymous users to `/login` while preserving the requested location, and redirects users without the requested UI capability to `/dashboard`. The dashboard itself remains available to `STAFF`. These are navigation controls, not an authorization boundary: each staff API request is independently checked by Django.

### Storefront data and shared components

`HomePage` and `ProductsPage` reuse `ProductList`; only the latter enables filters and pagination. Product loading uses the shared skeleton component and handles retry/empty states. Product cards preserve detail navigation and add-to-cart behavior. Cart pages read and update `CartContext`; the context persists cart data in localStorage under `zanphones-cart`. Checkout gets active branches through `branchService`, posts the current cart/customer/currency to Django, and clears the cart after a successful response. The backend order response and calculated total are authoritative.

### Staff management data flow

Staff pages import methods from `services/staffService.js`; that service uses the existing `services/api.js` Axios instance and returns the backend response data without adding wrappers or pagination. The directory expects a plain array and performs search/filtering client-side. Detail/create/update/status pages handle the relevant loading, validation, error, and success states.

- Directory: `getStaff()` → `GET /api/v1/staff/`
- Profile: `getStaffById(id)` → `GET /api/v1/staff/{id}/`
- Create: `createStaff(payload)` → `POST /api/v1/staff/`
- Update: `updateStaff(id, payload)` → `PATCH /api/v1/staff/{id}/`
- Lifecycle: `activateStaff(id)` / `deactivateStaff(id)` → corresponding `POST` action; response is `{ message, user }`

The directory displays only username, full name, email, application role, branch, active status, and date joined. Profile responses include target-specific `capabilities` (`can_view`, `can_edit`, `can_activate`, `can_deactivate`) computed by Django for the current requester. The UI fails closed when those capability values are absent. Edit payloads are built from an explicit allowlist; current form fields are email, first name, and last name. The API exposes combined `full_name` for display, not separate first/last names, so the edit page’s name inputs start blank and blank values are omitted to preserve current names.

### Inventory and stock movement data flow

`InventoryPage` uses `services/inventoryService.js` with the existing Axios instance. It reads the current balance from `GET /api/v1/stock/`, the active catalog from the public product endpoint, and authorized movement history from `GET /api/v1/stock-movements/`. Authorized roles submit manual movements to `POST /api/v1/stock-movements/`; after success, the page reloads balances and history. `STAFF` can review inventory and history for their assigned branch but cannot submit movements. Branch managers are restricted to their branch; Admin and Super Admin roles can work across branches. Django enforces these rules for every request.

Manual movement types are OPENING, RECEIVED, RETURNED, DAMAGED, ADJUSTMENT_IN, and ADJUSTMENT_OUT. SOLD records are created by checkout. TRANSFER_IN and TRANSFER_OUT are represented in the model for a future paired-transfer workflow, but are rejected by the manual endpoint until that atomic workflow exists. Movement history is read-only through the API.

## Authentication and API client

`AuthProvider` in `context/AuthContext.jsx` exposes `user`, `isAuthenticated`, `isLoading`, `login`, `logout`, and `refreshUser` through `useAuth()`.

- Login posts username/email and password to `/auth/login/`, stores the token pair through the shared API module, then loads `/auth/me/` as the current profile.
- Access tokens stay in JavaScript memory. Refresh tokens are stored in `sessionStorage`, allowing restoration within a tab session.
- On reload, AuthProvider exchanges an available refresh token, then requests the authenticated profile. Protected routes wait for this operation.
- Axios attaches bearer tokens to authenticated requests. A shared in-flight refresh promise coordinates concurrent 401s; retried requests are limited to one attempt. Public storefront calls can opt out of bearer auth and refresh handling.
- Logout calls `/auth/logout/` to blacklist the refresh token when possible and always clears local state. The backend does not revoke already-issued access tokens; they can remain usable until expiry. Account deactivation suspends authentication according to backend behavior and is not permanent revocation of all outstanding tokens.
- The refresh token in `sessionStorage` is readable by JavaScript and remains vulnerable to XSS. It is not equivalent to an HttpOnly cookie; see `frontend/AUTHENTICATION.md`.

`VITE_API_BASE_URL` configures the API base at frontend build time. Development defaults to `http://localhost:8000/api/v1/`; a production build defaults to same-origin `/api/v1/` or accepts a configured HTTPS URL. Never put secrets in Vite variables. See `DEPLOYMENT.md` and `frontend/.env.example`.

## Backend request flow and domain

`backend/config/urls.py` mounts each app's URLs beneath `/api/v1/`. DRF defaults to authenticated access; intentionally public views explicitly use `AllowAny`. Serializers validate and shape request/response data, while permissions and scoped querysets enforce role and branch boundaries on the server.

### Accounts and staff

`accounts.User` extends Django `AbstractUser` and adds application roles (`SUPER_ADMIN`, `ADMIN`, `BRANCH_MANAGER`, `STAFF`) plus an optional branch. Django `is_superuser` and `is_staff` remain separate privilege flags. Public staff registration is not provided; authorized staff creation uses a write-only password, Django password validation, and `set_password()` hashing.

| Endpoint | Method | Behavior |
|---|---|---|
| `/api/v1/auth/login/` | POST | Public username/email login; rejects invalid and inactive accounts with generic credential errors |
| `/api/v1/auth/refresh/` | POST | Validates and rotates refresh token; blacklist support is enabled |
| `/api/v1/auth/logout/` | POST | Authenticated; validates that refresh belongs to caller and blacklists it |
| `/api/v1/auth/me/` | GET | Returns the authenticated user profile, role, branch, status, and read-only `is_superuser` |
| `/api/v1/staff/` | GET, POST | Authorized staff directory and account creation |
| `/api/v1/staff/{id}/` | GET, PUT, PATCH | Scoped profile retrieval/update; update serializer prevents protected fields from being changed |
| `/api/v1/staff/{id}/activate/` | POST | Activates an authorized target; returns `{ message, user }` |
| `/api/v1/staff/{id}/deactivate/` | POST | Deactivates an authorized target; self-deactivation is denied; returns `{ message, user }` |
| `/api/v1/stock-movements/` | GET | Read-only history; branch-scoped for branch managers/staff, cross-branch for admins |
| `/api/v1/stock-movements/` | POST | Permitted manual movements for Admin, Super Admin, or assigned-branch manager; staff cannot write |

Application role and branch scoping are enforced in accounts permissions/querysets. `SUPER_ADMIN` and `ADMIN` may see the authorized cross-branch directory; `BRANCH_MANAGER` is restricted to their assigned branch; `STAFF` is denied staff management. Create/update/status operations have narrower target rules enforced by serializers, permissions, and server-derived capabilities. Django Admin is separately controlled by Django superuser status; its user administration is not equivalent to the branch-scoped REST API.

### Commerce and supporting endpoints

| Endpoint | Access / behavior |
|---|---|
| `GET /api/v1/products/`, `/products/{id}/` | Public active product catalog; supports category and name-search query parameters |
| Product write methods | Require `IsAdminOrManager`; product writes are not branch-scoped |
| `GET /api/v1/branches/` | Public active branch list |
| `GET /api/v1/stock/` | Authenticated; cross-branch for Django superusers and application admins, branch-scoped for assigned branch managers/staff |
| `GET /api/v1/orders/`, `/orders/{id}/` | Authenticated; branch-scoped for branch managers/staff, cross-branch for superusers and application admins; list supports status and page/page_size (default 10, maximum 50) |
| `POST /api/v1/orders/create/` | Public storefront checkout |
| `GET /api/v1/currencies/` | Public read-only currency configuration |
| `GET /api/schema/`, `/api/docs/` | OpenAPI schema and Swagger UI |
| `/admin/` | Django Admin; requires an active Django superuser |

Checkout validates customer data, active branch, non-empty distinct product IDs, positive quantities, active products, and available inventory. A database transaction and `select_for_update()` protect stock rows while order/item snapshots are created and inventory is deducted. Failed checkout rolls back. Ordinary checkout tests do not prove simultaneous last-item behavior; that needs a dedicated PostgreSQL concurrency test.

Stock balances remain in `BranchStock`; the ledger adds append-only `StockMovement` rows. The movement service locks the balance, applies movement direction, rejects invalid quantities or negative results, and creates the ledger row in the same atomic transaction. Inbound movements may initialize a missing branch/product balance; outbound movements cannot debit a missing or insufficient balance. Checkout records linked SOLD movements inside its existing order transaction, so order, item, balance, and ledger either commit or roll back together. The pending `branches.0002_stockmovement` migration creates the ledger and snapshots each nonzero existing balance as OPENING with a system-baseline note and no guessed staff actor; it does not alter the existing quantity. This migration has not been applied.

Domain models include categories, products/product images, branches/branch stock, customers, orders/order items, and currency configuration. Product/order serializers define API payloads and order price snapshots; `core` exposes configured currency conversion data.

## Configuration and deployment

`backend/config/settings.py` can load an optional ignored `backend/.env` for local use; environment-provided values take precedence. In production (`DJANGO_ENV=production`), settings require an explicit secret key, `DEBUG=False`, allowed hosts, database variables, and CORS origins. Do not use the development-only key fallback in production. The frontend example contains only a public URL placeholder; backend examples contain placeholders, not deployment credentials.

Deployment is not complete until the host provides real secret/database/origin values, HTTPS and trusted-proxy configuration, PostgreSQL backup/restore, a production WSGI/ASGI server, static-file serving for `STATIC_ROOT`, durable media storage, and log retention/monitoring. HSTS should be enabled only after HTTPS behavior and affected domains are verified. Use `DEPLOYMENT.md` as the deployment checklist; do not infer production readiness from local checks.

## Verification status and known gaps

The repository has backend automated tests and frontend `lint`/`build` scripts. The latest reported backend run passed all 96 tests against PostgreSQL. Recent deployment-configuration checks also passed Django `check`, frontend lint/build, `makemigrations --check --dry-run` (no migration changes detected), and `git diff --check`. Treat these as the reported results for that verification run; rerun them after backend, frontend, or environment changes that could affect the result.

Known gaps include no React automated test framework, no staff deletion or password-change API, dashboard management placeholders for products/branches/orders, session refresh-token JavaScript exposure, no configured production application server or media-storage provider, and no dedicated PostgreSQL concurrent-checkout test. The inventory migration and its changes are awaiting PostgreSQL 18 on port 5432 before they can be tested or applied. The backend remains authoritative for staff and inventory authorization regardless of frontend navigation.
