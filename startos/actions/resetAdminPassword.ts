import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { storeJson } from '../fileModels/store.json'
import {
  adminUsername,
  generatePassword,
  postgresDb,
  postgresPort,
  postgresUser,
} from '../utils'

const backDir = '/taiga-back'
const pythonBin = '/opt/venv/bin/python'

export const resetAdminPassword = sdk.Action.withoutInput(
  'reset-admin-password',

  async () => ({
    name: i18n('Reset Admin Password'),
    description: i18n(
      'Generate a new password for the Taiga "admin" account. Use this to recover a forgotten password. Taiga must be running.',
    ),
    warning: i18n('This replaces the current admin password.'),
    allowedStatuses: 'only-running',
    group: null,
    visibility: 'enabled',
  }),

  async ({ effects }) => {
    const adminPassword = generatePassword(20)
    const store = await storeJson.read((s) => s).once()
    const dbPassword = store?.dbPassword ?? ''
    const secretKey = store?.secretKey ?? ''

    const script = `from django.contrib.auth import get_user_model
U = get_user_model()
u, _ = U.objects.get_or_create(username="${adminUsername}", defaults={"email": "${adminUsername}@taiga.local", "full_name": "Administrator", "is_active": True})
u.is_superuser = True
u.is_staff = True
u.is_active = True
u.set_password("${adminPassword}")
u.save()
`

    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'taiga-back' },
      null,
      'reset-admin-password',
      async (sub) => {
        await sub.execFail([pythonBin, 'manage.py', 'shell', '-c', script], {
          cwd: backDir,
          env: {
            POSTGRES_DB: postgresDb,
            POSTGRES_USER: postgresUser,
            POSTGRES_PASSWORD: dbPassword,
            POSTGRES_HOST: '127.0.0.1',
            POSTGRES_PORT: `${postgresPort}`,
            TAIGA_SECRET_KEY: secretKey,
            DJANGO_SETTINGS_MODULE: 'settings.config',
          },
        })
      },
    )

    await storeJson.merge(effects, { adminPassword })

    return {
      version: '1',
      title: i18n('Admin Credentials'),
      message: i18n(
        'The admin password has been reset. Use these credentials to sign in.',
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
            value: adminPassword,
            masked: true,
            copyable: true,
            qr: false,
          },
        ],
      },
    }
  },
)
