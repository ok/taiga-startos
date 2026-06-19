<p align="center">
  <img src="icon.svg" alt="Taiga Logo" width="21%">
</p>

# Taiga on StartOS

> **Upstream docs:** <https://docs.taiga.io/>
>
> Everything not listed in this document should behave the same as upstream
> Taiga 6.9.0. If a feature, setting, or behavior is not mentioned here, the
> upstream documentation is accurate and fully applicable.

[Taiga](https://www.taiga.io/) is the open-source agile project management
platform for Scrum and Kanban teams. This package bundles the full Taiga stack —
backend, realtime events, protected-media service, frontend, and the required
PostgreSQL and RabbitMQ components, behind an nginx gateway — into a single
self-contained StartOS service with no external dependencies. It is built from
the [taiga-docker](https://github.com/taigaio/taiga-docker) deployment.

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Configuration Management](#configuration-management)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Actions](#actions)
- [Backups and Restore](#backups-and-restore)
- [Health Checks](#health-checks)
- [Limitations and Differences](#limitations-and-differences)
- [What Is Unchanged from Upstream](#what-is-unchanged-from-upstream)
- [Contributing](#contributing)

---

## Image and Container Runtime

All images are upstream and unmodified, pinned to the coordinated Taiga 6.9.0
release. Each runs in its own subcontainer.

| Component         | Image                       | Role                                                   |
| ----------------- | --------------------------- | ------------------------------------------------------ |
| `taiga-back`      | `taigaio/taiga-back:6.9.0`  | Django API + Django admin (runs migrations/fixtures)   |
| `taiga-events`    | `taigaio/taiga-events:6.9.0`| WebSocket server for live updates                      |
| `taiga-protected` | `taigaio/taiga-protected:6.9.0` | Signed-URL gatekeeper for media downloads          |
| `taiga-front`     | `taigaio/taiga-front:6.9.0` | nginx serving the Angular SPA                           |
| `gateway`         | `nginx:1.27-alpine`         | Reverse proxy; the interface StartOS exposes           |
| `postgres`        | `postgres:15-alpine`        | Bundled database                                       |
| `rabbitmq`        | `rabbitmq:3.8-alpine`       | Bundled message broker (events)                        |

- **Architectures:** `x86_64` only — `taigaio` publishes amd64-only images.
- **Entrypoints:** postgres, rabbitmq, taiga-events, taiga-protected, taiga-front
  and the gateway use their image's default entrypoint. `taiga-back` runs
  migrations/fixtures/`collectstatic` as a prep oneshot and then gunicorn
  directly (so admin bootstrap can be ordered between them).
- All subcontainers share the package network namespace, so every component
  reaches the others over `127.0.0.1`. The gateway's upstreams are `127.0.0.1`
  literals (no DNS dependency).

## Volume and Data Layout

Single `main` volume, with these subpaths:

| Subpath      | Mounted at (component)                              | Contents                              |
| ------------ | -------------------------------------------------- | ------------------------------------- |
| `postgres`   | `/var/lib/postgresql/data` (postgres)              | PostgreSQL data (`PGDATA=.../pgdata`) |
| `static`     | `/taiga-back/static` (back), `/taiga/static` (gateway, ro) | Collected static assets       |
| `media`      | `/taiga-back/media` (back), `/taiga/media` (gateway, ro)   | Uploaded attachments/exports  |
| `store.json` | —                                                  | StartOS-managed secrets (see below)   |

RabbitMQ holds only transient event messages and runs **without** a volume; its
user/vhost are recreated from environment on every boot.

`store.json` holds values generated once on install:

- `secretKey` → `TAIGA_SECRET_KEY` (shared by back, events token signing, and protected media URLs)
- `dbPassword` → the bundled PostgreSQL `taiga` role password
- `rabbitmqPassword` → the bundled RabbitMQ `taiga` user password
- `adminPassword` → the auto-generated `admin` superuser password
- `smtp` → SMTP selection (disabled / system / custom)

## Installation and First-Run Flow

Differs from upstream's `docker-compose` example in these ways:

- **No external services to wire up.** PostgreSQL and RabbitMQ are bundled and
  auto-configured; all credentials are generated on install.
- **The two upstream RabbitMQ instances are consolidated into one** (both used
  the `taiga` vhost). Celery is disabled (`CELERY_ENABLED=False`), so background
  tasks run synchronously in the web process and **no Celery worker ships**.
- **An `admin` superuser is created automatically** on first boot (Taiga ships
  no default account and upstream requires an interactive `createsuperuser`).
  Retrieve the password with the **Get Admin Credentials** action.
- **Public registration is disabled** by default.

## Configuration Management

| StartOS-Managed (fixed by this package)                                       | Upstream-Managed (inside Taiga)        |
| ----------------------------------------------------------------------------- | -------------------------------------- |
| `POSTGRES_*`, `TAIGA_SECRET_KEY`, `RABBITMQ_*`                                 | Projects, boards, backlog, sprints     |
| `TAIGA_SITES_SCHEME` / `TAIGA_SITES_DOMAIN` (first StartOS address)           | Tasks, issues, wiki, comments          |
| `MEDIA_URL=/media/`, `STATIC_URL=/static/` (relative, via `settings/startos.py`) | User profiles, roles, permissions   |
| `EMAIL_*` (from the Configure SMTP action)                                     | Project templates                      |
| `CELERY_ENABLED=False`, `ENABLE_TELEMETRY=False`, `PUBLIC_REGISTER_ENABLED=False` |                                     |
| `SESSION_COOKIE_SECURE=False`, `CSRF_COOKIE_SECURE=False`                      |                                        |

**Origin-agnostic serving.** The frontend's `conf.json` is generated with empty
`TAIGA_URL`/`TAIGA_WEBSOCKETS_URL`, so the SPA uses **relative** API and
websocket URLs and derives its origin from the browser (Taiga's events client
explicitly resolves a relative `eventsUrl` from `window.location`). A small
`settings/startos.py` layered on the stock settings sets `MEDIA_URL` and
`STATIC_URL` to relative paths. Together this means Taiga works over `.local`,
`.onion`, LAN IP, and custom domains **simultaneously**. `TAIGA_SITES_DOMAIN`
(the one address used for absolute links in outgoing email) is seeded from the
first StartOS-assigned address.

## Network Access and Interfaces

| Interface | Internal port | Protocol | Purpose            |
| --------- | ------------- | -------- | ------------------ |
| `ui`      | 8080 (gateway)| HTTP     | Taiga web app      |

Reachable via LAN IP, `.local` address, `.onion` (Tor), and any custom domain
configured in StartOS. The frontend (9080), backend (8000), events (8888),
protected (8003), PostgreSQL (5432) and RabbitMQ (5672) are internal only.

## Actions

| Action                   | Visibility | Availability   | Input | Output                          |
| ------------------------ | ---------- | -------------- | ----- | ------------------------------- |
| **Get Admin Credentials**| enabled    | any            | none  | `admin` username + password     |
| **Reset Admin Password** | enabled    | only running   | none  | new admin password (and applies it to the DB) |
| **Configure SMTP**       | enabled    | any            | SMTP spec (disabled/system/custom) | persists selection; restarts back with new `EMAIL_*` |

## Backups and Restore

`sdk.Backups.ofVolumes('main')` — backs up the entire `main` volume: the
PostgreSQL data directory, uploaded media, collected static, and `store.json`.
Restoring brings back all projects, accounts, attachments, and the original
secret key / DB password together, so the database remains readable. RabbitMQ
state is intentionally not backed up (transient).

## Health Checks

Each daemon exposes a port-listening check; startup ordering is enforced via
`requires`:

| Daemon            | Port | Grace | Requires                                         |
| ----------------- | ---- | ----- | ------------------------------------------------ |
| postgres          | 5432 | default | —                                              |
| rabbitmq          | 5672 | 60s   | —                                                |
| taiga-prep (oneshot) | —  | —     | postgres                                         |
| taiga-admin (oneshot)| —  | —     | taiga-prep                                       |
| taiga-back        | 8000 | 90s   | taiga-prep, rabbitmq                              |
| taiga-events      | 8888 | 60s   | rabbitmq                                         |
| taiga-protected   | 8003 | default | —                                              |
| taiga-front       | 9080 | 60s   | —                                                |
| taiga-gateway     | 8080 | 60s   | taiga-back, taiga-front, taiga-events, taiga-protected |

## Limitations and Differences

1. **x86_64 only.** Upstream `taigaio` images are published for amd64 only.
2. **No Celery worker.** `CELERY_ENABLED=False` runs background tasks (email,
   webhooks, timeline, import/export) synchronously in the web process. Very
   large project imports/exports therefore run inline and may be slow.
3. **Email is off until configured.** Until you run **Configure SMTP**, emails
   (invitations, password reset, notifications) are written to logs only.
4. **Public registration is disabled** and is not currently exposed as a toggle.
5. **OAuth logins and importers omitted.** GitHub/GitLab OAuth and the
   Jira/Trello/GitHub/Asana importers are not configured in this version.
6. **Absolute email links use one address.** `TAIGA_SITES_DOMAIN` is the first
   StartOS address, so links inside outgoing email point there (the app UI
   itself is origin-agnostic).

## What Is Unchanged from Upstream

- The Taiga application itself — projects, Scrum/Kanban boards, backlog,
  sprints, tasks, user stories, issues, wiki, comments, attachments, roles, and
  real-time updates.
- All Taiga images are upstream and unmodified.
- PostgreSQL and RabbitMQ behave as standard `postgres:15` / `rabbitmq:3.8`.
- The gateway routing mirrors the upstream `taiga-gateway` nginx config.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for build instructions.

---

## Quick Reference for AI Consumers

```yaml
package_id: taiga
upstream_version: 6.9.0
images:
  taiga-back: taigaio/taiga-back:6.9.0
  taiga-front: taigaio/taiga-front:6.9.0
  taiga-events: taigaio/taiga-events:6.9.0
  taiga-protected: taigaio/taiga-protected:6.9.0
  postgres: postgres:15-alpine
  rabbitmq: rabbitmq:3.8-alpine
  gateway: nginx:1.27-alpine
architectures: [x86_64]
volumes:
  main:
    postgres: /var/lib/postgresql/data
    static: /taiga-back/static
    media: /taiga-back/media
    store.json: StartOS-managed secrets
ports:
  ui: 8080
internal_ports:
  taiga-front: 9080
  taiga-back: 8000
  taiga-events: 8888
  taiga-protected: 8003
  postgres: 5432
  rabbitmq: 5672
dependencies: none
startos_managed_env_vars:
  - POSTGRES_DB
  - POSTGRES_USER
  - POSTGRES_PASSWORD
  - POSTGRES_HOST
  - POSTGRES_PORT
  - TAIGA_SECRET_KEY
  - TAIGA_SITES_SCHEME
  - TAIGA_SITES_DOMAIN
  - TAIGA_SUBPATH
  - DJANGO_SETTINGS_MODULE
  - RABBITMQ_USER
  - RABBITMQ_PASS
  - TAIGA_EVENTS_RABBITMQ_HOST
  - TAIGA_ASYNC_RABBITMQ_HOST
  - CELERY_ENABLED
  - PUBLIC_REGISTER_ENABLED
  - ENABLE_TELEMETRY
  - SESSION_COOKIE_SECURE
  - CSRF_COOKIE_SECURE
  - EMAIL_BACKEND
  - EMAIL_HOST
  - EMAIL_PORT
  - EMAIL_HOST_USER
  - EMAIL_HOST_PASSWORD
  - DEFAULT_FROM_EMAIL
  - EMAIL_USE_TLS
  - EMAIL_USE_SSL
actions:
  - get-admin-credentials
  - reset-admin-password
  - manage-smtp
```
