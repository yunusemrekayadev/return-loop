import { randomInt } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { toBuffer } from 'qrcode'

async function openWorkspace(page: Page) {
  await page.goto('/en')
  if (await page.getByRole('heading', { name: 'Operator sign-in' }).isVisible()) {
    const key = process.env.RL_TEST_KEY
    if (!key) throw new Error('Set RL_TEST_KEY for the disposable operator account.')
    await page.getByLabel('Workspace key').fill(key)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: 'Container overview' })).toBeVisible()
}

async function audit(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([])
}

test('supports language switches, keyboard navigation and mobile inventory', async ({ page }) => {
  await openWorkspace(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Container overview' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await audit(page)

  await page.getByRole('searchbox', { name: 'Search containers' }).fill('RL-0142')
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2)
  await page.getByRole('table').getByRole('button', { name: 'RL-0142', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Container QR label RL-0142' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Türkçe', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr')
  await expect(page.getByRole('heading', { name: 'Kaplara genel bakış' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await audit(page)
})

test('registers a container, reads a QR image and records a cross-location return', async ({ page }) => {
  await openWorkspace(page)
  const code = 'RL-' + randomInt(1_000_000, 10_000_000)
  await page.getByRole('button', { name: 'Register container' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Container code').fill(code)
  await dialog.getByLabel('Location', { exact: true }).selectOption('moda')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: code })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Scan a container' }).click()
  dialog = page.getByRole('dialog')
  const url = new URL('/en?container=' + code, page.url()).href
  const qr = await toBuffer(url, { width: 280 })
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: qr })
  await expect(dialog.getByRole('heading', { name: code })).toBeVisible()
  await dialog.getByRole('button', { name: 'Record pickup' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Handoff recorded.')
  await dialog.getByLabel('Return location').selectOption('galata')
  await dialog.getByRole('button', { name: 'Record return' }).click()
  await expect(dialog.getByRole('button', { name: 'Record pickup' })).toBeVisible()
  await expect(dialog.getByLabel('Pickup location')).toHaveValue('galata')
  await dialog.getByRole('button', { name: 'View full container history' }).click()
  await expect(page.getByRole('heading', { name: 'Movement history' })).toBeVisible()
  await expect(page.locator('.full-history .movement-list li')).toHaveCount(3)
  await expect(page.locator('.full-history .movement-list li').first()).toContainText('Returned ' + code)
})

test('looks up a QR code from the camera stream and releases the track after scanning', async ({ page }) => {
  const qr = await toBuffer('RL-0142', { width: 360 })
  await page.addInitScript((source) => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 360
        canvas.height = 360
        const context = canvas.getContext('2d')!
        const image = new Image()
        image.src = source
        await image.decode()
        const stream = canvas.captureStream(12)
        const track = stream.getVideoTracks()[0]!
        Object.assign(window, { returnLoopFixtureTrack: track })
        const pump = () => {
          if (track.readyState !== 'live') return
          context.drawImage(image, 0, 0)
          requestAnimationFrame(pump)
        }
        pump()
        return stream
      },
    })
  }, 'data:image/png;base64,' + qr.toString('base64'))

  await openWorkspace(page)
  await page.getByRole('button', { name: 'Scan a container' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Use camera' }).click()
  await expect(dialog.getByRole('heading', { name: 'RL-0142' })).toBeVisible()
  const state = await page.evaluate(() => (window as unknown as { returnLoopFixtureTrack: MediaStreamTrack }).returnLoopFixtureTrack.readyState)
  expect(state).toBe('ended')
})
