# A closed popover hands focus back after it is gone

A Radix popover that closes stays on the page for its exit animation (the
`animate-out` classes of `src/components/ui/popover.tsx`, 150 ms by
tw-animate-css's default), unmounts, and only then, in a `setTimeout(0)`,
focuses its trigger (`FocusScope`'s unmount, `Popover`'s
`onCloseAutoFocus`). It leaves focus alone when it saw a press or a focus
outside itself, but it can only see one while it is mounted, and it counts
a press at its `click`, not at its `pointerdown`.

A press on another popover's trigger whose `click` lands between the
unmount and that timer is seen by nobody. The second popover opens and
takes focus, the first trigger takes it back a moment later, the second
popover reads that as focus outside itself and closes.

## What failed

On 2026-12-24, shard 1 of CI run 51698075555 failed
`admin-video-artist-review.spec.ts` "matched chip + new-artist block +
persistence after save". The run was for PR #1025, which touches no video
or E2E file. The click on the `Add "Zora Quill Brandt"` option logged
"element is not stable" twice, then "element was detached from the DOM",
and the test ran to its 135 s timeout.

The spec picked the primary artist and pressed "Featured artists" 200 ms
later. The trace's DOM snapshots show what the press met:

- Just before the press, the primary list was still on the page with
  `data-state="closed"`.
- When the press returned, 86 ms later, the primary list was gone, and the
  featured list was on the page with `data-state="closed"` and its trigger
  `aria-expanded="false"`. It had opened and closed inside the press.
- The spec then typed into the closing list's field, which was still there
  for its fade. The option appeared, `toBeVisible()` passed, and the list
  unmounted under the click.
- The network log holds no request after the page's own name lookup, 270 ms
  before the press. Nothing landed.

## How it was reproduced

- An init script that gives zero-delay timers 400 ms, so the focus return
  waits. A press sent as soon as the primary list was gone lost the
  featured list in 7 runs of 7, four on the dev server and three on the
  production build. The page's own log named the caller,
  `onCloseAutoFocus` from `FocusScope`'s unmount, about 350 ms after the
  featured list mounted.
- The same stretched page with the pick made by `pickPrimaryArtist`: 6 runs
  of 6 kept the list, three on each server.
- An untouched page on the dev server, the CPU throttled four times, the
  press sent from 150 to 195 ms after the pick in 1 ms steps: 1 of 138 lost
  the list. The press landed 3 ms after the primary list unmounted, and the
  focus return ran 32 ms after the press, 9 ms after the featured list had
  mounted.

Looping a spec is no way to see it: 120 local runs of the form spec passed
on 2026-10-04. By the source, a press that lands while the list is still
fading is seen by it, and a press after the focus return has nothing left
to lose to. Only the gap between the two loses the list. The init script
that stretches it:

```ts
await page.addInitScript(() => {
  const realSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) =>
    realSetTimeout(
      handler,
      delay === undefined || delay === 0 ? 400 : delay,
      ...rest
    )) as typeof window.setTimeout;
});
```

## The diagnosis of 2026-10-04 did not hold

The same symptom in `admin-video-form.spec.ts` (run 37236836645, #828) was
put down to the review section's name lookup landing under the open
popover, from the trace's timeline alone, and both specs were made to wait
for the "Links to existing artist" chip.

- On the new-video form the chip appears 400 ms or more after the pick, so
  the wait outlasted the fade and the spec stopped failing.
- On the review video's edit page the chip is on the page before the pick:
  the seeded video already names that artist. In the failing trace the wait
  passed in 8 ms. It waited for nothing.
- A lookup held with `page.route` and released under the open featured list
  did not close it, in 4 runs of 4.

That run's trace is gone, so whether it was this race is not established.

## The fix

`pickPrimaryArtist` (`e2e/helpers/video-primary-artist.ts`) makes the pick
and ends with `await expect(trigger).toBeFocused()`. Both specs that open
the featured list after a pick call it. The artist-review spec's chip wait
is gone. The form spec still expects the chip, after the featured artist
is added, where it no longer stands between the pick and the press.
`admin-video-primary-artist-pick.spec.ts` reads the page once when the
helper returns, with no retry: without the wait it finds the list still on
the page and focus inside it, 5 runs of 5 on each server.

The product code is unchanged. An admin would have to finish a press on
another popover's trigger in the few milliseconds after the list unmounts,
150 to 200 ms after picking. If that is ever wanted, the place is the first
popover's `onCloseAutoFocus`: leave focus where it is when it has already
moved on.

## Rules

- A pick that closes a Radix popover is over when its trigger has focus
  again. Wait for `expect(trigger).toBeFocused()` before pressing anything
  that opens another popover. The list being gone is not enough: the focus
  return is still queued.
- This was shown for a popover opened after a popover. Dropdown menus,
  selects and dialogs hand focus back from the same unmount hook, so
  expect the same of them. A modal dialog opened next refuses a focus
  outside itself (`DialogContentModal`'s `onFocusOutside`), so
  `admin-venue-edit.spec.ts`, which picks a venue and presses "Edit venue"
  at once, should not lose its dialog this way. That was read from the
  source and not probed.
- A wait added for a race is read in a trace before it is trusted. One that
  passes in a few milliseconds found its condition already true and places
  nothing.
- `toBeVisible()` passes on an element inside a layer that is fading out.
  "Visible, then detached, and never back" means the layer was already
  closing: read its `data-state` in the snapshot of the action before.
- Read the trace's DOM snapshots (`frame-snapshot` entries of `*.trace`)
  for the state at each action before reasoning from the timeline. They
  hold every attribute, and a screencast frame holds only what was last
  painted.
- A cause taken from a timeline is a guess until the event is made to
  happen on purpose. Hold the request, or stretch the timer, and watch.
- A gap a few milliseconds wide is stretched, not timed: delay the timer
  that closes it and act inside it.
