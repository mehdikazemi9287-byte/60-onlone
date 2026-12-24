# Security Hardening — Phase 8

## Implemented Controls

### Security Headers (app/main.py)

Every HTTP response includes:

| Header | Value | Rationale |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing |
| `X-Frame-Options` | `DENY` | Prevents clickjacking |
| `X-XSS-Protection` | `0` | Disables legacy XSS filter; modern browsers use CSP |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Limits referrer leakage |
| `Cache-Control` | `no-store` | Prevents sensitive data caching |
| `Permissions-Policy` | `geolocation=(), microphone=(), camera=()` | Restricts browser APIs |
| `X-Request-ID` | Generated or echoed | Correlation ID for log tracing |

### CORS (app/main.py)

Explicit allowlist (`CORS_ORIGINS` env var). No wildcard (`*`) is ever used — credentials (`Authorization` header) require explicit origin matching. The `Vary: Origin` header is set to prevent cache poisoning.

### Content-Type Enforcement

`POST`, `PUT`, and `PATCH` requests with a non-zero body must use `Content-Type: application/json`. Non-JSON content-type returns 415.

### Request-Size Limits

- Default limit: 1 MB
- Import endpoints (`/api/v1/import*`, `/api/v1/*/import*`): 10 MB
- Oversized requests return 413 before reaching any handler.

### Secret Management (app/core/config.py)

- `SECRET_KEY` is required via environment variable — no default.
- Minimum length: 32 characters.
- In production (`APP_ENV=production`): known demo/test fragments are rejected at startup. The full list of rejected fragments is in `_DEMO_SECRET_FRAGMENTS` in `config.py`.
- `SecretResolver` interface: connectors use `credential_ref` (an opaque reference key) rather than raw secrets in `config_json`. Raw secret values are recursively sanitized before any DB write or API response.

### Authentication and Authorization

- scrypt password hashing (stdlib `hashlib`)
- HS256 JWT tokens (PyJWT)
- Tenant isolation: cross-tenant resource access returns 404 (not 403) to avoid enumeration
- `supplier_id` and `organization_id` are always server-derived from the authenticated token — never trusted from request body for authorization decisions

### Connector Secret Sanitization (app/api/v1/connector_wizard.py)

Recursive sanitizer `_sanitize_config()` removes all secret-bearing keys:
- Traverses nested dicts, lists, and tuples
- Case-insensitive and separator-normalised key matching
- Depth limit of 10 — deeper structures return 422
- Applied at all 6 trust boundaries (write/read/response)

## Known Limitations and Future Work

- Rate limiting: `RATE_LIMIT_PER_MINUTE` config field is defined but the enforcement middleware is not yet wired (requires a shared counter store — Redis or an in-process window). Set to 0 (disabled) in current build.
- JWT revocation: tokens expire but are not revocatable before expiry. A token revocation list (Redis or DB table) is the recommended mitigation.
- Content Security Policy: not yet set — requires a frontend audit of inline scripts.
- `HTTPS` is enforced at the reverse proxy layer, not in the application. See `PRODUCTION_DEPLOYMENT.md`.
