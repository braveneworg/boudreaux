# `page.url()` is `about:blank` until the page navigates

On 2026-12-19 a spec checked redirects with `page.request.get(old, {
maxRedirects: 0 })` and read the answer's `location` header with
`new URL(location, page.url())`. The page had never been sent anywhere:
`page.request` goes through the context's API client and does not move the
page. `page.url()` was `about:blank`, and `new URL('/community',
'about:blank')` throws `TypeError: Invalid URL`. A spec deleted in the same
change had done the same thing safely, because it had loaded a page first.

Rules:

- A spec that only calls `page.request` has no page address. Resolve a
  relative `location` against a fixed origin
  (`new URL(location, 'http://origin.invalid')`) and compare its
  `pathname` and `search`, or against `baseURL` from the test info.
- When copying a check from another spec, copy the step that made it work
  too: here, the `goto` before it.
