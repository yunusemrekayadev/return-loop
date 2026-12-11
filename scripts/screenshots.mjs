import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const base = process.env.RL_BASE_URL ?? 'http://127.0.0.1:4188'
const folder = 'docs/screenshots'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.goto(base + '/en')
  if (await page.getByRole('heading', { name: 'Operator sign-in' }).isVisible()) {
    if (!process.env.RL_TEST_KEY) throw new Error('Set RL_TEST_KEY for this workspace.')
    await page.getByLabel('Workspace key').fill(process.env.RL_TEST_KEY)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.getByRole('heading', { name: 'Container overview' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: folder + '/overview-en.png', fullPage: true })

  await page.getByRole('button', { name: 'Details RL-0142' }).click()
  await page.getByRole('img', { name: 'Container QR label RL-0142' }).waitFor()
  await page.screenshot({ path: folder + '/handoff-en.png' })
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Türkçe', exact: true }).click()
  await page.getByRole('heading', { name: 'Kaplara genel bakış' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: folder + '/overview-tr-mobile.png', fullPage: true })
} finally {
  await browser.close()
}
