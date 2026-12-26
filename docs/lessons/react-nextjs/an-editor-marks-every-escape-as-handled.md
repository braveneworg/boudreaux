# An editor marks every Escape as handled

ProseMirror, under tiptap, calls `preventDefault()` on Escape and Enter
whatever they do. React's handlers sit on the root, so they run after it: in
an `onKeyDown` around the editor, `event.defaultPrevented` is always true for
Escape.

On 2026-12-26 the board's lifted composer was to go back to its bar on
Escape. The handler skipped a handled event, to leave Escape alone for a menu
opened from the toolbar. Its unit specs passed, because they used a plain
`contentEditable` in place of the editor. In Chromium Escape did nothing.

Rules:

- Around an editor, do not read `defaultPrevented` to learn whether someone
  else wanted the key. To leave a portaled menu or dialog its own Escape, ask
  whether the event came from inside:
  `event.currentTarget.contains(event.target)`. React bubbles through portals;
  the DOM does not.
- A stand-in for an editor in a unit spec does what the editor does with the
  keys the spec presses.
