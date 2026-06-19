import { sdk } from '../sdk'
import { getAdminCredentials } from './getAdminCredentials'
import { resetAdminPassword } from './resetAdminPassword'
import { manageSmtp } from './manageSmtp'

export const actions = sdk.Actions.of()
  .addAction(getAdminCredentials)
  .addAction(resetAdminPassword)
  .addAction(manageSmtp)
