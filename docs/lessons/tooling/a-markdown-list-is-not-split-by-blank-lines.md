# A markdown list is not split by blank lines

On 2026-12-21 a script rewrapped one item of a numbered list by taking the
text up to the next blank line. The items had no blank line between them,
so the next two items were folded into the first, and the commit carried a
broken plan.

Rules:

- Change a markdown paragraph or list item by replacing its exact old text
  with new text that is already wrapped; never rewrap by a computed span.
- After any scripted docs edit, read the diff (`git diff -- <file>`) before
  committing: Prettier passes a list folded into one item.
