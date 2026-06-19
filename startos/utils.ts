import { randomBytes } from 'node:crypto'

// All subcontainers share the package's network namespace, so every component
// talks to every other component over 127.0.0.1 on these ports. They must all
// be distinct.
export const uiPort = 8080 // taiga-gateway (nginx) — the web UI we expose
export const frontPort = 9080 // taiga-front (nginx) serving the Angular SPA
export const backPort = 8000 // taiga-back gunicorn (Django API + admin)
export const eventsPort = 8888 // taiga-events websocket server
export const protectedPort = 8003 // taiga-protected (signed media access)
export const postgresPort = 5432
export const rabbitmqPort = 5672

export const postgresUser = 'taiga'
export const postgresDb = 'taiga'
export const rabbitmqUser = 'taiga'
export const rabbitmqVhost = 'taiga'

// Taiga ships no default account; we create this superuser on first boot.
export const adminUsername = 'admin'

// Alphanumeric only: these values land inside connection URIs (postgres, amqp)
// and a Python string literal (admin bootstrap), so we avoid characters that
// would need escaping or percent-encoding.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

export function generatePassword(length = 24): string {
  const bytes = randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length]
  }
  return out
}

export function generateSecretKey(): string {
  return randomBytes(48).toString('base64url')
}
