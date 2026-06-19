import { sdk } from '../sdk'
import { storeJson } from '../fileModels/store.json'
import { generatePassword, generateSecretKey } from '../utils'

// Generate the long-lived secrets once, on install. They are persisted to the
// volume so they survive restarts and updates. The admin account is created
// from adminPassword on first boot (see main.ts).
export const seedStore = sdk.setupOnInit(async (effects, kind) => {
  if (kind !== 'install') return
  await storeJson.merge(effects, {
    secretKey: generateSecretKey(),
    dbPassword: generatePassword(),
    rabbitmqPassword: generatePassword(),
    adminPassword: generatePassword(20),
    smtp: { selection: 'disabled', value: {} },
  })
})
