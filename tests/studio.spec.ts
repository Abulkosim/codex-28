import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { encodeProject, initial } from '../src/world'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}
const click = (page: Page, name: string) => button(page, name).click()
async function getFile(page: Page, name: string) {
  const downloaded = page.waitForEvent('download')
  await click(page, name)
  const file = await downloaded
  return readFile(await file.path())
}
async function rename(page: Page, name: string) {
  await click(page, 'Rename planet')
  await page.getByLabel('Planet name').fill(name)
  await click(page, 'Rename')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
}
test('edit, rotate, save a snapshot, load it again, delete it', async ({ page }) => {
  await page.goto('/')
  await click(page, 'My worlds')
  await expect(page.getByText('No saved worlds yet')).toBeVisible()
  await click(page, 'Close')
  await rename(page, 'Koinot ✨')
  await click(page, 'Ocean')
  await click(page, 'Orbit')
  await page.getByRole('switch', { name: 'Rings' }).click()
  await expect(page.getByRole('slider', { name: 'Ring width' })).toBeDisabled()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('switch', { name: 'Rings' })).toHaveAttribute('aria-checked', 'true')
  await click(page, 'Redo')
  await click(page, 'Scene')
  await page.getByRole('slider', { name: 'Stars' }).press('Home')
  await click(page, 'Surface')
  await click(page, 'Shadow color')
  await page.getByLabel('Hex code').fill('#1c386c')
  await click(page, 'Done')
  await page.mouse.move(380, 350)
  await page.mouse.down()
  await page.mouse.move(465, 380, { steps: 3 })
  await page.mouse.up()
  await click(page, 'Zoom in')
  await click(page, 'Save')
  await click(page, 'Randomize')
  await page.reload()
  await click(page, 'My worlds')
  await page.getByText('Koinot ✨', { exact: true }).click()
  await click(page, 'Export')
  await click(page, 'Project')
  const file = await getFile(page, 'Download project')
  const { world, view } = JSON.parse(file.toString())
  expect(world).toMatchObject({ name: 'Koinot ✨', stars: 0, rings: false, kind: 'ocean' })
  expect(world.colors[0]).toBe('#1c386c')
  expect(view.yaw).not.toBe(0)
  expect(view.zoom).toBeCloseTo(1.1)
  await click(page, 'Close')
  await click(page, 'My worlds')
  await click(page, 'Delete Koinot ✨')
  await click(page, 'Delete world')
  await expect(page.getByText('No saved worlds yet')).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('alert')).toContainText('Can’t read')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'my.orbit.json', mimeType: 'application/json', buffer: file })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('Zoom percentage')).toHaveValue('110%')
})

test('load a shared world and export a transparent 4K PNG', async ({ page }) => {
  const project = { ...initial, world: { ...initial.world, name: 'Toshkent', kind: 'ice' as const } }
  await page.goto('/#world=' + encodeProject(project))
  await expect(page.getByRole('heading')).toHaveText(project.world.name)
  await click(page, 'Export')
  await page.getByLabel('Resolution').selectOption('3840')
  await page.getByRole('switch', { name: 'Transparent background' }).click()
  const png = await getFile(page, 'Download PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([3840, 2160])
  const samples = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const ctx = Object.assign(document.createElement('canvas'), { width: 3, height: 1 }).getContext(
      '2d',
    )!
    ;[0, 1920, 3839].forEach((x, i) => ctx.drawImage(img, x, 1080, 1, 1, i, 0, 1, 1))
    return Array.from(ctx.getImageData(0, 0, 3, 1).data).filter((_, i) => i % 4 === 3)
  }, png.toString('base64'))
  expect(samples).toEqual([0, 255, 0])
})

test('touch layout keeps the editor and focus view usable', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await page.goto('/')
  await button(page, 'Lava').tap()
  await page.getByLabel('Seed', { exact: true }).fill('5432')
  await page.getByLabel('Seed', { exact: true }).press('Enter')
  await expect(page.getByText('Seed 5432', { exact: false })).toBeVisible()
  await button(page, 'Hide controls').tap()
  await button(page, 'Open controls').tap()
  await button(page, 'Focus mode').tap()
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await button(page, 'Exit focus').tap()
  await click(page, 'Save')
  await click(page, 'My worlds')
  await expect(page.locator('.library-grid img')).toBeVisible()
  await page.close()
})

test('play, pause, restore camera and recover after reloading', async ({ page }) => {
  await page.goto('/')
  await expect(button(page, 'Play')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(button(page, 'Pause')).toBeVisible()
  await page.waitForTimeout(350)
  await click(page, 'Pause')
  await click(page, 'Zoom out')
  await click(page, 'Reset view')
  await expect(page.getByLabel('Zoom percentage')).toHaveValue('100%')
  await rename(page, 'Istiqlol')
  await page.reload()
  await expect(page.getByRole('heading')).toHaveText('Istiqlol')
  await page.keyboard.press('?')
  await click(page, 'Dark')
  await click(page, 'Restore original world')
  await expect(page.getByRole('heading')).toHaveText('Aurelia')
  await expect(page.locator('main')).toHaveAttribute('data-theme', 'light')
})
