import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { storeJson } from '../fileModels/store.json'
import { adminUsername } from '../utils'

export const getAdminCredentials = sdk.Action.withoutInput(
  'get-admin-credentials',

  async () => ({
    name: i18n('Get Admin Credentials'),
    description: i18n('Retrieve the Taiga administrator username and password'),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  async ({ effects }) => {
    const adminPassword = await storeJson.read((s) => s.adminPassword).once()

    return {
      version: '1',
      title: i18n('Admin Credentials'),
      message: i18n(
        'Use these credentials to sign in to Taiga. You can change the password from your profile once signed in.',
      ),
      result: {
        type: 'group',
        value: [
          {
            type: 'single',
            name: i18n('Username'),
            description: null,
            value: adminUsername,
            masked: false,
            copyable: true,
            qr: false,
          },
          {
            type: 'single',
            name: i18n('Password'),
            description: null,
            value: adminPassword || 'UNKNOWN',
            masked: true,
            copyable: true,
            qr: false,
          },
        ],
      },
    }
  },
)
