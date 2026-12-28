/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Page } from '@playwright/test';

/** Where the caption is kept, so that the next page of the same clip shows it too. */
const CAPTION_KEY = 'board-bot-caption';

interface OverlaySettings {
  captionKey: string;
  /** A finger leaves a mark where it taps; a mouse has a pointer that is always there. */
  hasPointer: boolean;
}

/**
 * Draws, over a page that is filmed, what the browser's recorder leaves out:
 * the pointer, a ring where it is pressed, and a caption. It runs in the
 * page, takes no clicks, and is not part of the site.
 */
const installOverlay = ({ captionKey, hasPointer }: OverlaySettings): void => {
  const attach = (): void => {
    // Cloudflare's box runs on its test key here, and says so in red. It has to be there, unseen.
    const unseen = document.createElement('style');
    unseen.textContent = `div:has(> div > div > div > [name="cf-turnstile-response"]) {
      position: absolute; opacity: 0; pointer-events: none; }`;
    document.head.append(unseen);

    const layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.dataset.boardBotOverlay = '';
    layer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    const shadow = layer.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .pointer { position: absolute; width: 26px; height: 26px; left: -40px; top: -40px; }
        .ring { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px;
          border-radius: 50%; border: 4px solid #ff2d8a; background: rgb(255 45 138 / 25%);
          animation: ring 550ms ease-out forwards; }
        @keyframes ring { from { transform: scale(0.35); opacity: 1; }
          to { transform: scale(1.25); opacity: 0; } }
        .caption { position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
          max-width: 92%; box-sizing: border-box; padding: 7px 16px; background: #ffe14d;
          color: #111; border: 3px solid #111; box-shadow: 4px 4px 0 #111;
          font: 700 17px/1.3 Jost, system-ui, sans-serif; text-align: center; }
        .caption:empty { display: none; }
        @media (max-width: 600px) { .caption { font-size: 15px; top: 8px; padding: 5px 10px;
          width: max-content; } }
      </style>
      <div class="caption" role="presentation"></div>
      <svg class="pointer" viewBox="0 0 26 26"><path d="M4 2 L4 21 L9.2 16.4 L12.6 24 L16 22.5
        L12.7 15.2 L19.6 14.8 Z" fill="#fff" stroke="#111" stroke-width="1.8"/></svg>`;
    document.documentElement.append(layer);

    const caption = shadow.querySelector('.caption');
    const pointer = shadow.querySelector<SVGElement>('.pointer');
    let fading: ReturnType<typeof setTimeout> | undefined;
    const readCaption = (): void => {
      if (!caption) return;
      const words = sessionStorage.getItem(captionKey) ?? '';
      caption.textContent = words;
      clearTimeout(fading);
      // On a phone it lies over the title of whatever opens, and leaves once it is read.
      if (hasPointer) return;
      fading = setTimeout(
        () => {
          caption.textContent = '';
          sessionStorage.removeItem(captionKey);
        },
        words.length * 55 + 1500
      );
    };
    readCaption();
    globalThis.addEventListener(captionKey, readCaption);
    globalThis.addEventListener(
      'pointermove',
      ({ clientX, clientY }) => {
        if (!pointer || !hasPointer) return;
        pointer.style.left = `${clientX - 4}px`;
        pointer.style.top = `${clientY - 2}px`;
      },
      { capture: true, passive: true }
    );
    globalThis.addEventListener(
      'pointerdown',
      ({ clientX, clientY }) => {
        const ring = document.createElement('div');
        ring.className = 'ring';
        ring.style.left = `${clientX}px`;
        ring.style.top = `${clientY}px`;
        shadow.append(ring);
        ring.addEventListener('animationend', () => ring.remove());
      },
      { capture: true, passive: true }
    );
  };
  // Once the site has taken over its own markup, which it compares with what the server sent.
  if (document.readyState === 'complete') attach();
  else globalThis.addEventListener('load', () => setTimeout(attach, 150));
};

/**
 * What runs a script here gives functions their names with a helper of its
 * own, `__name`. A page has no such helper, and the overlay would stop there.
 */
const NAME_HELPER = 'globalThis.__name ??= (named) => named;';

/** Has every page this one opens drawn over. */
export const drawOver = async (page: Page, hasPointer: boolean): Promise<void> => {
  await page.addInitScript({ content: NAME_HELPER });
  await page.addInitScript(installOverlay, { captionKey: CAPTION_KEY, hasPointer });
};

/** Waits until a page is drawn over, which is once it has loaded with its pictures. */
export const waitForOverlay = (page: Page): Promise<void> =>
  page.locator('[data-board-bot-overlay]').waitFor({ state: 'attached' });

/** Shows a caption, or none for an empty one. */
export const showCaption = (page: Page, text: string): Promise<void> =>
  page.evaluate(
    ([key, words]) => {
      sessionStorage.setItem(key, words);
      globalThis.dispatchEvent(new Event(key));
    },
    [CAPTION_KEY, text] as const
  );
