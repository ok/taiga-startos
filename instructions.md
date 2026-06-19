# Taiga

Taiga is the open-source agile project management platform — Scrum and Kanban boards, backlogs, sprints, tasks, issues, and a wiki, with real-time collaboration. It is a self-hosted alternative to Jira and Trello.

## First-run setup

1. Wait for the **Web Interface** health check to turn green. The first start can take a couple of minutes while the database is created and migrations run.
2. Run the **Get Admin Credentials** action (StartOS prompts you to do this after install) to retrieve your administrator **username** (`admin`) and password.
3. Open the **Web UI** interface and sign in with those credentials.
4. From the admin account you can create projects and invite or add members. You can change the admin password from your Taiga profile once signed in.

## Datastores

This package is fully self-contained. It bundles and manages its own **PostgreSQL** database and a **RabbitMQ** message broker (used for real-time events) as internal components. You do **not** need to install any other StartOS service.

## Email

By default no SMTP server is configured, so emails (member invitations, password-reset links, notifications) are written only to the service logs. To send real email, run the **Configure SMTP** action and provide your SMTP details (or select your StartOS system SMTP settings).

## Public registration

Self-registration is **disabled** by default: only the admin can add or invite users. This is a packaging default and is not currently exposed as a toggle.

## Actions

- **Get Admin Credentials** — shows the `admin` username and current password.
- **Reset Admin Password** — generates a new admin password (Taiga must be running).
- **Configure SMTP** — set or change the SMTP server used for outgoing email.

## Documentation

- [Taiga user documentation](https://community.taiga.io/) — usage and features.
- [Taiga technical docs](https://docs.taiga.io/) — configuration reference.
- [Upstream Docker repository](https://github.com/taigaio/taiga-docker).
