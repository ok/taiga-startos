import { writeFile } from 'node:fs/promises'
import { T } from '@start9labs/start-sdk'
import { i18n } from './i18n'
import { sdk } from './sdk'
import { storeJson } from './fileModels/store.json'
import {
  adminUsername,
  backPort,
  eventsPort,
  frontPort,
  postgresDb,
  postgresPort,
  postgresUser,
  protectedPort,
  rabbitmqPort,
  rabbitmqUser,
  rabbitmqVhost,
  uiPort,
} from './utils'

const backDir = '/taiga-back'
const pythonBin = '/opt/venv/bin/python'
const gunicornBin = '/opt/venv/bin/gunicorn'

// Volume layout. taiga-back writes collected static assets and uploaded media
// here; the gateway nginx serves both back to the browser, so they live on a
// shared volume that both subcontainers mount.
const staticMountpoint = `${backDir}/static`
const mediaMountpoint = `${backDir}/media`
const pgDataMountpoint = '/var/lib/postgresql/data'
const gatewayStaticMountpoint = '/taiga/static'
const gatewayMediaMountpoint = '/taiga/media'

// A settings module layered on top of the image's stock settings.config. We
// only override the two URLs that would otherwise bake in a single domain:
// StartOS serves Taiga on many origins at once (.local, .onion, LAN IP), so
// relative media/static URLs let attachments and assets resolve against
// whatever origin the browser is actually using.
const startosSettings = `from .config import *  # noqa
MEDIA_URL = "/media/"
STATIC_URL = "/static/"
`

// nginx config for taiga-front: identical to upstream except it listens on
// frontPort (the gateway owns the UI port, so the SPA server moves aside).
function frontConf(): string {
  return `server {
    listen ${frontPort} default_server;

    client_max_body_size 100M;
    charset utf-8;

    location / {
        alias /usr/share/nginx/html/;
        index index.html;
        try_files $uri $uri/ index.html =404;
    }
}
`
}

// The upstream "taiga-gateway" reverse proxy, with the docker service hostnames
// rewritten to 127.0.0.1 (all subcontainers share the network namespace) and
// listening on the port StartOS exposes.
function gatewayConf(): string {
  return `server {
    listen ${uiPort} default_server;

    client_max_body_size 100M;
    charset utf-8;

    # Frontend
    location / {
        proxy_pass http://127.0.0.1:${frontPort}/;
        proxy_pass_header Server;
        proxy_set_header Host $http_host;
        proxy_redirect off;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Scheme $scheme;
    }

    # API
    location /api/ {
        proxy_pass http://127.0.0.1:${backPort}/api/;
        proxy_pass_header Server;
        proxy_set_header Host $http_host;
        proxy_redirect off;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Scheme $scheme;
    }

    # Django admin
    location /admin/ {
        proxy_pass http://127.0.0.1:${backPort}/admin/;
        proxy_pass_header Server;
        proxy_set_header Host $http_host;
        proxy_redirect off;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Scheme $scheme;
    }

    # Static
    location /static/ {
        alias /taiga/static/;
    }

    # Protected media (served internally after taiga-protected validates a token)
    location /_protected/ {
        internal;
        alias /taiga/media/;
        add_header Content-disposition "attachment";
    }

    # Unprotected exports
    location /media/exports/ {
        alias /taiga/media/exports/;
        add_header Content-disposition "attachment";
    }

    # Media
    location /media/ {
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Scheme $scheme;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_pass http://127.0.0.1:${protectedPort}/;
        proxy_redirect off;
    }

    # Realtime events (websockets)
    location /events {
        proxy_pass http://127.0.0.1:${eventsPort}/events;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_connect_timeout 7d;
        proxy_send_timeout 7d;
        proxy_read_timeout 7d;
    }
}
`
}

// Map resolved SMTP credentials to Taiga's Django EMAIL_* settings. With no
// SMTP configured, Taiga writes emails to the log (console backend).
function emailEnv(smtp: T.SmtpValue | null): Record<string, string> {
  if (!smtp) {
    return { EMAIL_BACKEND: 'django.core.mail.backends.console.EmailBackend' }
  }
  return {
    EMAIL_BACKEND: 'django.core.mail.backends.smtp.EmailBackend',
    EMAIL_HOST: smtp.host,
    EMAIL_PORT: `${smtp.port}`,
    EMAIL_HOST_USER: smtp.username,
    EMAIL_HOST_PASSWORD: smtp.password ?? '',
    DEFAULT_FROM_EMAIL: smtp.from,
    EMAIL_USE_TLS: smtp.security === 'starttls' ? 'True' : 'False',
    EMAIL_USE_SSL: smtp.security === 'tls' ? 'True' : 'False',
  }
}

export const main = sdk.setupMain(async ({ effects }) => {
  const store = await storeJson.read((s) => s).const(effects)
  const secretKey = store?.secretKey ?? ''
  const dbPassword = store?.dbPassword ?? ''
  const rabbitmqPassword = store?.rabbitmqPassword ?? ''
  const adminPassword = store?.adminPassword ?? ''

  // The first address StartOS assigned to the 'ui' interface. Taiga is served
  // origin-agnostically (relative URLs), so this only seeds the absolute links
  // that go into outgoing emails and Django's SITES config.
  const addresses =
    (await sdk.serviceInterface
      .getOwn(effects, 'ui', (i) => i?.addressInfo?.format('urlstring') ?? [])
      .const()) ?? []
  const primary = addresses[0] ?? `http://127.0.0.1:${uiPort}`
  let sitesScheme = 'http'
  let sitesDomain = `127.0.0.1:${uiPort}`
  try {
    const parsed = new URL(primary)
    sitesScheme = parsed.protocol.replace(':', '')
    sitesDomain = parsed.host
  } catch {}

  // Resolve SMTP from the store selection (disabled / system / custom).
  const smtpSel = store?.smtp
  let smtp: T.SmtpValue | null = null
  if (smtpSel?.selection === 'system') {
    smtp = await sdk.getSystemSmtp(effects).const()
    if (smtp && smtpSel.value.customFrom) {
      smtp = { ...smtp, from: smtpSel.value.customFrom }
    }
  } else if (smtpSel?.selection === 'custom') {
    const p = smtpSel.value.provider.value
    smtp = {
      host: p.host,
      port: parseInt(p.security.value.port, 10),
      from: p.from,
      username: p.username,
      password: p.password ?? null,
      security: p.security.selection,
    }
  }

  // Shared environment for taiga-back (API, prep, admin bootstrap). A single
  // bundled RabbitMQ serves the events push backend, so both host vars point at
  // 127.0.0.1. CELERY_ENABLED=False runs background tasks synchronously in the
  // web process, so we ship no separate worker.
  const backEnv: Record<string, string> = {
    POSTGRES_DB: postgresDb,
    POSTGRES_USER: postgresUser,
    POSTGRES_PASSWORD: dbPassword,
    POSTGRES_HOST: '127.0.0.1',
    POSTGRES_PORT: `${postgresPort}`,
    TAIGA_SECRET_KEY: secretKey,
    TAIGA_SITES_SCHEME: sitesScheme,
    TAIGA_SITES_DOMAIN: sitesDomain,
    TAIGA_SUBPATH: '',
    DJANGO_SETTINGS_MODULE: 'settings.startos',
    RABBITMQ_USER: rabbitmqUser,
    RABBITMQ_PASS: rabbitmqPassword,
    TAIGA_EVENTS_RABBITMQ_HOST: '127.0.0.1',
    TAIGA_ASYNC_RABBITMQ_HOST: '127.0.0.1',
    CELERY_ENABLED: 'False',
    PUBLIC_REGISTER_ENABLED: 'False',
    ENABLE_TELEMETRY: 'False',
    // StartOS serves over plain HTTP on some origins (.onion, LAN IP), so the
    // Django admin's session/CSRF cookies must not require a secure connection.
    SESSION_COOKIE_SECURE: 'False',
    CSRF_COOKIE_SECURE: 'False',
    ...emailEnv(smtp),
  }

  // --- Subcontainers -------------------------------------------------------

  const postgresSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'postgres' },
    sdk.Mounts.of().mountVolume({
      volumeId: 'main',
      subpath: 'postgres',
      mountpoint: pgDataMountpoint,
      readonly: false,
    }),
    'taiga-postgres',
  )

  // RabbitMQ holds only transient event messages, so it runs without a volume
  // and re-creates its user/vhost from these vars on every boot.
  const rabbitmqSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'rabbitmq' },
    null,
    'taiga-rabbitmq',
  )

  const backSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'taiga-back' },
    sdk.Mounts.of()
      .mountVolume({
        volumeId: 'main',
        subpath: 'static',
        mountpoint: staticMountpoint,
        readonly: false,
      })
      .mountVolume({
        volumeId: 'main',
        subpath: 'media',
        mountpoint: mediaMountpoint,
        readonly: false,
      }),
    'taiga-back',
  )
  await writeFile(
    `${backSub.rootfs}${backDir}/settings/startos.py`,
    startosSettings,
  )

  const eventsSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'taiga-events' },
    null,
    'taiga-events',
  )

  const protectedSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'taiga-protected' },
    null,
    'taiga-protected',
  )

  const frontSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'taiga-front' },
    null,
    'taiga-front',
  )
  await writeFile(
    `${frontSub.rootfs}/etc/nginx/conf.d/default.conf`,
    frontConf(),
  )

  const gatewaySub = await sdk.SubContainer.of(
    effects,
    { imageId: 'gateway' },
    sdk.Mounts.of()
      .mountVolume({
        volumeId: 'main',
        subpath: 'static',
        mountpoint: gatewayStaticMountpoint,
        readonly: true,
      })
      .mountVolume({
        volumeId: 'main',
        subpath: 'media',
        mountpoint: gatewayMediaMountpoint,
        readonly: true,
      }),
    'taiga-gateway',
  )
  await writeFile(
    `${gatewaySub.rootfs}/etc/nginx/conf.d/default.conf`,
    gatewayConf(),
  )

  // Idempotent superuser bootstrap. adminPassword is alphanumeric, so it embeds
  // safely in this Python literal. The password is only set when the account is
  // first created, so a user who later changes it is never overwritten.
  const adminScript = `from django.contrib.auth import get_user_model
U = get_user_model()
u, created = U.objects.get_or_create(username="${adminUsername}", defaults={"email": "${adminUsername}@taiga.local", "full_name": "Administrator", "is_active": True})
if created:
    u.is_superuser = True
    u.is_staff = True
    u.set_password("${adminPassword}")
    u.save()
    print("taiga: created ${adminUsername} user")
else:
    print("taiga: ${adminUsername} user already exists")
`

  // --- Daemons -------------------------------------------------------------

  return (
    sdk.Daemons.of(effects)
      .addDaemon('postgres', {
        subcontainer: postgresSub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
          env: {
            PGDATA: `${pgDataMountpoint}/pgdata`,
            POSTGRES_DB: postgresDb,
            POSTGRES_USER: postgresUser,
            POSTGRES_PASSWORD: dbPassword,
            POSTGRES_INITDB_ARGS: '--data-checksums',
          },
        },
        ready: {
          display: i18n('Database'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, postgresPort, {
              successMessage: i18n('PostgreSQL is ready'),
              errorMessage: i18n('PostgreSQL is not responding'),
            }),
        },
        requires: [],
      })
      .addDaemon('rabbitmq', {
        subcontainer: rabbitmqSub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
          env: {
            RABBITMQ_DEFAULT_USER: rabbitmqUser,
            RABBITMQ_DEFAULT_PASS: rabbitmqPassword,
            RABBITMQ_DEFAULT_VHOST: rabbitmqVhost,
          },
        },
        ready: {
          display: i18n('Message Broker'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, rabbitmqPort, {
              successMessage: i18n('RabbitMQ is ready'),
              errorMessage: i18n('RabbitMQ is not responding'),
            }),
          gracePeriod: 60_000,
        },
        requires: [],
      })
      // Migrations, fixtures, and static collection. Runs on every boot; all
      // steps are idempotent.
      .addOneshot('taiga-prep', {
        subcontainer: backSub,
        exec: {
          command: [
            'bash',
            '-c',
            `${pythonBin} manage.py migrate --noinput && ` +
              `${pythonBin} manage.py loaddata initial_project_templates && ` +
              `${pythonBin} manage.py collectstatic --noinput && ` +
              `mkdir -p ${mediaMountpoint}/exports`,
          ],
          cwd: backDir,
          env: backEnv,
        },
        requires: ['postgres'],
      })
      // One-time admin account creation (skipped if the password isn't seeded).
      .addOneshot('taiga-admin', () =>
        adminPassword
          ? {
              subcontainer: backSub,
              exec: {
                command: [pythonBin, 'manage.py', 'shell', '-c', adminScript],
                cwd: backDir,
                env: backEnv,
              },
              requires: ['taiga-prep'],
            }
          : null,
      )
      .addDaemon('taiga-back', {
        subcontainer: backSub,
        exec: {
          command: [
            gunicornBin,
            'taiga.wsgi:application',
            '--name',
            'taiga_api',
            '--bind',
            `0.0.0.0:${backPort}`,
            '--workers',
            '3',
            '--worker-tmp-dir',
            '/dev/shm',
            '--log-level=info',
            '--access-logfile',
            '-',
          ],
          cwd: backDir,
          runAsInit: true,
          env: backEnv,
        },
        ready: {
          display: i18n('API'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, backPort, {
              successMessage: i18n('The Taiga API is ready'),
              errorMessage: i18n('The Taiga API is starting'),
            }),
          gracePeriod: 90_000,
        },
        requires: ['taiga-prep', 'rabbitmq'],
      })
      .addDaemon('taiga-events', {
        subcontainer: eventsSub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
          env: {
            RABBITMQ_USER: rabbitmqUser,
            RABBITMQ_PASS: rabbitmqPassword,
            TAIGA_SECRET_KEY: secretKey,
            TAIGA_EVENTS_RABBITMQ_HOST: '127.0.0.1',
          },
        },
        ready: {
          display: i18n('Realtime Events'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, eventsPort, {
              successMessage: i18n('The events server is ready'),
              errorMessage: i18n('The events server is not responding'),
            }),
          gracePeriod: 60_000,
        },
        requires: ['rabbitmq'],
      })
      .addDaemon('taiga-protected', {
        subcontainer: protectedSub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
          env: {
            SECRET_KEY: secretKey,
            MAX_AGE: '360',
            TAIGA_SUBPATH: '',
          },
        },
        ready: {
          display: i18n('Protected Media'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, protectedPort, {
              successMessage: i18n('The media server is ready'),
              errorMessage: i18n('The media server is not responding'),
            }),
        },
        requires: [],
      })
      .addDaemon('taiga-front', {
        subcontainer: frontSub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
          env: {
            // Empty URLs make conf.json use relative paths, so the SPA derives
            // its API/websocket origin from the browser location.
            TAIGA_URL: '',
            TAIGA_WEBSOCKETS_URL: '',
            TAIGA_SUBPATH: '',
            PUBLIC_REGISTER_ENABLED: 'false',
            DEFAULT_LANGUAGE: 'en',
            DEBUG: 'false',
          },
        },
        ready: {
          display: i18n('Frontend'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, frontPort, {
              successMessage: i18n('The frontend is ready'),
              errorMessage: i18n('The frontend is not responding'),
            }),
          gracePeriod: 60_000,
        },
        requires: [],
      })
      .addDaemon('taiga-gateway', {
        subcontainer: gatewaySub,
        exec: {
          command: sdk.useEntrypoint(),
          runAsInit: true,
        },
        ready: {
          display: i18n('Web Interface'),
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, uiPort, {
              successMessage: i18n('Taiga is ready'),
              errorMessage: i18n('Taiga is not responding'),
            }),
          gracePeriod: 60_000,
        },
        requires: [
          'taiga-back',
          'taiga-front',
          'taiga-events',
          'taiga-protected',
        ],
      })
  )
})
