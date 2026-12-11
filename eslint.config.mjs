import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['test-results/**', 'playwright-report/**', 'coverage/**'],
})
