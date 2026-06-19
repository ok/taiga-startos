import { getAdminCredentials } from '../actions/getAdminCredentials'
import { i18n } from '../i18n'
import { sdk } from '../sdk'

// On install and restore, prompt the user to retrieve the auto-generated admin
// credentials they'll need to sign in for the first time.
export const createAdminTask = sdk.setupOnInit(async (effects, kind) => {
  if (kind === null) return
  await sdk.action.createOwnTask(effects, getAdminCredentials, 'critical', {
    reason: i18n('Retrieve your Taiga admin password to sign in'),
  })
})
