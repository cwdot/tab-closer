import { expect, test, type Page } from '@playwright/test'

import { openPopup, tab, type FakeTab } from '../lib/popup'

// 40 long hostnames with two tabs each: enough to overflow both lists, and long
// enough to overflow the popup's width if anything stops ellipsizing.
function crowdedTabs(): FakeTab[] {
  const tabs: FakeTab[] = []
  for (let i = 0; i < 40; i++) {
    const host = `a-really-long-subdomain-name-number-${i}.some-very-long-domain-name-example.com`
    tabs.push(
      tab(i * 2 + 1, `https://${host}/one/very/long/path/segment/that/keeps/going?query=${'x'.repeat(80)}`, {
        title: `A tab title that is far too long to fit on one line of the popup ${i}`,
      }),
      tab(i * 2 + 2, `https://${host}/two`),
    )
  }
  return tabs
}

const MODES = ['domain', 'duplicates', 'unique', 'title', 'age'] as const

async function selectAllDomains(page: Page): Promise<void> {
  await expect(page.locator('#top-domains-list li')).toHaveCount(40)
  await page.locator('#domain-select-all').check()
  await expect(page.locator('#match-count')).toHaveText('80 tabs match')
}

// Every rendered element that pokes past the popup's right edge.
function overflowingRight(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      if (r.right > document.documentElement.clientWidth + 0.5) {
        out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${el.className}`)
      }
    }
    return out
  })
}

function scrollExtent(page: Page, selector: string) {
  return page.locator(selector).evaluate(el => ({
    overflowX: el.scrollWidth - el.clientWidth,
    overflowY: el.scrollHeight - el.clientHeight,
    scrollTop: el.scrollTop,
  }))
}

test('only the selected mode panel is shown', async ({ page }) => {
  await openPopup(page, { tabs: crowdedTabs() })

  for (const mode of MODES) {
    await page.locator(`.tab[data-mode="${mode}"]`).click()
    for (const other of MODES) {
      const panel = page.locator(`.panel[data-mode="${other}"]`)
      if (other === mode) await expect(panel).toBeVisible()
      else await expect(panel).toBeHidden()
    }
  }
})

test('close button is the first thing in the popup', async ({ page }) => {
  await openPopup(page, { tabs: crowdedTabs() })

  const button = await page.locator('#close-btn').boundingBox()
  const tabs = await page.locator('.tabs').boundingBox()
  expect(button).not.toBeNull()
  expect(tabs).not.toBeNull()
  expect(button!.y).toBeLessThan(tabs!.y)
  expect(button!.y).toBeGreaterThanOrEqual(0)
})

for (const mode of MODES) {
  test(`popup page does not scroll in ${mode} mode`, async ({ page }) => {
    await openPopup(page, { tabs: crowdedTabs() })
    await selectAllDomains(page)
    await page.locator(`.tab[data-mode="${mode}"]`).click()

    const doc = await scrollExtent(page, 'html')
    expect(doc.overflowX).toBeLessThanOrEqual(0)
    expect(doc.overflowY).toBeLessThanOrEqual(0)

    await page.mouse.move(190, 20)
    await page.mouse.wheel(0, 2000)
    await page.mouse.wheel(2000, 0)
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0])
  })

  test(`nothing overflows horizontally in ${mode} mode`, async ({ page }) => {
    await openPopup(page, { tabs: crowdedTabs() })
    await selectAllDomains(page)
    await page.locator(`.tab[data-mode="${mode}"]`).click()

    expect(await overflowingRight(page)).toEqual([])
    expect((await scrollExtent(page, '.preview')).overflowX).toBeLessThanOrEqual(0)
    if (mode === 'domain') {
      expect((await scrollExtent(page, '#top-domains-list')).overflowX).toBeLessThanOrEqual(0)
    }
  })
}

test('domain list scrolls on its own and the close button stays put', async ({ page }) => {
  await openPopup(page, { tabs: crowdedTabs() })
  await selectAllDomains(page)

  const button = page.locator('#close-btn')
  await expect(button).toHaveText('Close 80 tabs')
  const before = await button.boundingBox()

  const list = page.locator('#top-domains-list')
  expect((await scrollExtent(page, '#top-domains-list')).overflowY).toBeGreaterThan(0)
  // The list itself fits in the popup; only its contents overflow.
  const box = await list.boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(580)
  // Enough rows to be usable, not squeezed to a sliver.
  expect(box!.height).toBeGreaterThanOrEqual(100)

  await list.hover()
  await page.mouse.wheel(0, 400)
  await expect.poll(async () => (await scrollExtent(page, '#top-domains-list')).scrollTop).toBeGreaterThan(0)

  expect(await button.boundingBox()).toEqual(before)
  await expect(button).toBeInViewport({ ratio: 1 })
})

test('preview list scrolls on its own and the close button stays put', async ({ page }) => {
  await openPopup(page, { tabs: crowdedTabs() })
  await selectAllDomains(page)

  const button = page.locator('#close-btn')
  const before = await button.boundingBox()

  const preview = page.locator('.preview')
  expect((await scrollExtent(page, '.preview')).overflowY).toBeGreaterThan(0)

  await preview.hover()
  await page.mouse.wheel(0, 400)
  await expect.poll(async () => (await scrollExtent(page, '.preview')).scrollTop).toBeGreaterThan(0)

  expect(await button.boundingBox()).toEqual(before)
  await expect(button).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.preview-header')).toBeInViewport({ ratio: 1 })
})
