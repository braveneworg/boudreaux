# `dark:` styles follow the reader's computer by default

On 2026-12-26 the board's open "1 reply" button was found with white words on
a near-white background when it was hovered. Its own classes were right:
`hover:bg-zinc-800 hover:text-zinc-50`. The `ghost` button under them also has
`dark:hover:bg-accent/50`, and the owner's computer was in dark mode.

Tailwind v4 compiles `dark:` to `prefers-color-scheme: dark` unless it is told
otherwise. The site is light only (`providers.tsx` sets the class with
`next-themes`), so every `dark:` style from shadcn applied to those readers
alone. `tailwind-merge` does not help: `dark:hover:bg-*` and `hover:bg-*` are
different variants to it, so both stay.

That was half of it. The same button was reported again an hour later. The
theme was `defaultTheme="light"`, and `next-themes` puts a theme saved in the
browser before a default. Any app opened on the same address can have saved
one, as others on `localhost:3000` do, under the same key, `theme`. The theme
is forced now.

Rules:

- A site with one theme says `forcedTheme`, not `defaultTheme`.
- `globals.css` ties `dark:` to the `.dark` class with `@custom-variant dark`.
  Keep that line for as long as the theme is set by class.
- When a style is wrong for one person and right for you, compare the settings
  of the two computers: dark mode, less motion, more contrast.
- Playwright and most screenshots are in light mode. Prove it in dark with
  `page.emulateMedia({ colorScheme: 'dark' })`, as
  `dark-mode-computer.spec.ts` does.
