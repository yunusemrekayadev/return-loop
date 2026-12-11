export default defineNuxtConfig({
  compatibilityDate: '2026-12-11',
  modules: ['@nuxt/eslint'],
  devtools: { enabled: false },
  css: ['~/assets/dashboard.css'],
  runtimeConfig: {
    databaseUrl: '',
    operatorKey: '',
    demoMode: false,
    secureCookies: true,
  },
  nitro: { preset: 'node-server' },
  typescript: { strict: true },
  app: {
    head: {
      title: 'ReturnLoop',
      meta: [
        { name: 'description', content: 'Track reusable packaging pickups and returns across café locations.' },
        { name: 'theme-color', content: '#f8f8fc' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/mark.svg' }],
    },
  },
  routeRules: {
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
        'X-Frame-Options': 'DENY',
        'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      },
    },
    '/api/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/en': { headers: { 'Cache-Control': 'private, no-store' } },
    '/tr': { headers: { 'Cache-Control': 'private, no-store' } },
  },
})
