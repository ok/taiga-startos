import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const v_6_9_0_0_a0 = VersionInfo.of({
  version: '6.9.0:0-alpha.0',
  releaseNotes: {
    en_US: 'Initial release of Taiga for StartOS',
    es_ES: 'Versión inicial de Taiga para StartOS',
    de_DE: 'Erstveröffentlichung von Taiga für StartOS',
    pl_PL: 'Pierwsze wydanie Taiga dla StartOS',
    fr_FR: 'Version initiale de Taiga pour StartOS',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
