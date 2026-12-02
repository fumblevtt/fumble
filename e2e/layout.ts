import { type Locator, type Page, expect } from './fixtures';

export const DESKTOP = { width: 1400, height: 900 };
export const TABLET = { width: 768, height: 1024 };
export const MOBILE = { width: 390, height: 844 };
export const DEVICES = [
  ['desktop', DESKTOP],
  ['tablet', TABLET],
  ['mobile', MOBILE],
] as const;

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
