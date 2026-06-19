export const DEFAULT_LANG = 'en_US'

const dict = {
  // interfaces.ts
  'Web UI': 0,
  'The Taiga web interface': 1,

  // main.ts — health checks
  Database: 2,
  'PostgreSQL is ready': 3,
  'PostgreSQL is not responding': 4,
  'Message Broker': 5,
  'RabbitMQ is ready': 6,
  'RabbitMQ is not responding': 7,
  API: 8,
  'The Taiga API is ready': 9,
  'The Taiga API is starting': 10,
  'Realtime Events': 11,
  'The events server is ready': 12,
  'The events server is not responding': 13,
  'Protected Media': 14,
  'The media server is ready': 15,
  'The media server is not responding': 16,
  Frontend: 17,
  'The frontend is ready': 18,
  'The frontend is not responding': 19,
  'Web Interface': 20,
  'Taiga is ready': 21,
  'Taiga is not responding': 22,

  // actions — admin credentials
  'Get Admin Credentials': 23,
  'Retrieve the Taiga administrator username and password': 24,
  'Admin Credentials': 25,
  'Use these credentials to sign in to Taiga. You can change the password from your profile once signed in.': 26,
  Username: 27,
  Password: 28,
  'Reset Admin Password': 29,
  'Generate a new password for the Taiga "admin" account. Use this to recover a forgotten password. Taiga must be running.': 30,
  'This replaces the current admin password.': 31,
  'The admin password has been reset. Use these credentials to sign in.': 32,

  // actions — SMTP
  'Configure SMTP': 33,
  'Add SMTP credentials so Taiga can send invitation, password-reset, and notification emails. Without SMTP, emails are written to the service logs only.': 34,

  // init
  'Retrieve your Taiga admin password to sign in': 35,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
