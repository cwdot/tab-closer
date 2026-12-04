import { expect, test } from '@playwright/test'

import { fakeState, openPopup, previewTitles, tab } from '../lib/popup'

const TABS = [
  tab(1, 'https://a.com/', { title: 'Standup notes' }),
  tab(2, 'https://b.com/', { title: 'Standup agenda' }),
  tab(3, 'https://c.com/', { title: 'Lunch' }),
]

test('save stores the current filter under the prompted name', async ({ page }) => {
  await openPopup(page, { tabs: TABS })

  await page.locator('.tab[data-mode="title"]').click()
  await page.locator('#title-input').fill('standup')

  page.once('dialog', dialog => dialog.accept('Meetings'))
  await page.locator('#preset-save').click()

  await expect(page.locator('#preset-select')).toHaveValue('Meetings')
  await expect(page.locator('#preset-delete')).toBeEnabled()
  expect((await fakeState(page)).storage.presets).toEqual([
    { name: 'Meetings', filter: { mode: 'title', value: 'standup', regex: false } },
  ])
})

test('selecting a preset applies its filter', async ({ page }) => {
  await openPopup(page, {
    tabs: TABS,
    storage: { presets: [{ name: 'Lunch', filter: { mode: 'title', value: '^lunch$', regex: true } }] },
  })

  await page.locator('#preset-select').selectOption('Lunch')

  await expect(page.locator('.tab.active')).toHaveAttribute('data-mode', 'title')
  await expect(page.locator('#title-input')).toHaveValue('^lunch$')
  await expect(page.locator('#title-regex')).toBeChecked()
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  expect(await previewTitles(page)).toEqual(['Lunch'])
})

test('delete removes the selected preset', async ({ page }) => {
  await openPopup(page, {
    tabs: TABS,
    storage: {
      presets: [
        { name: 'Keep', filter: { mode: 'unique' } },
        { name: 'Drop', filter: { mode: 'duplicates', dupMode: 'url' } },
      ],
    },
  })

  await page.locator('#preset-select').selectOption('Drop')
  await page.locator('#preset-delete').click()

  await expect(page.locator('#preset-select option')).toHaveText(['Load preset…', 'Keep'])
  await expect(page.locator('#preset-delete')).toBeDisabled()
  expect((await fakeState(page)).storage.presets).toEqual([{ name: 'Keep', filter: { mode: 'unique' } }])
})

test('a pending filter from the context menu is applied once and cleared', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://a.com/1'), tab(2, 'https://a.com/2'), tab(3, 'https://b.com/')],
    storage: { pendingFilter: { mode: 'domain', value: 'a.com', regex: false } },
  })

  await expect(page.locator('#domain-input')).toHaveValue('a.com')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect((await fakeState(page)).storage).not.toHaveProperty('pendingFilter')
})
