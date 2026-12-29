# A pointer moved in one step may not leave what it was on

A tooltip opens while its button is pointed at, and closes when the pointer
leaves. A spec that hovers the button and then sends the pointer to a far
corner in one step can find the tooltip still open.

On 2026-12-28 the new case for the board's Attach button did this:

```ts
await attachButton(page).hover();
await page.mouse.move(0, 0);
await expect(tooltip).toHaveCount(0);
```

It passed when the spec ran alone. In the run of every board spec it
failed: the tooltip was still there after ten seconds. `mouse.move` with no
steps sends one move, at the place the pointer ends. With five steps the
case passed in that run, and twenty times in a row with four workers.

The likely cause, which was not traced to its end: the tooltip's content
can itself be pointed at, so Radix keeps it open while the pointer crosses
to it, and judges where the pointer is going from the moves it sees. One
jump gives it nothing to judge by.

Rules:

- Take the pointer away as a hand does: `page.mouse.move(x, y, { steps: 5 })`.
- A case about hover that passed alone is not proved. Run it with the specs
  around it before saying that it passes.
