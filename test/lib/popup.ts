import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, type Page } from '@playwright/test'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const ORIGIN = 'http://tab-closer.test'
const SERVED = new Set(['popup.html', 'popup.css', 'popup.js'])
const VERSION: string = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).version

export const CURRENT_WINDOW = 1

export interface FakeTab {
  id: number
  url: string
  title?: string
  windowId?: number
  pinned?: boolean
  lastAccessed?: number
}

export interface PopupOptions {
  tabs: FakeTab[]
  storage?: Record<string, unknown>
  query?: string
}

export interface FakeState {
  tabs: FakeTab[]
  storage: Record<string, unknown>
  removed: number[]
}

// Loads popup.html with `browser` replaced by an in-page fake holding `tabs`
// and `storage`. The fake's state is readable through fakeState().
export async function openPopup(page: Page, opts: PopupOptions): Promise<void> {
  await page.route(`${ORIGIN}/**`, route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (!SERVED.has(name)) return route.fulfill({ status: 404 })
    return route.fulfill({ path: path.join(ROOT, name) })
  })

  await page.addInitScript(
    ({ tabs, storage, version, currentWindow }) => {
      const state: FakeState = {
        tabs: tabs.map(t => ({ windowId: currentWindow, pinned: false, ...t })),
        storage: structuredClone(storage),
        removed: [],
      }
      Object.assign(window, {
        __fake: state,
        browser: {
          tabs: {
            async query(q: { pinned?: boolean; currentWindow?: boolean }) {
              return state.tabs
                .filter(t => q.pinned === undefined || t.pinned === q.pinned)
                .filter(t => !q.currentWindow || t.windowId === currentWindow)
                .map(t => ({ ...t }))
            },
            async remove(ids: number[]) {
              state.removed.push(...ids)
              state.tabs = state.tabs.filter(t => !ids.includes(t.id))
            },
          },
          storage: {
            local: {
              async get(key: string) {
                return key in state.storage ? { [key]: structuredClone(state.storage[key]) } : {}
              },
              async set(items: Record<string, unknown>) {
                Object.assign(state.storage, structuredClone(items))
              },
              async remove(key: string) {
                delete state.storage[key]
              },
            },
          },
          runtime: { getManifest: () => ({ version }) },
        },
      })
    },
    { tabs: opts.tabs, storage: opts.storage ?? {}, version: VERSION, currentWindow: CURRENT_WINDOW },
  )

  await page.goto(`${ORIGIN}/popup.html${opts.query ?? ''}`)
  await expect(page.locator('#version')).toHaveText(`v${VERSION}`)
  await expect(page.locator('.tab.active')).toHaveCount(1)
}

export function fakeState(page: Page): Promise<FakeState> {
  return page.evaluate(() => (window as unknown as { __fake: FakeState }).__fake)
}

export function previewTitles(page: Page): Promise<string[]> {
  return page.locator('#preview-list .title').allTextContents()
}

export function tab(id: number, url: string, extra?: Partial<FakeTab>): FakeTab {
  return { id, url, title: `tab ${id}`, ...extra }
}
