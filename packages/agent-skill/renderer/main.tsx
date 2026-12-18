import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { CVContent } from '@cv-maker/shared'
import { getTemplate } from '@/components/templates/registry'

/**
 * Page that scripts/render-pdf.mjs prints to PDF in a headless browser, so
 * the PDF keeps real, selectable text and clickable links.
 *
 * The script sets `window.__CV_CONTENT__` (and `__CV_PHOTO__`) before this
 * module runs, then calls `window.cvMakerLayout()`, which splits the CV into
 * A4 pages, and prints.
 */
declare global {
  interface Window {
    __CV_CONTENT__?: unknown
    /** The profile photo as a data URL, too long for the validated field. */
    __CV_PHOTO__?: string
    cvMakerLayout?: (options?: { minPages?: number; fill?: boolean }) => Promise<{ pages: number }>
  }
}

/** A4 height in CSS pixels (297 mm at 96 px per inch). */
const PAGE_HEIGHT = (297 * 96) / 25.4
/** Blocks up to this tall are kept whole on one page. */
const KEEP_WHOLE_MAX = PAGE_HEIGHT / 3
/** Space above a block that was moved to the top of a new page. */
const TOP_GAP = 28
/** Blocks ending this close to the bottom of a page move to the next one. */
const BOTTOM_GAP = 28
/** A heading closer than this to the end of a page moves to the next one. */
const HEADING_KEEP = 64

// render-pdf.mjs checks the content against the CV format before it gets here.
const content = window.__CV_CONTENT__ as CVContent
const photo = window.__CV_PHOTO__ ?? ''
content.data.personal.profilePhoto = photo.startsWith('data:image/') ? photo : ''

const Template = getTemplate(content.template).Component
const container = document.getElementById('cv')!

flushSync(() => {
  createRoot(container).render(<Template data={content.data} />)
})

function isTransparent(color: string) {
  return !color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)'
}

/** The dominant background the template paints, as the site's export finds it. */
function detectBackgroundColor(element: HTMLElement): string {
  const candidates = [element, element.firstElementChild, element.firstElementChild?.firstElementChild]
  for (const node of candidates) {
    if (!node) continue
    const bg = window.getComputedStyle(node).backgroundColor
    if (!isTransparent(bg)) return bg
  }
  return '#ffffff'
}

async function waitForAssets(root: HTMLElement) {
  await document.fonts.ready
  await Promise.all(
    Array.from(root.querySelectorAll('img')).map((img) =>
      img.complete ? undefined : new Promise((resolve) => { img.onload = img.onerror = resolve }),
    ),
  )
}

/** Position relative to the top of the CV, in CSS pixels. */
function box(el: Element) {
  const rootTop = container.getBoundingClientRect().top
  const rect = el.getBoundingClientRect()
  return { top: rect.top - rootTop, bottom: rect.bottom - rootTop, height: rect.height }
}

/** Blocks that can be moved down by a top margin. */
function layoutBlocks(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('*')).filter((el) => {
    const style = window.getComputedStyle(el)
    if (style.display === 'inline' || style.display === 'contents' || style.display === 'none') return false
    if (style.position === 'absolute' || style.position === 'fixed') return false
    return el.getBoundingClientRect().height > 0
  })
}

const isHeading = (el: Element) => /^H[1-6]$/.test(el.tagName)

/** Lays its children out side by side (a flex row or a grid with columns). */
function isRow(el: Element) {
  if (el.children.length < 2) return false
  const style = window.getComputedStyle(el)
  if (style.display.includes('flex')) return style.flexDirection.startsWith('row')
  if (style.display.includes('grid')) return style.gridTemplateColumns.trim().split(/\s+/).length > 1
  return false
}

/**
 * What to move so that `el` starts on the next page: never one side of a row
 * without the other (a title without its date), and a small group (a card,
 * an entry, a short section) as a whole. Null when that unit is too tall to
 * keep on one page.
 */
function unitToMove(el: HTMLElement): HTMLElement | null {
  let unit = el
  for (;;) {
    const parent = unit.parentElement
    if (!parent || parent === container || parent === container.firstElementChild) break
    if (isRow(parent) || box(parent).height <= KEEP_WHOLE_MAX) unit = parent
    else break
  }
  return box(unit).height <= KEEP_WHOLE_MAX ? unit : null
}

/** An element holding nothing but text, such as a job description. */
function isTextBlock(el: HTMLElement) {
  return el.childNodes.length === 1 && el.firstChild?.nodeType === Node.TEXT_NODE && !!el.textContent?.trim()
}

/**
 * The text offset where the first line ending below `limit` starts, or null
 * if every line ends above it. Only word starts are checked: every one of
 * them has a box, unlike collapsed spaces.
 */
function lineStartBelow(el: HTMLElement, limit: number): number | null {
  const text = el.firstChild as Text
  const value = text.data
  const starts: number[] = []
  for (let i = 0; i < value.length; i++) {
    if (!/\s/.test(value[i]) && (i === 0 || /\s/.test(value[i - 1]))) starts.push(i)
  }
  const range = document.createRange()
  const rootTop = container.getBoundingClientRect().top
  const rect = (i: number) => {
    range.setStart(text, i)
    range.setEnd(text, i + 1)
    const r = range.getBoundingClientRect()
    return { top: r.top - rootTop, bottom: r.bottom - rootTop }
  }
  let lo = 0
  let hi = starts.length - 1
  let first = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (rect(starts[mid]).bottom > limit) {
      first = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }
  if (first < 0) return null
  const lineTop = rect(starts[first]).top
  while (first > 0 && Math.abs(rect(starts[first - 1]).top - lineTop) < 2) first--
  return starts[first]
}

/**
 * Splits the CV into pages the way a careful typesetter would: an entry (a
 * job, a degree, a project card) that would be cut by a page break, or that
 * would end right at the edge of the paper, moves to the next page whole,
 * and a heading never ends a page on its own. A paragraph too long to move
 * whole is split between two lines, and the rest moves to the next page.
 *
 * Done on screen, where a top margin moves a block to the next page, so the
 * page count is known before printing. Returns the blocks it moved, with
 * the margin that moved each one.
 */
function paginate(): Map<HTMLElement, string> {
  let blocks = layoutBlocks()
  const moved = new Map<HTMLElement, string>()
  const stuck = new Set<HTMLElement>()

  const inBottomZone = (el: HTMLElement, boundary: number) => {
    const { top, bottom } = box(el)
    // Starts on this page (a paragraph continued from the page before counts).
    return top < boundary && top > boundary - PAGE_HEIGHT - 1 && bottom > boundary - BOTTOM_GAP + 0.5
  }

  const findBlockToMove = (boundary: number) =>
    blocks.find((el) => {
      if (stuck.has(el)) return false
      const { top, bottom, height } = box(el)
      if (top >= boundary || top < boundary - PAGE_HEIGHT + TOP_GAP) return false
      if (isHeading(el)) return bottom > boundary - HEADING_KEEP
      return height <= KEEP_WHOLE_MAX && bottom > boundary - BOTTOM_GAP + 0.5
    })

  /** Moves `el` so it starts TOP_GAP below `boundary`. False if it won't move. */
  const moveBelow = (el: HTMLElement, boundary: number) => {
    const before = box(el).top
    const target = boundary + TOP_GAP
    // A top margin collapses with the bottom margin of the block before it,
    // which can swallow some or all of the extra space. Start from the
    // larger of the two, then correct by what is still off.
    const margin = parseFloat(window.getComputedStyle(el).marginTop) || 0
    const previous = el.previousElementSibling
    const previousMargin = previous ? parseFloat(window.getComputedStyle(previous).marginBottom) || 0 : 0
    el.style.marginTop = `${Math.max(margin, previousMargin) + target - before}px`
    for (let i = 0; i < 2; i++) {
      const off = target - box(el).top
      if (Math.abs(off) <= 0.5 || box(el).top <= before + 0.5) break
      el.style.marginTop = `${parseFloat(el.style.marginTop) + off}px`
    }
    // Margins can also collapse into a parent's; if the block didn't move, leave it.
    if (box(el).top <= before + 0.5) {
      el.style.marginTop = ''
      return false
    }
    moved.set(el, el.style.marginTop)
    return true
  }

  /**
   * A block that happens to start just below the page break, in the space
   * kept free at the top of a page. Which blocks land there depends on the
   * fonts, so it varies from machine to machine.
   */
  const findBlockAtTop = (boundary: number) =>
    blocks.find((el) => {
      if (stuck.has(el)) return false
      const { top } = box(el)
      return top >= boundary - 0.5 && top < boundary + TOP_GAP - 0.5
    })

  /**
   * Chromium never splits the empty space at the end of a block (its bottom
   * padding and border, and the bottom margin of its last child) across
   * pages: if that space doesn't fit below the block's last line, it moves
   * the line to the next page, where it prints against the top edge. Where
   * only that space crosses the page break, shrink it so the block ends
   * before the page's bottom zone instead. True if it shrank one.
   */
  const shrinkTrailingSpace = (boundary: number) => {
    for (const el of blocks) {
      if (stuck.has(el) || !el.lastElementChild) continue
      const { top, bottom } = box(el)
      if (top >= boundary || bottom <= boundary) continue
      const childrenEnd = Math.max(...Array.from(el.children, (child) => box(child).bottom))
      if (childrenEnd > boundary - 1) continue

      // The last child's bottom margin, and its own last child's while no
      // padding or border holds the margin in.
      const saved: [HTMLElement, string, string][] = [[el, el.style.paddingBottom, el.style.marginBottom]]
      el.style.paddingBottom = `${Math.max(0, boundary - BOTTOM_GAP - childrenEnd)}px`
      let child = el.lastElementChild as HTMLElement | null
      while (child) {
        saved.push([child, child.style.paddingBottom, child.style.marginBottom])
        child.style.marginBottom = '0px'
        const style = window.getComputedStyle(child)
        if ((parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0) > 0) break
        child = child.lastElementChild as HTMLElement | null
      }
      if (box(el).bottom < bottom - 0.5) return true
      // Its height comes from elsewhere (a column stretched to its row).
      for (const [node, padding, margin] of saved) {
        node.style.paddingBottom = padding
        node.style.marginBottom = margin
      }
      stuck.add(el)
    }
    return false
  }

  /** Splits a long paragraph at the page's bottom zone; true if it did. */
  const splitTextBlock = (boundary: number) => {
    const el = blocks.find(
      (b) =>
        !stuck.has(b) &&
        isTextBlock(b) &&
        inBottomZone(b, boundary) &&
        !(b.parentElement && isRow(b.parentElement)),
    )
    if (!el) return false
    const at = lineStartBelow(el, boundary - BOTTOM_GAP)
    if (at === null) {
      stuck.add(el)
      return true
    }
    if (at === 0) {
      if (!moveBelow(el, boundary)) stuck.add(el)
      return true
    }
    const text = el.textContent ?? ''
    const rest = el.cloneNode(false) as HTMLElement
    // A paragraph split before carries the margin that moved it; the new
    // part starts right below the old one, then moves on its own.
    rest.style.marginTop = ''
    el.textContent = text.slice(0, at).trimEnd()
    rest.textContent = text.slice(at)
    el.after(rest)
    blocks = layoutBlocks()
    if (!moveBelow(rest, boundary)) stuck.add(rest)
    return true
  }

  for (let page = 1; page * PAGE_HEIGHT < container.scrollHeight; page++) {
    const boundary = page * PAGE_HEIGHT
    for (let guard = 0; guard < 500; guard++) {
      const found = findBlockToMove(boundary)
      if (!found) {
        if (splitTextBlock(boundary) || shrinkTrailingSpace(boundary)) continue
        break
      }
      const unit = unitToMove(found)
      if (!unit || stuck.has(unit) || !moveBelow(unit, boundary)) {
        stuck.add(found)
        if (unit) stuck.add(unit)
      }
    }
    // Then give the first block on the next page its space at the top.
    for (let guard = 0; guard < 50; guard++) {
      const atTop = findBlockAtTop(boundary)
      if (!atTop) break
      if (!moveBelow(atTop, boundary)) stuck.add(atTop)
    }
  }

  // Ask Chromium for the same choices, in case print layout differs by a pixel.
  for (const el of blocks) {
    if (isHeading(el)) {
      el.style.breakAfter = 'avoid'
      el.style.breakInside = 'avoid'
    } else if (box(el).height <= KEEP_WHOLE_MAX) {
      el.style.breakInside = 'avoid'
    }
  }
  return moved
}

/**
 * Chromium drops a margin that falls on a page break, so a block moved by a
 * margin on screen would print at the very top edge. For printing, each
 * moved block starts a new page instead, with the same space above it.
 */
function setMovedBlocks(moved: Map<HTMLElement, string>, mode: 'screen' | 'print') {
  for (const [el, screenMargin] of moved) {
    el.style.breakBefore = mode === 'print' ? 'page' : ''
    el.style.marginTop = mode === 'print' ? `${TOP_GAP}px` : screenMargin
  }
}

/**
 * Columns and backgrounds that run to the end of the CV (such as a sidebar)
 * are stretched to the bottom of the last page instead of stopping where the
 * text ends.
 */
function fillLastPage(pages: number) {
  const contentBottom = container.scrollHeight
  const extra = pages * PAGE_HEIGHT - contentBottom - 1
  if (extra <= 0) return
  const columns = [container.firstElementChild as HTMLElement | null, ...layoutBlocks()].filter(
    (el): el is HTMLElement => {
      if (!el) return false
      const { top, bottom } = box(el)
      if (top > 200 || Math.abs(bottom - contentBottom) > 1) return false
      return el === container.firstElementChild || !isTransparent(window.getComputedStyle(el).backgroundColor)
    },
  )
  const heights = columns.map((el) => box(el).height)
  columns.forEach((el, i) => { el.style.minHeight = `${heights[i] + extra}px` })
}

let moved: Map<HTMLElement, string> | null = null

window.cvMakerLayout = async ({ minPages = 1, fill = true } = {}) => {
  await waitForAssets(container)
  document.documentElement.style.background = detectBackgroundColor(container)
  if (moved) setMovedBlocks(moved, 'screen')
  else moved = paginate()
  for (const el of Array.from(container.querySelectorAll<HTMLElement>('*'))) el.style.minHeight = ''
  const fits = Math.ceil((container.scrollHeight - 1) / PAGE_HEIGHT)
  const pages = Math.max(1, minPages, fits)
  if (fill) fillLastPage(pages)
  setMovedBlocks(moved, 'print')
  return { pages }
}
