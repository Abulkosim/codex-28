import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('single file works offline, shared HTML opens in a fresh offline browser', async ({ browser }) => {
  let html = await readFile('dist/Orbit.html', 'utf8')
  for (let pass = 0; pass < 2; pass++) {
    const page = await browser.newPage({ offline: true })
    const otherRequests: string[] = []
    await page.route('**/*', async (route) => {
      if (route.request().isNavigationRequest())
        await route.fulfill({ body: html, contentType: 'text/html' })
      else {
        otherRequests.push(route.request().url())
        await route.abort()
      }
    })
    await page.goto('http://localhost/Orbit.html')
    await expect(page.getByRole('heading')).toHaveText(pass ? 'Saturn & <Io>' : 'Aurelia')
    await expect(page.locator('.types img')).toHaveCount(5)
    expect(
      await page
        .locator('img')
        .evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 10)),
    ).toBe(true)
    expect(otherRequests).toEqual([])
    if (!pass) {
      await page.getByLabel('Rename planet').click()
      await page.getByLabel('Planet name').fill('Saturn & <Io>')
      await page.getByRole('button', { name: 'Rename', exact: true }).click()
      await page.getByRole('button', { name: 'Export' }).click()
      const result = page.waitForEvent('download')
      await page.getByText('Save editable HTML').click()
      html = await readFile(await (await result).path(), 'utf8')
    }
    await page.close()
  }
})
