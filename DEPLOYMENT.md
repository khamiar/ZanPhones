# Deployment Configuration

This document covers the current React/Vite frontend and Django API. No hosting provider or public domain is assumed; set the deployment values in the chosen host's environment manager.

## Frontend API URL

`VITE_API_BASE_URL` is a public build-time setting. It must contain the API base, including `/api/v1/`, for example the shape `https://<hosted-api-host>/api/v1/`. Do not put passwords, Django keys, database credentials, or any other secrets in a `VITE_` variable: Vite embeds these values in the browser bundle.

For local development, the API client defaults to `http://localhost:8000/api/v1/`. Optionally copy `frontend/.env.example` to `frontend/.env.local` and set `VITE_API_BASE_URL`. Local `.env` files are ignored by Git.

For production builds, set `VITE_API_BASE_URL` in the frontend build environment to the deployed HTTPS API base. Production builds reject absolute HTTP and localhost API URLs. If the frontend and API share an origin, the variable may be omitted; the client then uses `/api/v1/`, and the web server or reverse proxy must route that path to Django. Vite reads these variables at build time, so build a separate bundle for each environment.

Build and serve the static frontend:

```sh
cd frontend
npm ci
npm run lint
npm run build
```

The output is `frontend/dist/`. Serve it from a static host or web server with SPA fallback routing to `index.html`, and configure the production API URL or same-origin proxy before building.

## Local backend setup

Use the repository virtual environment and the ignored `backend/.env` file. `backend/.env.example` documents the supported variable names and local defaults; copy it as a starting point, then set the local database password. Do not commit `.env` files.

```sh
cd backend
../venv/bin/python manage.py check
../venv/bin/python manage.py runserver
```

The local settings default to PostgreSQL on `127.0.0.1:5432`. Provide `DB_NAME`, `DB_USER`, and `DB_PASSWORD` as needed. `DJANGO_ENV=development` enables development defaults. The local fallback signing key is intentionally development-only and must never be used in production.

## Production backend environment

Set these in the deployment platform's secret/environment configuration. Never put their values in frontend variables or commit them.

| Variable | Production value |
| --- | --- |
| `DJANGO_ENV` | `production` |
| `DJANGO_DEBUG` | `false` |
| `DJANGO_SECRET_KEY` | A securely generated, private value from a secret manager |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated backend hostnames, without scheme or paths |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Exact frontend origins, including `https://` and any non-default port |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Exact origins that submit Django session-authenticated forms, such as the admin if it is cross-origin; otherwise it may be empty |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST` | Credentials and host for the production PostgreSQL database |
| `DB_PORT` | PostgreSQL port if not `5432` |
| `DJANGO_LOG_LEVEL` | Optional; defaults to `INFO` outside development |
| `DJANGO_SECURE_SSL_REDIRECT` | Enable when Django can correctly identify HTTPS requests |
| `DJANGO_TRUST_X_FORWARDED_PROTO` | Enable only behind a trusted proxy that strips client-supplied forwarded-proto headers and sets its own |
| `DJANGO_SECURE_HSTS_SECONDS` | Keep `0` until HTTPS is verified; then roll out an appropriate positive value |
| `DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS`, `DJANGO_SECURE_HSTS_PRELOAD` | Enable only after confirming every affected subdomain is HTTPS-ready and preload is intended |

Production settings reject `DEBUG=True`, missing `DJANGO_SECRET_KEY`, missing `DJANGO_ALLOWED_HOSTS`, missing production database values, and missing CORS origins. Secure session and CSRF cookies are enabled whenever `DEBUG=False`.

When TLS terminates at a reverse proxy, configure the proxy to overwrite `X-Forwarded-Proto` and set `DJANGO_TRUST_X_FORWARDED_PROTO=true` only after verifying that boundary. Then enable `DJANGO_SECURE_SSL_REDIRECT=true`. Do not trust this header from an internet-facing client. Start HSTS only after HTTPS and redirect behavior are verified; an incorrect HSTS policy can make a domain inaccessible in browsers.

Bearer-token API calls use CORS, not Django CSRF tokens. `CSRF_TRUSTED_ORIGINS` is still relevant to session-authenticated Django admin/forms. Keep CORS origins explicit; do not use `*` for this authenticated application.

## Backend release prerequisites

1. Provision PostgreSQL and keep the production database separate from development and test databases. Use private networking and database-provider TLS options where available.
2. Provide the production environment variables above through the host's protected configuration. Do not reuse local credentials or the development signing-key fallback.
3. Use a supported Django WSGI/ASGI server and a TLS-terminating web server or managed platform. A production application server is not currently declared in `requirements.txt`; select and pin one as part of the deployment platform setup.
4. Run database backups and the reviewed migrations as a deployment step. Do not point test commands at the production database.
5. Run `../venv/bin/python manage.py collectstatic --noinput` from `backend/`. `STATIC_ROOT` is `backend/staticfiles`; Django does not serve these files in production. Configure the web server or a static-file service/CDN to serve them.
6. Uploaded product/media files currently use the local `backend/media/` filesystem. Configure durable shared object storage or persistent storage before running multiple instances; local container filesystems may be ephemeral. No storage provider is configured here.
7. Logs are written to stdout/stderr. Configure the host's log retention and access controls, and ensure application/platform logging does not capture credentials, tokens, database URLs, or unnecessary customer data.
8. Configure the platform's health checks and request-size/time limits. No provider-specific health check or deployment manifest is included in this repository.

Before public traffic, verify `python manage.py check --deploy` using the actual production environment and review its findings. This repository configuration prepares the settings but does not by itself establish that a deployment is production-ready.
