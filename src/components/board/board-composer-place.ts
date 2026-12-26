/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * Where the composer rests once it has been lifted off its bar: over the
 * messages, just above the last one, so what is being answered stays in
 * view under it and older messages above it. Pure: every size is handed in,
 * in the window's coordinates.
 */

/** Room between the composer and the panel's sides. */
const GUTTER_PX = 20;
/** Room between the composer and the message under it, past the composer's shadow. */
const GAP_PX = 24;
/** The widest it gets: a comfortable line of text, and the button beside it. */
const WIDEST_PX = 820;
/** What is left of the messages' panel above it, however much is written. */
const LEFT_ABOVE_PX = 56;
/** The room it is given even where that takes it up over the top of the panel. */
const COMFORTABLE_ROOM_PX = 290;
/** The least room it is of any use in. */
const LEAST_ROOM_PX = 210;
/** Room between it and the top of the frame: for the tape that stands over its edge. */
const TOP_PX = 14;
/** The most of the panel the last message keeps for itself: its end, when it is longer. */
const LAST_MESSAGE_SHARE = 0.4;

/** How tall the field is when nothing is written, where there is room: a few paragraphs. */
const FIELD_PX = 144;
/** The field is never squeezed under this. */
const LEAST_FIELD_PX = 72;

/** The sides of a box in the window. */
export interface BoardBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the last message is in the window. It may run on past the end of the list. */
export interface BoardLastMessage {
  top: number;
  bottom: number;
  /** The top of its votes, which stand over its replies; its bottom when it has none. */
  votes: number;
}

interface BoardComposerSurroundings {
  /** The board's frame, which the composer is placed in and kept in. */
  frame: BoardBox;
  /** The part of the messages' panel that scrolls. */
  list: BoardBox;
  /** `null` when there is none. */
  last: BoardLastMessage | null;
}

export interface BoardComposerPlace {
  /** From the frame's left. */
  left: number;
  width: number;
  /** From the frame's bottom: the composer grows upwards as it is written in. */
  bottom: number;
  /** The tallest the composer can be there. */
  room: number;
}

/**
 * How tall the composer can be with its lower edge there. In a short window
 * it covers the search over the messages before it covers the last message.
 */
const roomOver = (lower: number, { frame, list }: BoardComposerSurroundings): number =>
  Math.max(
    lower - list.top - LEFT_ABOVE_PX,
    Math.min(COMFORTABLE_ROOM_PX, lower - frame.top - TOP_PX)
  );

/** The places over the last message for the composer's lower edge, the best first. */
const edgesOver = (last: BoardLastMessage, { list }: BoardComposerSurroundings): number[] => {
  const atEnd = Math.min(last.bottom, list.bottom) - (list.bottom - list.top) * LAST_MESSAGE_SHARE;
  const shown = Math.max(last.top, atEnd);

  // A long message shows its end; one with a long thread open, its votes too.
  return [Math.min(shown, last.votes) - GAP_PX, shown - GAP_PX];
};

/** Where the composer's lower edge goes, in the window, and how tall it can be there. */
const restingPlace = (around: BoardComposerSurroundings): { lower: number; room: number } => {
  const { list, last } = around;
  const over = last === null ? [] : edgesOver(last, around);
  const lower = over.find((edge) => roomOver(edge, around) >= LEAST_ROOM_PX);
  if (lower !== undefined) {
    return { lower, room: roomOver(lower, around) };
  }

  const foot = list.bottom - GAP_PX;
  const underLast = last === null ? 0 : foot - last.bottom - GAP_PX;

  // Under a message that high it covers nothing, as long as it grows no further than that.
  return { lower: foot, room: underLast >= LEAST_ROOM_PX ? underLast : roomOver(foot, around) };
};

/** Where the composer goes when it is lifted, and has not been dragged. */
export const boardComposerPlace = (around: BoardComposerSurroundings): BoardComposerPlace => {
  const { frame, list } = around;
  const width = Math.min(WIDEST_PX, list.right - list.left - 2 * GUTTER_PX);
  const { lower, room } = restingPlace(around);

  return {
    // At the right: where the panel is wider, the names down its left still show.
    left: list.right - GUTTER_PX - width - frame.left,
    width,
    bottom: frame.bottom - lower,
    room,
  };
};

/**
 * How tall the field is, from nothing written to as much as shows at once.
 *
 * @param room - The tallest the composer can be.
 * @param chrome - How much of the composer is not the field.
 */
export const boardFieldHeights = (
  room: number,
  chrome: number
): { least: number; most: number } => {
  const most = Math.max(LEAST_FIELD_PX, Math.round(room - chrome));

  return { least: Math.min(FIELD_PX, most), most };
};

export interface BoardOffset {
  x: number;
  y: number;
}

const within = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), Math.max(least, most));

/**
 * How far the composer may be dragged from where it rests: no part of it
 * leaves the frame, nor does the tape over its top edge.
 *
 * @param offset - How far it is asked to go.
 * @param rests - Where it is when it has not been dragged.
 */
export const boardOffsetInFrame = (
  { x, y }: BoardOffset,
  rests: BoardBox,
  frame: BoardBox
): BoardOffset => ({
  x: within(x, frame.left - rests.left, frame.right - rests.right),
  y: within(y, frame.top + TOP_PX - rests.top, frame.bottom - rests.bottom),
});
