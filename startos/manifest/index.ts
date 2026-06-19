import { setupManifest } from '@start9labs/start-sdk'
import { long, short, alertInstall } from './i18n'

export const manifest = setupManifest({
  id: 'taiga',
  title: 'Taiga',
  // The bundle includes the AGPL-3.0 taiga-front; the rest of Taiga (back,
  // events, protected, the docker orchestration) is MPL-2.0. AGPL governs the
  // combined distribution.
  license: 'AGPL-3.0-only',
  packageRepo: 'https://github.com/Start9Labs/taiga-startos',
  upstreamRepo: 'https://github.com/taigaio/taiga-docker',
  marketingUrl: 'https://www.taiga.io/',
  donationUrl: null,
  description: { short, long },
  volumes: ['main'],
  // All images are pinned to the coordinated Taiga 6.9.0 release. taigaio
  // publishes amd64 only, so the whole package is x86_64-only.
  images: {
    'taiga-back': {
      source: { dockerTag: 'taigaio/taiga-back:6.9.0' },
      arch: ['x86_64'],
    },
    'taiga-front': {
      source: { dockerTag: 'taigaio/taiga-front:6.9.0' },
      arch: ['x86_64'],
    },
    'taiga-events': {
      source: { dockerTag: 'taigaio/taiga-events:6.9.0' },
      arch: ['x86_64'],
    },
    'taiga-protected': {
      source: { dockerTag: 'taigaio/taiga-protected:6.9.0' },
      arch: ['x86_64'],
    },
    // Taiga has no embedded datastore: it requires PostgreSQL and a message
    // broker for realtime events. We run both as bundled subcontainers.
    postgres: {
      source: { dockerTag: 'postgres:15-alpine' },
      arch: ['x86_64'],
    },
    rabbitmq: {
      source: { dockerTag: 'rabbitmq:3.8-alpine' },
      arch: ['x86_64'],
    },
    // nginx reverse proxy that ties the components together (the upstream
    // "taiga-gateway"). This is the entrypoint StartOS exposes as the UI.
    gateway: {
      source: { dockerTag: 'nginx:1.27-alpine' },
      arch: ['x86_64'],
    },
  },
  alerts: {
    install: alertInstall,
    update: null,
    uninstall: null,
    restore: null,
    start: null,
    stop: null,
  },
  dependencies: {},
})
