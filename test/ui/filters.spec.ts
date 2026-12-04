import { expect, test } from '@playwright/test'

import { CURRENT_WINDOW, fakeState, openPopup, previewTitles, tab } from '../lib/popup'

const HOUR = 3600e3
const DAY = 24 * HOUR

test('domain input matches the host and its subdomains only', async ({ page }) => {
  await openPopup(page, {
    tabs: [
      tab(1, 'https://example.com/a'),
      tab(2, 'https://docs.example.com/b'),
      tab(3, 'https://notexample.com/c'),
      tab(4, 'https://example.com.evil.net/d'),
    ],
  })

  await page.locator('#domain-input').fill('example.com')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect(await previewTitles(page)).toEqual(['tab 1', 'tab 2'])
})

test('domain regex matches hostnames and flags an invalid pattern', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://foo.com/'), tab(2, 'https://bar.com/'), tab(3, 'https://baz.org/')],
  })

  await page.locator('#domain-regex').check()
  await page.locator('#domain-input').fill('^(foo|bar)\\.com$')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect(await previewTitles(page)).toEqual(['tab 1', 'tab 2'])

  await page.locator('#domain-input').fill('(')
  await expect(page.locator('#domain-input')).toHaveClass(/invalid/)
  await expect(page.locator('#match-count')).toHaveText('0 tabs match')
})

test('top domains lists hosts with more than one tab, busiest first', async ({ page }) => {
  await openPopup(page, {
    tabs: [
      tab(1, 'https://a.com/1'),
      tab(2, 'https://b.com/1'),
      tab(3, 'https://b.com/2'),
      tab(4, 'https://b.com/3'),
      tab(5, 'https://c.com/1'),
      tab(6, 'https://c.com/2'),
    ],
  })

  await expect(page.locator('#top-domains-list .host')).toHaveText(['b.com', 'c.com'])
  await expect(page.locator('#top-domains-list .count')).toHaveText(['3', '2'])

  await page.locator('#top-domains-list li', { hasText: 'c.com' }).click()
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect(await previewTitles(page)).toEqual(['tab 5', 'tab 6'])
  await expect(page.locator('#domain-select-all')).toHaveJSProperty('indeterminate', true)

  await page.locator('#domain-select-all').check()
  await expect(page.locator('#match-count')).toHaveText('5 tabs match')
})

test('top domains shows a placeholder when no host has two tabs', async ({ page }) => {
  await openPopup(page, { tabs: [tab(1, 'https://a.com/'), tab(2, 'https://b.com/')] })

  await expect(page.locator('#top-domains-list li')).toHaveText(['no domain has more than one tab'])
  await expect(page.locator('#domain-select-all')).toBeDisabled()
})

test('duplicates by exact URL keep the most recently used tab', async ({ page }) => {
  const now = Date.now()
  await openPopup(page, {
    tabs: [
      tab(1, 'https://a.com/x', { lastAccessed: now - 3 * HOUR }),
      tab(2, 'https://a.com/x', { lastAccessed: now - HOUR }),
      tab(3, 'https://a.com/x', { lastAccessed: now - 2 * HOUR }),
      tab(4, 'https://a.com/x?q=1', { lastAccessed: now }),
    ],
  })

  await page.locator('.tab[data-mode="duplicates"]').click()
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect(await previewTitles(page)).toEqual(['tab 3', 'tab 1'])

  await page.locator('#dup-mode').selectOption('url-noquery')
  await expect(page.locator('#match-count')).toHaveText('3 tabs match')
  expect(await previewTitles(page)).toEqual(['tab 2', 'tab 3', 'tab 1'])
})

test('duplicates by title', async ({ page }) => {
  await openPopup(page, {
    tabs: [
      tab(1, 'https://a.com/', { title: 'Inbox', lastAccessed: 2 }),
      tab(2, 'https://b.com/', { title: ' Inbox ', lastAccessed: 1 }),
      tab(3, 'https://c.com/', { title: 'Other' }),
    ],
  })

  await page.locator('.tab[data-mode="duplicates"]').click()
  await page.locator('#dup-mode').selectOption('title')
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  await expect(page.locator('#preview-list .url')).toHaveText(['https://b.com/'])
})

test('unique lists tabs that are alone on their domain', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://a.com/1'), tab(2, 'https://a.com/2'), tab(3, 'https://b.com/'), tab(4, 'about:blank')],
  })

  await page.locator('.tab[data-mode="unique"]').click()
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  expect(await previewTitles(page)).toEqual(['tab 3'])
})

test('title matches by substring or regex', async ({ page }) => {
  await openPopup(page, {
    tabs: [
      tab(1, 'https://a.com/', { title: 'Pull Request #12' }),
      tab(2, 'https://b.com/', { title: 'pull request #13' }),
      tab(3, 'https://c.com/', { title: 'Issue #14' }),
    ],
  })

  await page.locator('.tab[data-mode="title"]').click()
  await page.locator('#title-input').fill('pull request')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')

  await page.locator('#title-regex').check()
  await page.locator('#title-input').fill('#1[34]$')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
  expect(await previewTitles(page)).toEqual(['pull request #13', 'Issue #14'])
})

test('age matches tabs not used within the window', async ({ page }) => {
  const now = Date.now()
  await openPopup(page, {
    tabs: [
      tab(1, 'https://a.com/', { lastAccessed: now - 10 * DAY }),
      tab(2, 'https://b.com/', { lastAccessed: now - 3 * HOUR }),
      tab(3, 'https://c.com/', { lastAccessed: now - 10 * 60e3 }),
    ],
  })

  await page.locator('.tab[data-mode="age"]').click()
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  expect(await previewTitles(page)).toEqual(['tab 1'])

  await page.locator('#age-unit').selectOption('hours')
  await page.locator('#age-input').fill('1')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')
})

test('pinned tabs are never matched', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://a.com/1', { pinned: true }), tab(2, 'https://a.com/2')],
  })

  await page.locator('#domain-input').fill('a.com')
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  expect(await previewTitles(page)).toEqual(['tab 2'])
})

test('current window only limits matches and is remembered', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://a.com/1'), tab(2, 'https://a.com/2', { windowId: CURRENT_WINDOW + 1 })],
  })

  await page.locator('#domain-input').fill('a.com')
  await expect(page.locator('#match-count')).toHaveText('2 tabs match')

  await page.locator('#current-window-only').check()
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  expect((await fakeState(page)).storage.currentWindowOnly).toBe(true)
})

test('close removes only the checked tabs', async ({ page }) => {
  await openPopup(page, {
    tabs: [tab(1, 'https://a.com/1'), tab(2, 'https://a.com/2'), tab(3, 'https://a.com/3'), tab(4, 'https://b.com/')],
  })

  const button = page.locator('#close-btn')
  await expect(button).toBeDisabled()
  await expect(button).toHaveText('Close selected')

  await page.locator('#domain-input').fill('a.com')
  await expect(button).toHaveText('Close 3 tabs')

  await page.locator('#preview-list li', { hasText: 'tab 2' }).locator('input').uncheck()
  await expect(button).toHaveText('Close 2 tabs')
  await expect(page.locator('#select-all')).not.toBeChecked()

  await button.click()
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
  const state = await fakeState(page)
  expect(state.removed).toEqual([1, 3])
  expect(state.tabs.map(t => t.id)).toEqual([2, 4])
})

test('select all toggles every match', async ({ page }) => {
  await openPopup(page, { tabs: [tab(1, 'https://a.com/1'), tab(2, 'https://a.com/2')] })

  await page.locator('#domain-input').fill('a.com')
  await expect(page.locator('#close-btn')).toHaveText('Close 2 tabs')

  await page.locator('#select-all').uncheck()
  await expect(page.locator('#close-btn')).toBeDisabled()
  await expect(page.locator('#preview-list input:checked')).toHaveCount(0)

  await page.locator('#select-all').check()
  await expect(page.locator('#close-btn')).toHaveText('Close 2 tabs')
})

test('mode query parameter opens that mode', async ({ page }) => {
  await openPopup(page, { tabs: [tab(1, 'https://a.com/')], query: '?mode=unique' })

  await expect(page.locator('.tab.active')).toHaveAttribute('data-mode', 'unique')
  await expect(page.locator('#match-count')).toHaveText('1 tab match')
})
