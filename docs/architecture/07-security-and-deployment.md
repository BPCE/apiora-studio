<!-- markdownlint-disable MD060 -->

# Security and deployment

## Index

- Security principles (transport, secrets, JWT).
- Tenant isolation and global resources.
- Deployment, monitoring, pre-production.
- Security use cases and trade-offs.

## Transport

- **HTTPS** required in production (TLS at load balancer or Nest behind reverse proxy).

## Secrets

- Environment variables for **JWT secret** and **S3 connection settings**.
- **V1**: single admin via `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` in `.env.secrets` (hash with `pnpm admin:hash-password`); never commit plaintext passwords.
- Never commit `.env` or `.env.secrets`; provide `.env.example` and `.env.secrets.example` without production secrets.

## JWT

- Short lifetimes for **admin** and **workspace** tokens; document signing key rotation.
- **httpOnly** + **Secure** + **SameSite** cookies if using cookies; otherwise in-memory Bearer with XSS care.

## Multi-tenant

- Every business request scoped by `workspace_id` from the **validated token**, never from an unverified client parameter alone.
- **Proposed WebSocket** — verify the workspace JWT and project ownership before room access. Enforce expiry and reauthorization throughout the [session](06-realtime-collaboration.md).
- File paths: only `w/{workspaceId}/` prefix; block `..` traversal.
- Global catalogs (`shared assets`, `rulesets`) are cross-workspace with explicit RBAC.
- Future option: **PostgreSQL RLS** on sensitive tables.

## Brute force

- **Rate limiting** on `POST /auth/admin/login` and `POST /auth/workspace/login` (per IP and/or identifier).
- Same protection on `POST /auth/admin/bootstrap` while bootstrap is active (V2).

## Admin V1 (.env)

- Single platform admin: `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (no HTTP bootstrap).
- Rotation: regenerate hash and redeploy secrets.

## Admin bootstrap (V2, planned)

- Bootstrap endpoint only when no admin exists in `admin_users`.
- Atomic DB lock to prevent concurrent first-admin creation.
- Dedicated audit logging for first admin creation.

## Files

- **Path validation**: `storage_key` generated **server-side** only; no client-supplied paths.
- Configurable upload size quotas.

## Logging

- Structured logs: `requestId` correlation; **no** passwords or full YAML in logs (samples or hashes only in controlled debug).

## Deployment

- **OCI** image for backend (Nest) + frontend (Angular static on CDN or nginx).
- Automated DB migrations on deploy (Drizzle migrations in this repo).
- **Health** probe: `GET /health` (DB + storage reachable).

## Security use cases

| Case | Primary control | Expected evidence |
|------|-----------------|-------------------|
| Login brute force | Rate limiting + alerting | Block logs |
| Illegitimate cross-workspace request | JWT + scope validation | Traced 403 |
| Global catalog access | Explicit RBAC | Action audit |
| Secret leak risk | Rotation + revocation | Tested incident procedure |

## Decision table

| Topic | Retained | Alternative | Reason |
|-------|----------|-------------|--------|
| API auth | Short-lived signed JWT | Server session only | Stateless API scale |
| Tenant isolation | Workspace from token | URL parameter alone | Prevent context spoofing |
| Secrets | Env + CI/CD vault | Secrets in repo files | Reduce exposure |
| Network | TLS + hardened proxy | Plain HTTP internally | Security compliance |

## Pre-production checklist

- HTTPS active with valid certificates.
- Secret rotation tested (JWT, admin).
- PG + file storage backup/restore validated.
- Alerts on auth errors, 5xx, disk saturation.
- Cross-workspace and cross-role denial tests.
