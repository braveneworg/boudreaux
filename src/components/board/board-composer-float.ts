/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardComposerPlace, boardFieldHeights, boardOffsetInFrame } from './board-composer-place';
import { BoardFlip } from './board-flip';
import { coveredAtTop } from './board-glide';

import type {
  BoardBox,
  BoardComposerPlace,
  BoardLastMessage,
  BoardOffset,
} from './board-composer-place';
import type { BoardFlipBefore } from './board-flip';

const FRAME = '[data-board-frame]';
const LIST = '[data-board-panel="messages"] [data-board-scroller]';
const MESSAGE = '[data-board-message]';
const VOTES = '[data-board-votes]';
const FIELD = '[contenteditable]';
const FIELD_LEAST = '--board-field-least';
const FIELD_MOST = '--board-field-most';

const STILL: BoardOffset = { x: 0, y: 0 };
/** How much of the frame's height it may take once the reader has put it somewhere themselves. */
const DRAGGED_SHARE = 0.75;

/**
 * Where the last message is: on screen when it begins there, or else once
 * the list is scrolled to its end. `null` when there is none.
 */
const lastMessageIn = (list: HTMLElement): BoardLastMessage | null => {
  const last = [...list.querySelectorAll(MESSAGE)].at(-1);
  if (last === undefined) {
    return null;
  }

  const { top, bottom } = last.getBoundingClientRect();
  const isOnScreen = top < list.getBoundingClientRect().bottom;
  const toEnd = isOnScreen ? 0 : list.scrollHeight - list.clientHeight - list.scrollTop;
  // The first in the row is its own: those of its replies come after.
  const votes = last.querySelector(VOTES)?.getBoundingClientRect() ?? { top: bottom, bottom };

  return {
    top: top - toEnd,
    bottom: bottom - toEnd,
    votes: { top: votes.top - toEnd, bottom: votes.bottom - toEnd },
  };
};

/**
 * The composer once it is lifted: puts it over the messages, keeps it there
 * as things around it change size, and moves it as it is dragged. It writes
 * to the element's style and tells React nothing, so a drag draws no
 * component again.
 *
 * @param box - The composer's own box, which moves.
 * @param slot - What holds its place on the bar.
 */
export class BoardComposerFloat {
  private readonly flip = new BoardFlip();
  private offset = STILL;
  private place: BoardComposerPlace | null = null;
  private frameRequest: number | null = null;

  constructor(
    private readonly box: HTMLElement,
    private readonly slot: HTMLElement
  ) {}

  /** Whether there are messages here to lift it over. */
  get hasRoom(): boolean {
    return this.frame !== null && this.list !== null;
  }

  /** The messages it is lifted over, which scroll under it. */
  get list(): HTMLElement | null {
    return this.frame?.querySelector<HTMLElement>(LIST) ?? null;
  }

  /** Where its parts are, taken before it is lifted or put back. */
  measure(): BoardFlipBefore {
    return this.flip.measure(this.box);
  }

  /** Hold the composer's place on the bar, as tall as it is there. Before it is lifted. */
  holdPlace(): void {
    this.slot.style.height = `${this.slot.getBoundingClientRect().height}px`;
  }

  /** Lift it: from where its parts were to over the messages. */
  lift(before: BoardFlipBefore): void {
    this.offset = STILL;
    this.settle();
    this.flip.play(this.box, before);
  }

  /** Put it back on the bar, from where its parts were. */
  dock(before: BoardFlipBefore): void {
    // A drag still under way has a move waiting for the next frame.
    this.end();
    this.offset = STILL;
    this.place = null;
    ['left', 'width', 'bottom', 'transform', FIELD_LEAST, FIELD_MOST].forEach((property) => {
      this.box.style.removeProperty(property);
    });
    this.slot.style.removeProperty('height');
    this.flip.play(this.box, before);
  }

  /** Something around it, or in it, changed size, or the messages were scrolled. It moves over if it has not been dragged. */
  resettle(): void {
    const was = this.place;
    const before = this.measure();
    this.settle();
    if (was !== null && this.place !== null && was.bottom !== this.place.bottom) {
      this.flip.play(this.box, before);
    }
  }

  /** Move it by this much from where it is, as far as the frame lets it. */
  moveBy({ x, y }: BoardOffset): void {
    this.moveTo({ x: this.offset.x + x, y: this.offset.y + y });
  }

  /** Put it back over the last message, wherever that is by now. */
  recentre(): void {
    const before = this.measure();
    // Not moved there: it would be kept in the frame as tall as it was dragged.
    this.offset = STILL;
    this.box.style.transform = '';
    this.settle();
    this.flip.play(this.box, before);
  }

  /**
   * Take hold of it. The pointer may report many moves between two frames:
   * the box is written to once in each.
   *
   * @returns What to call as the pointer moves, and when it lets go.
   */
  grab(from: BoardOffset): { move: (to: BoardOffset) => void; release: () => void } {
    this.flip.stop();
    const start = this.offset;
    const rests = this.restingBox();
    const frame = this.frame?.getBoundingClientRect() ?? null;
    let pointer = from;

    return {
      move: (to) => {
        pointer = to;
        this.frameRequest ??= requestAnimationFrame(() => {
          this.frameRequest = null;
          this.write(
            { x: start.x + pointer.x - from.x, y: start.y + pointer.y - from.y },
            rests,
            frame
          );
        });
      },
      release: () => {
        this.box.style.removeProperty('will-change');
      },
    };
  }

  /** Whatever changes size around it, for the caller to watch. */
  surroundings(): Element[] {
    return [this.box, this.frame, this.list, this.list?.firstElementChild].filter(
      (element) => element instanceof Element
    );
  }

  /** Nothing more is written to it. */
  end(): void {
    this.flip.stop();
    if (this.frameRequest !== null) {
      cancelAnimationFrame(this.frameRequest);
      this.frameRequest = null;
    }
  }

  private get frame(): HTMLElement | null {
    return this.slot.closest<HTMLElement>(FRAME);
  }

  /** Place it for what is around it now, and keep it in the frame if it was dragged. */
  private settle(): void {
    const { frame, list } = this;
    if (frame === null || list === null) {
      return;
    }

    const place = boardComposerPlace({
      frame: frame.getBoundingClientRect(),
      list: list.getBoundingClientRect(),
      covered: coveredAtTop(list),
      last: lastMessageIn(list),
    });
    const isDragged = this.offset.x !== 0 || this.offset.y !== 0;
    this.box.style.left = `${place.left}px`;
    this.box.style.width = `${place.width}px`;
    // One the reader has put somewhere stays there when a message arrives.
    if (!isDragged) {
      this.place = place;
      this.box.style.bottom = `${place.bottom}px`;
    }
    this.fitField(
      isDragged ? Math.max(place.room, frame.offsetHeight * DRAGGED_SHARE) : place.room
    );
    this.moveTo(this.offset);
  }

  private fitField(room: number): void {
    const field = this.box.querySelector(FIELD);
    if (field === null) {
      return;
    }

    const chrome = this.box.offsetHeight - field.getBoundingClientRect().height;
    const { least, most } = boardFieldHeights(room, chrome);
    this.box.style.setProperty(FIELD_LEAST, `${least}px`);
    this.box.style.setProperty(FIELD_MOST, `${most}px`);
  }

  /** Where it is when it has not been dragged. */
  private restingBox(): BoardBox {
    const { left, top, right, bottom } = this.box.getBoundingClientRect();
    const { x, y } = this.offset;

    return { left: left - x, top: top - y, right: right - x, bottom: bottom - y };
  }

  private moveTo(offset: BoardOffset): void {
    this.write(offset, this.restingBox(), this.frame?.getBoundingClientRect() ?? null);
  }

  private write(offset: BoardOffset, rests: BoardBox, frame: BoardBox | null): void {
    this.offset = frame === null ? STILL : boardOffsetInFrame(offset, rests, frame);
    const { x, y } = this.offset;
    this.box.style.transform = x === 0 && y === 0 ? '' : `translate3d(${x}px, ${y}px, 0)`;
  }
}
