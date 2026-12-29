# A wait that already holds is no wait

On 2026-12-28 (branch `feat/board-more-room`) a new spec narrowed the
board's topic list to its own five seeded topics: it filled the topic search
and then waited with `await expect(boardTopicStrips(page)).toHaveCount(5)`.
The next step counted the topics that show whole in the list and got 0.

The database held those five topics and no others, so the list already
showed five strips before anything was typed. The count passed at once. The
search is asked for 300ms after the last key, and the list then shows its
loading rows until the answer comes, so the spec measured a list with no
topics in it. The failure screenshot showed the loading rows.

An auto-retrying expectation waits only while it is false. When the state it
names is the state the page was in before the action, it says nothing about
whether the action has happened yet.

Rules:

- After an action that reloads a list, wait for something that was not true
  before it. The search's own response is one:
  `page.waitForResponse((response) => response.url().includes('search=…'))`,
  started before the field is filled, and only then the count.
- Before writing a wait, ask what the same line reads if it runs before the
  action takes effect. If the answer is "the same", it is not a wait.
- On a clean local database a spec's own rows are often the only rows. A
  count that is a real wait in CI, where other specs' rows are in the list,
  can hold from the start locally, and the other way round.
- A measurement of 0 right after a filter, a sort or a navigation is first a
  list that was still loading. Look at the failure screenshot before the
  layout.
