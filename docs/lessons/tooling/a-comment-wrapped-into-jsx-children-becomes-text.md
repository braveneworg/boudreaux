# A comment wrapped into JSX children becomes text

`Board` returned a `<div>` with a `//` comment above it, inside the
parentheses of `return (`. A script wrapped everything in the parentheses
in `<BoardComposerProvider>`. The comment was then a child of the provider,
and a `//` line among JSX children is text: the board would have printed
it. Prettier made it worse by reflowing the three lines as a paragraph.
No type check and no lint rule reports it.

- Before wrapping what a `return (` holds in another element, look for a
  `//` or `/* */` comment above the first element. Rewrite it as
  `{/* … */}`, or move it above the `return`.
- Read the diff of a scripted edit before running anything else on the
  file. The formatter runs after the diff is read, not before.
