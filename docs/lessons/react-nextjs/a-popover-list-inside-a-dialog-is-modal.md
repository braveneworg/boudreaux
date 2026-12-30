# A popover list inside a dialog is modal

On 2026-12-29 the category of a new topic became a list to search and to
scroll: a Radix `Popover` holding a cmdk `Command`, opened from the "Start
a topic" dialog.

A Radix `Dialog` lets nothing outside its own content scroll
(`react-remove-scroll`). A `Popover` is drawn in a portal, outside that
content, so a wheel or a finger over its list moves nothing. The list
looked right and took clicks and keys. It could not be scrolled, so the
categories after the first ones could not be reached by hand.

happy-dom has no wheel and no layout, so the unit specs passed. The E2E
spec that turns a wheel over the list failed without `modal` and passes
with it.

Rules:

- A `Popover` with a list to scroll, opened from inside a `Dialog`, is
  `<Popover modal>`, as `board-category-field.tsx` is. Say why in a
  comment beside it: the prop looks like one to tidy away.
- A list that scrolls inside a dialog is scrolled in an E2E spec with
  `page.mouse.wheel`, after `hover()` over it. A click on an option proves
  nothing about the scroll, as Playwright scrolls to it by script.
