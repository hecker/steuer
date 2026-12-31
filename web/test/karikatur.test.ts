import { expect, test, type Page } from '@playwright/test'

/** Die Karikatur auf /warum: öffnet bei Maus, Fokus und Tipp, schließt wieder und bleibt im Bild. */
const teile = (page: Page) => ({ name: page.locator('#merz'), karte: page.locator('.karikatur') })
const imBild = (page: Page) =>
  page.locator('.karikatur').evaluate((k) => {
    const r = k.getBoundingClientRect()
    return r.left >= 0 && r.right <= document.documentElement.clientWidth && document.documentElement.scrollWidth <= innerWidth
  })

test('Tastatur: Fokus zeigt, Escape schließt, Text bleibt lesbar', async ({ page }) => {
  await page.goto('/warum')
  const { name, karte } = teile(page)
  await expect(karte).toBeHidden()
  await expect(page.locator('.karikatur-ort p')).toContainText('der CDU-Politiker Friedrich Merz auf einem Bierdeckel')
  await page.keyboard.press('Shift')
  await name.focus()
  await expect(karte).toBeVisible()
  await expect(name).toHaveAttribute('aria-expanded', 'true')
  await expect(karte).toContainText('Karikatur')
  await page.keyboard.press('Escape')
  await expect(karte).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(karte).toBeVisible()
  await name.blur()
  await expect(karte).toBeHidden()
})

test('Maus: zeigen, Augen folgen, wegbewegen', async ({ page }) => {
  test.skip(test.info().project.use.hasTouch === true, 'ohne Maus')
  await page.goto('/warum')
  const { name, karte } = teile(page)
  await name.hover()
  await expect(karte).toBeVisible()
  expect(await imBild(page)).toBe(true)
  // der Absatz mit dem Hinweis, dass niemand beteiligt ist, bleibt frei
  const unten = await karte.evaluate((k) => k.getBoundingClientRect().bottom)
  expect(unten).toBeLessThan((await name.boundingBox())!.y)
  await karte.hover()
  await page.waitForTimeout(300)
  await expect(karte).toBeVisible()
  await expect(page.locator('[data-augen]')).toHaveAttribute('style', /translate/)
  await page.mouse.move(2, 2)
  await expect(karte).toBeHidden()
})

test('Tipp: öffnet, schließt daneben, ragt bei 320 px nicht heraus', async ({ page }) => {
  test.skip(test.info().project.use.hasTouch !== true, 'nur mit Touch')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/warum')
  const { name, karte } = teile(page)
  await name.tap()
  await expect(karte).toBeVisible()
  expect(await imBild(page)).toBe(true)
  await name.tap()
  await expect(karte).toBeHidden()
  await name.tap()
  await expect(karte).toBeVisible()
  await page.locator('#autor h2').tap()
  await expect(karte).toBeHidden()
})

test('Weniger Bewegung: steht sofort und still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/warum')
  await page.keyboard.press('Shift')
  await teile(page).name.focus()
  await expect(teile(page).karte).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
})
