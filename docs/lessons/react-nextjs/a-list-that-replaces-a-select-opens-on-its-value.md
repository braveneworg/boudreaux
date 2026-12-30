# A list that replaces a select opens on its value

On 2026-12-29 the category of a new topic changed from a Radix `Select`
to a list that is searched and that shows a page of categories at a time
(a `Popover` holding a cmdk `Command`). Three things a select does by
itself were lost, and the code review found them, not a spec:

- A select opens on its value. The list opened on its first page with
  the keys on General, so Enter in a list opened again changed a chosen
  Folk Punk to General.
- A select shows its value marked. The mark was drawn only on a category
  that was listed, and 32 of the 44 stand past the first page.
- End goes to the last option. cmdk goes to the last option it finds in
  the document, which was the last of the page.

Rules:

- A list that takes a select's place is opened again in a spec with a
  value from past its first page: the value is listed, marked, in view,
  and still the value after Enter.
- `<Command defaultValue={…}>` puts the keys on the value's option, and
  cmdk scrolls to it as the list opens. It does so only for an option
  that is listed, so the list starts with the pages up to its value.
- cmdk's End, and its ArrowDown with the command key, go to the last
  option in the document. A list that shows part of its options lists
  them all in `onKeyDown`, inside `flushSync`, before cmdk reads them.
