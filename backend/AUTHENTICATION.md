# Staff authentication API

All routes below are under `/api/v1/`. Staff accounts are managed through the existing Django admin and must be created by an authorized admin; there is no public registration route.

## Login

`POST /api/v1/auth/login/`

Request:

```json
{
  "username_or_email": "staff@example.com",
  "password": "your-password"
}
```

The identifier can be a username or email address. Email addresses are not unique in the current user model, so an ambiguous email is rejected. Successful response (`200`):

```json
{
  "refresh": "<refresh-token>",
  "access": "<access-token>",
  "user": {
    "id": 12,
    "username": "branch.staff",
    "full_name": "Asha Salim",
    "email": "staff@example.com",
    "role": "STAFF",
    "branch_id": 3,
    "branch_name": "Stone Town",
    "is_active": true,
    "is_superuser": false
  }
}
```

Invalid credentials and inactive accounts receive a generic `401` response.

## Authenticated requests and current user

Send the access token as `Authorization: Bearer <access-token>`. Access tokens last 15 minutes.

`GET /api/v1/auth/me/` returns the current user's profile in the same `user` shape shown above. It requires a valid access token.

`is_superuser` is returned as read-only account metadata and is independent of the application `role` value. It cannot be changed through the profile serializer.

## Refresh

`POST /api/v1/auth/refresh/`

Request:

```json
{ "refresh": "<current-refresh-token>" }
```

The response contains a new access token and a rotated refresh token. Refresh tokens last one day; each refresh invalidates the submitted refresh token. Invalid, expired, blacklisted, or inactive-account refresh tokens receive `401`.

## Logout

`POST /api/v1/auth/logout/` requires both a valid access token in the authorization header and the matching refresh token in the JSON body:

```json
{ "refresh": "<current-refresh-token>" }
```

Success returns `205 Reset Content` and blacklists that refresh token. The access token is not revoked by logout and remains usable until its 15-minute expiry; clients should discard it immediately.

## Authorization

Authentication and authorization are enforced by Django. `SUPER_ADMIN` and `ADMIN` have cross-branch access to protected inventory and orders. `BRANCH_MANAGER` and `STAFF` are restricted to their assigned branch; a user without an assigned branch cannot access those resources. Public catalog, active branch listing, currency configuration, and checkout remain public.

The Swagger UI at `/api/docs/` includes these endpoints.

## Staff directory

The authenticated staff directory is available at:

- `GET /api/v1/staff/` lists staff profiles visible to the caller.
- `GET /api/v1/staff/{id}/` retrieves one visible staff profile.

The application role policy is enforced by Django: `SUPER_ADMIN` and `ADMIN` roles can read all accounts, `BRANCH_MANAGER` can read accounts assigned to their own branch, and `STAFF` is forbidden. A branch manager without an assigned branch is forbidden. A cross-branch or nonexistent detail ID returns the same `404` response. Django `is_superuser` alone does not grant access to these business endpoints.

Responses contain only ID, username, full name, email, application role, branch ID/name, active status, and date joined. Password hashes, JWTs, Django groups, and permission assignments are not returned.

## Staff creation and profile updates

The staff API also supports:

- `POST /api/v1/staff/` to create an account.
- `PATCH /api/v1/staff/{id}/` to update selected profile fields.
- `PUT /api/v1/staff/{id}/` to replace the editable profile fields (username is required; role is required for Super Admin/Admin, and is not writable by branch managers).

Creation accepts username, optional email/first name/last name, application role, optional branch ID, and a required initial password. The password is checked with Django's configured validators and stored with Django's password hashing. The response contains only the safe staff profile; the password is never returned.

Creation permissions:

- `SUPER_ADMIN` may create any application role and select an active branch or no branch where allowed.
- `ADMIN` may create `STAFF` or `BRANCH_MANAGER` accounts only.
- `BRANCH_MANAGER` may create `STAFF` accounts only, automatically assigned to the manager's branch. Supplying a branch is rejected.
- `STAFF` cannot create accounts.

Update permissions:

- `SUPER_ADMIN` may update editable profiles across branches, including role and branch assignments for other accounts. Users cannot change their own role or branch.
- `ADMIN` may update accounts across branches except application Super Admin and Django superuser accounts. Admin role assignment and promotion is rejected.
- `BRANCH_MANAGER` may update editable profile fields for ordinary `STAFF` in their own branch only. Role and branch fields are rejected.
- `STAFF` cannot update accounts.

All actors are prohibited from changing Django `is_staff`, `is_superuser`, group/permission assignments, activation state, or passwords through profile endpoints. Password reset/change and activation workflows are not part of this milestone. Ineligible or cross-branch detail targets return `404`; denied role actions return `403`, and invalid or protected payloads return `400`.

The model email field is not database-unique. The API rejects case-insensitive login identifier collisions on create/update to preserve unambiguous username/email login, but concurrent requests can still race without a database uniqueness constraint. Resolving that fully requires a separately reviewed schema migration.

## Account activation and deactivation

- `POST /api/v1/staff/{id}/activate/`
- `POST /api/v1/staff/{id}/deactivate/`

These action endpoints accept an empty request body and change only `is_active`. They return a message and the safe staff profile. Repeated actions return `200` with an “already active” or “already inactive” message. They do not delete users or alter related orders.

`SUPER_ADMIN` application-role accounts may manage accounts across branches but cannot deactivate themselves. `ADMIN` may manage accounts across branches except application `SUPER_ADMIN` and Django superuser accounts, and cannot deactivate themselves. `BRANCH_MANAGER` may manage only other ordinary `STAFF` accounts in their assigned branch. `STAFF` and anonymous users are denied. Inaccessible and nonexistent account IDs return the same `404` response. Django `is_superuser` alone does not grant this business access.

JWT authentication checks the user's current active status: inactive users cannot log in, refresh a token, or use an existing access token. Deactivation does not revoke token records. If the account is reactivated before an existing token expires, an unexpired access token and an unconsumed refresh token can become usable again. Use account deactivation as an access suspension, not as permanent token revocation.
