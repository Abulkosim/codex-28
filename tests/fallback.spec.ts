import { test, expect } from '@playwright/test'

test('without WebGL or storage, all five worlds render and project export is available', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (name: string, ...args: unknown[]) {
        return name.includes('webgl') ? null : Reflect.apply(original, this, [name, ...args])
      },
    })
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await page.goto('/')
  const samples: number[] = []
  for (const name of ['Gas giant', 'Rocky', 'Ice', 'Ocean', 'Lava']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    samples.push(
      await page.locator('.viewport canvas').evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext('2d')!
        const { data } = ctx.getImageData(canvas.width * 0.45, canvas.height * 0.38, 30, 30)
        if (data[3] !== 255) return 0
        return data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0)
      }),
    )
  }
  expect(samples.every((v) => v > 0)).toBe(true)
  expect(new Set(samples).size).toBe(5)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Couldn’t save')
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('button', { name: 'Project', exact: true }).click()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download project' }).click()
  expect((await dl).suggestedFilename()).toBe('Aurelia.orbit.json')
})
