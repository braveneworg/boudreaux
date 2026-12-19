# `toBeHidden()` passes when the locator finds nothing

`expect(locator).toBeHidden()` is satisfied by an element that is not
visible and equally by no element at all. A locator with a typo, or one
written against markup that has since changed, passes it forever.

On 2026-12-19 `community-board-thread-slide.spec.ts` asserted that a
thread's box stays shut while its replies load:

```ts
await expect(box).toBeHidden();
```

`box` was `row.locator('[data-slot="collapsible-content"]')`. Only another
test in the file proved that selector matches anything. A reviewer flagged
it; nothing had failed.

## Rules

- When the element is meant to be in the page and hidden, pin that it is
  there first, by something only the real element has:
  `await expect(box).toHaveAttribute('data-state', 'closed')`, then
  `toBeHidden()`.
- Keep bare `toBeHidden()` for an element that is meant to be gone, and
  only after the same locator was seen visible earlier in the test.
- The same assertion is vacuous behind an open modal, for another reason:
  role locators see nothing outside the dialog.
