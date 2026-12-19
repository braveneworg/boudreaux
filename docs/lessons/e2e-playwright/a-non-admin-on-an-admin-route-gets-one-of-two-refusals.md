# A non-admin on an admin route gets one of two refusals

On 2026-12-18 the spec for the reported members page asserted that a
signed-in user who is not an admin sees the not-found page at
`/admin/community/reported-members`. It passed, and review still caught it:
the assertion held only because a fresh test context makes its first request
with no role cached in the session cookie. With the role cached, the proxy
answers `403 {"error":"Forbidden"}` before any page renders, and the same
test fails.

The rule was already written down, under another category:
[the proxy gates `/admin` before any page](../react-nextjs/the-proxy-gates-admin-routes-before-any-page.md).
It was not loaded, because the work looked like E2E work and not like
routing work.

Rules:

- For any route under `/admin`, assert either refusal:
  `page.getByText('Forbidden').or(page.getByRole('img', { name: 'page not found' }))`,
  or the admin layout's "Something went wrong" heading where the layout's
  gate is the one that answers. `community-board-reported-members.spec.ts` has the
  pattern.
- Before writing a spec that visits `/admin` as anyone but an admin, read
  the lesson linked above.
