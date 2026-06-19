import { FileHelper, smtpShape, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const shape = z.object({
  // Django SECRET_KEY. Shared by taiga-back, taiga-events (token signing) and
  // taiga-protected (signed media URLs) — they MUST agree on this value.
  secretKey: z.string().catch(''),
  // Password for the bundled PostgreSQL 'taiga' role.
  dbPassword: z.string().catch(''),
  // Password for the bundled RabbitMQ 'taiga' user (events broker).
  rabbitmqPassword: z.string().catch(''),
  // Password for the auto-generated Taiga 'admin' superuser.
  adminPassword: z.string().catch(''),
  // SMTP selection (disabled / system / custom). Drives Taiga's EMAIL_* config.
  smtp: smtpShape.catch({ selection: 'disabled', value: {} }),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: 'store.json' },
  shape,
)

export type StoreShape = z.infer<typeof shape>
