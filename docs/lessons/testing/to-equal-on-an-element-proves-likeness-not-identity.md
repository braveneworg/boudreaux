# `toEqual` on an element proves likeness, not identity

`expect(elementAfter).toEqual(elementBefore)` passes for two different DOM
nodes that look alike. Vitest compares elements by their structure, so a
node that was removed and drawn again equals the one it replaced.

On 2026-12-24 the spec of `boardReadOnScreen` had to prove that the line
"New things are not loading right now." is the same element through a
further failed read, so that a screen reader hears it once and not on every
poll. The case held the line before the read and compared it with the line
after, with `toEqual`. A mutation that gave the line a `key` that changes
while a read is in flight, which mounts a new element twice per poll, passed
every case.

Two things hid it. `toEqual` saw two alike elements. And the first element
was held before the pane had drawn the read in flight, so the spec never
saw the element in the middle.

Rules:

- A case that says "the same element" uses `toBe`. `toEqual` is for values.
- Hold the element again at each state the code can draw, not only before
  and after: wait on something the state shows, then hold it.
- Prove such a case by a mutation that remounts the element. A case no
  mutation fails proves nothing.
