/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardComposerFloat } from './board-composer-float';
import { whenScrollRests } from './board-scroll-rest';

import type { BoardFlipBefore } from './board-flip';

/**
 * Where the composer lifts: beside the topics, in a window with room for it
 * over the messages, for a reader with a mouse. On a phone it stays on its
 * bar, above the keyboard.
 */
const LIFTS_WHERE =
  '(min-width: 48rem) and (min-height: 38rem) and (hover: hover) and (pointer: fine)';
const BOARD = '[data-board-frame]';
const FIELD = '[contenteditable]';

/** Why it was put back while the caret was still in it, until the reader leaves it. */
type StaysOnBar = 'by Escape' | 'by a send' | null;

const isField = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(FIELD) !== null;

/**
 * When the composer is lifted off its bar and when it goes back. The hook
 * `useBoardComposerLift` holds one for each composer on screen, tells it
 * what the reader does, and draws what it says.
 *
 * It is lifted when the reader puts the caret in the field. It goes back
 * when they press Escape, when what they wrote is posted, and when they
 * press anything else on the board with nothing written: with words in it,
 * it stays, so they can scroll and read as they write. After a post the
 * caret is still in the field, and the next thing typed lifts it again.
 */
export class BoardComposerLifter {
  /** The box once it has been lifted; `null` before that. */
  float: BoardComposerFloat | null = null;
  private box: HTMLElement | null = null;
  private slot: HTMLElement | null = null;
  private isLifted = false;
  /** Where the composer's parts were before the change that is about to be drawn. */
  private before: BoardFlipBefore | null = null;
  private staysOnBar: StaysOnBar = null;
  private isPressed = false;

  /** @param onChange - Told whether the composer is lifted, for it to be drawn so. */
  constructor(private readonly onChange: (isLifted: boolean) => void) {}

  /**
   * The composer is on screen.
   *
   * @param box - Its own box, which moves.
   * @param slot - What holds its place on the bar.
   */
  attach(box: HTMLElement | null, slot: HTMLElement | null): void {
    this.box = box;
    this.slot = slot;
  }

  /** The change last asked for has been drawn: go from where it was to where it is. */
  drawn(): void {
    const { before, float } = this;
    if (before === null || float === null) {
      return;
    }

    this.before = null;
    if (this.isLifted) {
      float.lift(before);
    } else {
      float.dock(before);
    }
  }

  focused(target: EventTarget): void {
    if (isField(target) && !this.isPressed && this.staysOnBar === null) {
      this.lift();
    }
  }

  /** Focus has left the composer. While a send is on its way that is no doing of the reader's. */
  left(isSending: boolean): void {
    if (!isSending) {
      this.staysOnBar = null;
    }
  }

  /**
   * The pointer went down in the composer. In the field, the press ends
   * before it is lifted: moved from under a held pointer, the field would
   * take the rest of the press for a selection.
   */
  pressed(target: EventTarget): void {
    if (isField(target)) {
      this.isPressed = true;
      this.staysOnBar = null;
    }
  }

  released(): void {
    const wasPressed = this.isPressed;
    this.isPressed = false;
    if (wasPressed && this.box?.querySelector(`${FIELD}:focus`)) {
      this.lift();
    }
  }

  typed(): void {
    if (this.staysOnBar !== 'by Escape') {
      this.staysOnBar = null;
      this.lift();
    }
  }

  /**
   * The reader put it back. It stays there until they leave the field, or
   * press in it. What they put it back with goes as it is docked, so the
   * caret is left in the field.
   */
  putBack(): void {
    this.dock('by Escape');
    const field = this.box?.querySelector<HTMLElement>(FIELD);
    if (field?.contains(document.activeElement) === false) {
      field.focus({ preventScroll: true });
    }
  }

  posted(): void {
    this.dock('by a send');
  }

  /** Something on the page was pressed or focused while it is lifted. */
  pressedElsewhere(target: EventTarget | null, isEmpty: boolean): void {
    const isElsewhere =
      target instanceof Element &&
      target.closest(BOARD) !== null &&
      this.box?.contains(target) === false;
    if (isElsewhere && isEmpty) {
      this.dock(null);
    }
  }

  /**
   * Keep it in its place while it is lifted, as what is around it changes
   * size and once the messages under it have been scrolled.
   *
   * @returns Stops that.
   */
  follow(): () => void {
    const { float } = this;
    const observer = new ResizeObserver(() => float?.resettle());
    float?.surroundings().forEach((element) => {
      observer.observe(element);
    });
    const list = float?.list ?? null;
    const stopHearing = list && whenScrollRests(list, () => float?.resettle());
    const media = globalThis.matchMedia(LIFTS_WHERE);
    const onWindow = (): void => {
      if (!media.matches) {
        this.dock(null);
      }
    };
    media.addEventListener('change', onWindow);

    return () => {
      observer.disconnect();
      stopHearing?.();
      media.removeEventListener('change', onWindow);
    };
  }

  private lift(): void {
    const { box, slot } = this;
    if (this.isLifted || box === null || slot === null) {
      return;
    }

    this.float ??= new BoardComposerFloat(box, slot);
    if (this.float.hasRoom && globalThis.matchMedia(LIFTS_WHERE).matches) {
      this.before = this.float.measure();
      this.float.holdPlace();
      this.isLifted = true;
      this.onChange(true);
    }
  }

  private dock(why: StaysOnBar): void {
    if (this.isLifted && this.float !== null) {
      this.staysOnBar = why;
      this.before = this.float.measure();
      this.isLifted = false;
      this.onChange(false);
    }
  }
}
