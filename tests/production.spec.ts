import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeProject } from '../src/world'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const click = (page: Page, name: string) => button(page, name).click()
const select = (page: Page, name: string, value: string) =>
  page.getByRole('combobox', { name, exact: true }).selectOption(value)
async function file(page: Page, action: string) {
  const result = page.waitForEvent('download')
  await click(page, action)
  return readFile(await (await result).path())
}
test('filter presets, set two camera positions, scrub, share and restore a shot', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read'])
  await page.goto('/')
  await click(page, 'Presets')
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('img')).toHaveCount(12)
  await dialog.getByRole('button', { name: 'Lava' }).click()
  await expect(dialog.locator('img')).toHaveCount(2)
  await click(page, 'Nox')
  await expect(page.getByRole('heading')).toHaveText('Nox')
  await click(page, 'Export')
  await click(page, 'Video')
  await select(page, 'Motion', 'Drift')
  await select(page, 'Duration', '4')
  await select(page, 'Frame rate', '30')
  await select(page, 'Frame', '4:5')
  const preview = page.getByLabel('Frame preview')
  await preview.press('Shift+ArrowRight')
  await click(page, 'End')
  await click(page, 'Decrease scale')
  await preview.press('Shift+ArrowUp')
  await click(page, 'Play preview')
  await expect(button(page, 'Pause preview')).toBeVisible()
  await expect
    .poll(async () => Number(await page.getByLabel('Video position').inputValue()))
    .toBeGreaterThan(0)
  await click(page, 'Pause preview')
  await click(page, 'Copy editable link')
  await expect(button(page, 'Link copied')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  const p = decodeProject(url.split('#world=')[1])
  expect(p.shot).toMatchObject({ move: 'Drift', seconds: 4, fps: 30, ratio: '4:5' })
  expect(p.shot!.frame.x).toBeCloseTo(-0.15)
  expect(p.shot!.end.y).toBeCloseTo(-0.13)
  expect(p.shot!.end.zoom).toBeCloseTo(1.11)
  await click(page, 'Close')
  await click(page, 'Save')
  await click(page, 'Randomize')
  await click(page, 'My worlds')
  await page.locator('.tile').first().click()
  await click(page, 'Export')
  await click(page, 'Video')
  await expect(page.getByRole('combobox', { name: 'Motion' })).toHaveValue('Drift')
  await click(page, 'End')
  await expect(page.getByLabel('Frame scale')).toHaveValue('111')
})
test('library backup merges, deduplicates and rejects an invalid restore atomically', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Save')
  await click(page, 'Presets')
  await click(page, 'Alba')
  await click(page, 'Save')
  await click(page, 'My worlds')
  const archive = await file(page, 'Backup')
  const upload = (buffer: Buffer) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name: 'archive.orbit.json', mimeType: 'application/json', buffer })
  await click(page, 'Delete Aurelia')
  await click(page, 'Delete world')
  const bad = JSON.parse(archive.toString())
  bad.worlds.push({ saved: 0, project: {} })
  await upload(Buffer.from(JSON.stringify(bad)))
  await expect(page.getByRole('alert')).toContainText('Can’t read')
  await expect(page.locator('.tile')).toHaveCount(1)
  await upload(archive)
  await expect(page.locator('.tile')).toHaveCount(2)
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Restored 1 world')
  await upload(archive)
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('already')
  await expect(page.locator('.tile')).toHaveCount(2)
})
test('framing in the preview and PNG follows the same placement', async ({ page }) => {
  await page.goto('/')
  await click(page, 'Export')
  await select(page, 'Resolution', '1280')
  await page.getByRole('switch', { name: 'Transparent background' }).click()
  const box = (await page.getByLabel('Frame preview').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.5, { steps: 3 })
  await page.mouse.up()
  const png = await file(page, 'Download PNG')
  const alpha = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas').getContext('2d')!
    ;[0.25, 0.85].forEach((u, i) => c.drawImage(img, u * img.width, 0.5 * img.height, 1, 1, i, 0, 1, 1))
    return [0, 1].map((i) => c.getImageData(i, 0, 1, 1).data[3])
  }, png.toString('base64'))
  expect(alpha).toEqual([0, 255])
})
