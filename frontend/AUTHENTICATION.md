# Frontend authentication foundation

## Architecture

The storefront uses the existing Axios client in `src/services/api.js`. `AuthProvider` in `src/context/AuthContext.jsx` owns the current staff profile and exposes authentication actions through `useAuth()`. The existing Django API remains the source of truth for login, user identity, and authorization.

The API base URL is configured with the public build-time `VITE_API_BASE_URL` setting. Development defaults to `http://localhost:8000/api/v1/`; production uses a configured HTTPS API URL or the same-origin `/api/v1/` path. This variable must contain no secrets. Existing public product, branch, and checkout requests explicitly opt out of bearer authentication and token refresh, so an expired staff session does not interfere with storefront use.

## Token lifecycle

- The access token exists only in JavaScript memory and is attached as `Authorization: Bearer <access-token>` to authenticated requests.
- The refresh token is stored in `sessionStorage` under `zanphones-refresh-token` so a page reload can restore the staff session. It is never stored in `localStorage`.
- Access tokens last 15 minutes. Refresh tokens last one day and rotate on use. The API client shares one in-flight refresh request among concurrent failed requests, then retries each original request at most once.
- A failed refresh clears both tokens and resets the authenticated user. On application startup, a stored refresh token is exchanged for a rotated pair, then `/auth/me/` loads the current profile.
- Logout calls `/auth/logout/` with the refresh token. If the access token has expired, the client refreshes once and retries logout with the rotated refresh token. Local authentication state is cleared even if the API call fails. The backend blacklists the refresh token; an already issued access token remains valid until its short expiry, so the client discards it immediately.

## Endpoints

All paths are relative to `/api/v1/`:

- `POST /auth/login/` accepts `{ "username_or_email": "staff-name-or-email", "password": "…" }` and returns `{ "access": "…", "refresh": "…", "user": { … } }`.
- `POST /auth/refresh/` accepts `{ "refresh": "…" }` and returns a new access token and rotated refresh token.
- `GET /auth/me/` requires a bearer access token and returns the user profile, application role, assigned branch, and read-only `is_superuser` flag.
- `POST /auth/logout/` requires a bearer access token and `{ "refresh": "…" }`.

## Using AuthContext

```jsx
import { useAuth } from "../context/AuthContext";

function StaffArea() {
  const { user, isAuthenticated, isLoading, login, logout, refreshUser } = useAuth();
  // Login with username or email: await login(username, password)
  // Refresh profile: await refreshUser()
  // End session: await logout()
}
```

`login(username, password)` resolves to the profile returned by `/auth/me/`. Failed login attempts reject with a generic message; the API response and tokens are not copied into UI error text.

## Security trade-offs

The access token is memory-only, but the refresh token in `sessionStorage` is still readable by JavaScript. An XSS vulnerability could steal it. This is **not equivalent to an HttpOnly cookie**. Continue to prevent XSS, apply a restrictive Content Security Policy where practical, and consider a same-site HttpOnly cookie or backend-for-frontend design before treating browser token storage as a high-assurance production session. Never log credentials or token values.
