# A portaled form still submits the form around it

A Radix dialog renders its content in a portal on `<body>`, so in the DOM
its form is nowhere near the control that opened it. React does not go by
the DOM: an event bubbles through the React tree, from the portal's content
up through the component that rendered the dialog. A `submit` inside the
dialog therefore reaches the `onSubmit` of any form the dialog's component
sits in.

## What failed

On 2026-12-23 the board's search dialog was rendered inside the header's
`<form role="search">`, next to the field it stands in for on a phone.
Enter in the dialog ran the dialog's search and then the header's, which
pushed the header's own term to the address: on the results view, every
search in the dialog added a history entry for the old search.

The dialog's unit spec rendered the dialog alone, and the E2E spec typed
and never pressed Enter. A reviewer rendered the header, pressed Enter in
the dialog and read `pushState`.

## Rules

- Do not render a dialog that holds a form inside another form. Put it
  beside the form and place it with layout.
- When a component gains a dialog, test the dialog from the component that
  hosts it, not only alone: `board-main-header.spec.tsx` "keeps a search
  made in the dialog out of the address".
- In E2E, drive a search field the way a reader does: press Enter, and
  assert what must not change as well as what must.
