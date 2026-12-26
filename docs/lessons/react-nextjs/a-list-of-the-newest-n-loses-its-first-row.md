# A list of the newest N loses its first row when one arrives

The board reads a topic's newest thirty messages. When message 31 arrives,
the next read has the new one at the end and the oldest is no longer in it.

On 2026-12-26 the list's scroll rule took "the first row changed" to mean
"older messages were loaded above". That is true only while the topic is
shorter than a page. In any longer topic every new message was read as older
ones loading, so the list did not scroll to it, and the reader's own post did
not bring them to it either. The unit and E2E specs all passed: each used a
topic of two to sixteen messages.

Rules:

- Decide what arrived by which ids are new after the first one already known,
  before looking at what became of the first row.
- To keep the reader's place, measure from a row that is in both reads, not
  from the row that was first.
- A spec for a paged list has a case with more rows than a page.
