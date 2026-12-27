import { expect, test } from '@playwright/test'

test('HSV controls keep hue through grayscale and commit one undoable change', async ({ page }) => {
  await page.goto('/')
  const shadow = page.getByRole('button', { name: 'Shadow color' })
  const hex = page.getByLabel('Hex code')
  const plane = page.getByRole('slider', { name: 'Saturation and value' })
  const hue = page.getByRole('slider', { name: 'Hue' })
  await shadow.click()
  const original = await hex.inputValue()
  await hex.fill(' 0f0 ')
  await expect(hue).toHaveValue('120')
  await plane.press('Home')
  await expect(hex).toHaveValue('#ffffff')
  await hue.press('ArrowRight')
  await expect(hue).toHaveValue('121')
  await plane.press('End')
  await expect(hex).toHaveValue('#00ff04')
  await plane.press('Shift+ArrowDown')
  await expect(page.getByRole('spinbutton', { name: 'Value' })).toHaveValue('90')
  await page.getByRole('spinbutton', { name: 'Hue' }).fill('240')
  await page.getByRole('spinbutton', { name: 'Value' }).fill('100')
  await expect(hex).toHaveValue('#0000ff')
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(hex).toHaveValue(original)
  await hex.fill('xyz')
  await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled()
  await hex.fill('  #17BBAA  ')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(shadow).toHaveAttribute('title', /#17BBAA/)
  await expect(shadow).toBeFocused()
  await page.getByRole('button', { name: 'Undo' }).click()
  await shadow.click()
  await expect(hex).toHaveValue(original)
})

test('Escape, backdrop and close discard edits without creating undo history', async ({ page }) => {
  await page.goto('/')
  const swatch = page.getByRole('button', { name: 'Midtone color' })
  const title = await swatch.getAttribute('title')
  const dialog = page.getByRole('dialog')
  for (const close of [
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(5, 5),
    () => dialog.getByRole('button', { name: 'Close' }).click(),
  ]) {
    await swatch.click()
    await dialog.getByRole('button', { name: '#e89760' }).click()
    await expect(page.getByLabel('Hex code')).toHaveValue('#e89760')
    await close()
    await expect(dialog).toHaveCount(0)
    await expect(swatch).toHaveAttribute('title', title!)
    await expect(swatch).toBeFocused()
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  }
})

test('touch selection works on a small screen without an eyedropper', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
  })
  await page.addInitScript(() => Object.defineProperty(window, 'EyeDropper', { value: undefined }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Orbit', exact: true }).tap()
  const ring = page.getByRole('button', { name: 'Ring color' })
  await ring.tap()
  await expect(page.getByRole('button', { name: 'Eyedropper' })).toHaveCount(0)
  await page.getByRole('slider', { name: 'Saturation and value' }).tap()
  await expect(page.getByRole('spinbutton', { name: 'Saturation' })).toHaveValue('50')
  const selected = await page.getByLabel('Hex code').inputValue()
  const done = page.getByRole('button', { name: 'Done' })
  await expect(done).toBeInViewport({ ratio: 1 })
  await done.tap()
  await expect(ring).toHaveAttribute('title', 'Ring color · ' + selected.toUpperCase())
  await page.close()
})

test('keyboard navigation, eyedropper sampling and a captured pointer drag', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'EyeDropper', {
      value: class {
        async open() {
          return { sRGBHex: '#00FFFF' }
        }
      },
    }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Scene' }).click()
  await page.getByRole('button', { name: 'Nebula color' }).click()
  const hex = page.getByLabel('Hex code')
  await page.getByRole('button', { name: 'Eyedropper' }).click()
  await expect(hex).toHaveValue('#00FFFF')
  const plane = page.getByRole('slider', { name: 'Saturation and value' })
  const box = await plane.boundingBox()
  if (!box) throw new Error('Color plane is hidden')
  await page.mouse.move(box.x + 50, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 20, box.y + box.height + 10, { steps: 3 })
  await page.mouse.up()
  await expect(hex).toHaveValue('#000000')
  await page.getByRole('spinbutton', { name: 'Value' }).press('Tab')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(hex).toHaveValue('#367f8c')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Restore', exact: true })).toBeFocused()
})
