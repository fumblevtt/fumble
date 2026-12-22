import { type Locator, type Page, expect } from './fixtures';

export const DESKTOP = { width: 1440, height: 900 };
export const TABLET = { width: 768, height: 1024 };
export const MOBILE = { width: 375, height: 812 };
export const DEVICES = [
  ['desktop', DESKTOP],
  ['tablet', TABLET],
  ['mobile', MOBILE],
] as const;

/** Every viewport AGENTS.md asks UI work to be checked at. */
export const SCREENS = [
  ...DEVICES,
  ['laptop', { width: 1280, height: 720 }],
  ['full-hd', { width: 1920, height: 1080 }],
  ['wide', { width: 2560, height: 1440 }],
] as const;

/** Both sides of every breakpoint, and widths between them. */
export const WIDTHS = [
  320, 375, 480, 600, 601, 640, 641, 700, 722, 723, 768, 900, 901, 1000, 1100, 1101, 1280,
] as const;

/** Labels of buttons and tabs in `scope` that wrap or are cut off. */
export async function expectLabelsOnOneLine(scope: Locator) {
  const broken = await scope.locator('button, [role=tab]').evaluateAll((controls) =>
    controls.flatMap((control) => {
      if (!control.checkVisibility({ visibilityProperty: true })) return [];
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      const problems: string[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim();
        const parent = node.parentElement;
        if (!text || !parent) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (lines.size > 1) problems.push(`"${text}" wraps`);
        if (parent.clientWidth > 0 && parent.scrollWidth > parent.clientWidth + 1)
          problems.push(`"${text}" is cut off`);
      }
      return problems;
    }),
  );
  expect(broken, 'labels that do not fit').toEqual([]);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const scrollsSideways = (element: Element) => {
      const { overflowX } = getComputedStyle(element);
      return (
        (overflowX === 'auto' || overflowX === 'scroll') &&
        element.scrollWidth > element.clientWidth + 1
      );
    };
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      elements: [...document.querySelectorAll('body *')]
        .filter(scrollsSideways)
        .map((element) => `${element.tagName}.${String(element.className).split(' ')[0]}`),
    };
  });
  expect(overflow.page, 'the page scrolls sideways').toBeLessThanOrEqual(0);
  expect(overflow.elements, 'these scroll sideways').toEqual([]);
}

export async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error(`${locator.toString()} is not visible`);
  return found;
}

export async function expectNoOverlap(locators: Locator[]) {
  const boxes = await Promise.all(locators.map(box));
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b, j) => {
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      expect(apart, `${String(locators[i])} overlaps ${String(locators[i + j + 1])}`).toBe(true);
    }),
  );
}

/** The field's value, or its placeholder when empty, is not cut off. */
export async function expectTextFits(locator: Locator) {
  const { text, needed, available } = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const text =
      element instanceof HTMLInputElement
        ? element.value || element.placeholder
        : (element.textContent ?? '');
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('no canvas');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return {
      text,
      needed: context.measureText(text).width,
      available:
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    };
  });
  expect(needed, `"${text}" fits in ${locator.toString()}`).toBeLessThanOrEqual(available);
}

export async function expectWithinViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('not visible');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
}

/**
 * Glitches a screenshot would show, on any machine and without a reference image:
 * - text squeezed to nothing (a column with no room left, a label cut down to "…"),
 * - pieces of text drawn over each other in the same layer (page, dialog, menu, …),
 * - text spilling out of the box drawn around it,
 * - controls hidden under a toast,
 * - the page scrolling sideways.
 */
export async function expectCleanLayout(page: Page) {
  // Dialogs scale and fade in. A toast's timer is an animation too: it runs until the toast closes.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          (animation.effect instanceof KeyframeEffect &&
            animation.effect.target?.closest('.fui-Toast')),
      ),
  );
  const problems = await page.evaluate(() => {
    const LAYERS =
      '[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tooltip],' +
      '.fui-MenuPopover,.fui-PopoverSurface,.fui-Toast';
    const CONTROLS =
      'a[href],button,input,select,textarea,[role=button],[role=link],[tabindex="0"]';
    const describe = (element: Element) => {
      const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const label = element.getAttribute('aria-label') ?? element.getAttribute('placeholder');
      return `<${element.tagName.toLowerCase()}> "${text || label || ''}"`;
    };
    const visible = (element: Element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    // Screen reader only text is 1 × 1 px on purpose.
    const visuallyHidden = (rect: DOMRect) => rect.width <= 1 && rect.height <= 1;
    const clip = (rect: DOMRect, by: DOMRect) =>
      DOMRect.fromRect({
        x: Math.max(rect.left, by.left),
        y: Math.max(rect.top, by.top),
        width: Math.max(0, Math.min(rect.right, by.right) - Math.max(rect.left, by.left)),
        height: Math.max(0, Math.min(rect.bottom, by.bottom) - Math.max(rect.top, by.top)),
      });
    const clips = (element: Element) => getComputedStyle(element).overflowX !== 'visible';
    const intersect = (a: DOMRect, b: DOMRect) => {
      const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return x * y;
    };
    const problems: string[] = [];
    /** The nearest ancestor that draws a box: a background or a border of its own. */
    const boxedAncestor = (element: Element) => {
      for (let at: Element | null = element; at && at !== document.body; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.display === 'contents' || style.display === 'inline') continue;
        const filled =
          style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
        const bordered = ['Top', 'Bottom', 'Left', 'Right'].every(
          (side) =>
            parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
            style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none',
        );
        if (filled || bordered) return at;
      }
      return null;
    };

    // Every element that directly holds text, with the box its text is drawn in.
    const texts: { element: Element; rect: DOMRect }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (!element || !node.textContent?.trim() || !visible(element)) continue;
      if (element.closest('svg,script,style,[aria-hidden=true] [aria-hidden=true]')) continue;
      const box = element.getBoundingClientRect();
      if (visuallyHidden(box)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const drawn = range.getBoundingClientRect();
      // Text cut off by its own element: an ellipsis is fine, a few pixels are not.
      const own = clips(element) ? clip(drawn, box) : drawn;
      if (own !== drawn && drawn.width > 0 && own.width < Math.min(24, drawn.width)) {
        problems.push(`squeezed to ${Math.round(own.width)}px: ${describe(element)}`);
      }
      // Text spilling out of the box drawn around it: a message bar, a card, a button.
      const frame = boxedAncestor(element);
      // Inside anything that clips, spilled text is cut off instead: scroll areas, ellipses,
      // screen reader only text.
      let clipped = false;
      for (let at: Element | null = element; frame && at && !clipped; at = at.parentElement) {
        clipped = clips(at) || getComputedStyle(at).clipPath !== 'none';
        if (at === frame) break;
      }
      if (frame && !clipped && drawn.width > 0) {
        const outer = frame.getBoundingClientRect();
        const SLACK = 2;
        if (
          drawn.bottom > outer.bottom + SLACK ||
          drawn.top < outer.top - SLACK ||
          drawn.right > outer.right + SLACK ||
          drawn.left < outer.left - SLACK
        ) {
          problems.push(`text spills out of its box: ${describe(element)}`);
        }
      }
      // What shows after scroll areas and other clipping ancestors.
      let rect = own;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (clips(parent)) rect = clip(rect, parent.getBoundingClientRect());
      }
      if (rect.width > 0 && rect.height > 0) texts.push({ element, rect });
    }

    const layer = (element: Element) => element.closest(LAYERS) ?? document.body;
    // A sticky header or band covers what scrolls under it on purpose.
    const sticky = (element: Element) => {
      for (let at: Element | null = element; at; at = at.parentElement) {
        if (getComputedStyle(at).position === 'sticky') return at;
      }
      return null;
    };
    texts.forEach((a, i) => {
      for (const b of texts.slice(i + 1)) {
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
        if (layer(a.element) !== layer(b.element)) continue;
        if (sticky(a.element) !== sticky(b.element)) continue;
        const overlap = intersect(a.rect, b.rect);
        const smaller = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
        // A few pixels of touching line boxes are fine; drawn over each other is not.
        if (smaller > 0 && overlap / smaller > 0.2) {
          problems.push(`text overlaps: ${describe(a.element)} and ${describe(b.element)}`);
        }
      }
    });

    const toasts = [...document.querySelectorAll('.fui-Toast')].filter(visible);
    for (const control of document.querySelectorAll(CONTROLS)) {
      if (!visible(control) || control.closest('.fui-Toast')) continue;
      if (toasts.some((toast) => control.contains(toast))) continue;
      const rect = control.getBoundingClientRect();
      if (visuallyHidden(rect)) continue;
      for (const toast of toasts) {
        if (intersect(rect, toast.getBoundingClientRect()) > 0) {
          problems.push(`a toast covers ${describe(control)}`);
        }
      }
    }

    if (document.documentElement.scrollWidth > window.innerWidth) {
      problems.push('the page scrolls sideways');
    }
    return [...new Set(problems)];
  });
  expect(problems, 'layout glitches').toEqual([]);
}
