# A one-sided padding class keeps the Button's other side

The board composer's Send button had its label 4px above the middle
(reported 2026-12-23): 4px of the button over the letters and 12px under
them on a phone, 12px and 19px from `md` up.

The label is in the cutout face. Its letters are all capitals, which stand
on the baseline and leave the room under it empty, so they are a little
above the middle of their line. The button was given `pt-0.5` (and `pt-1`
at the larger size) to push them down.

It pushed them up. `Button`'s default size is `h-9 px-4 py-2`.
`tailwind-merge` keeps `py-2` beside a later `pt-0.5`, and in the stylesheet
`pt-0.5` replaces only the top half of it. The
button went from 8px over and under to 2px over and 8px under: the content
box moved up 3px, and the letters with it. The phone size added in #1006
copied the class and the fault.

The fix names both sides: `pt-0.5 pb-0` on a phone and `md:pt-0.75` from
`md` up, twice the 1px and 1.5px the letters are off their line's middle.

Rules:

- A class for one side of a box (`pt-*`, `pl-*`, `mt-*`) on a shared
  component replaces that side only. Read the component's own classes
  (`src/components/ui/button.tsx`) and name the other side as well.
- Check a nudge by measuring it. The computed `padding-top` and
  `padding-bottom` showed the fault at once; the eye had passed it twice.
- To see where letters are, measure their ink, not the box the text takes.
  A `Range` around the text node gives that box, as tall as the face's rise
  and fall; `measureText` on a canvas with the element's font gives the
  ink's rise above the baseline (`actualBoundingBoxAscent`) and the face's
  (`fontBoundingBoxAscent`). Check that the face loaded first:
  `document.fonts.ready` resolves when it failed too, and the fallback has
  other letters.
- A spec cannot do that for the cutout face, which comes from the CDN
  (`the-suite-must-not-reach-the-live-cdn.md`). It pins the text's box
  instead, which is placed the same whichever face is drawn, and states
  where the face draws its letters in that box
  (`community-board-send-label.spec.ts`).
- A box with a `rotate` reports the upright box around it. To measure it,
  set `rotate: none` and `transition: none` together: `Button` has
  `transition-all`, and without the second the box is read mid-turn.
