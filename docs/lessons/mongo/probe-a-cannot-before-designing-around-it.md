# Probe a "cannot" before designing around it

ADR-0006 and a comment in `artist-service.ts` said the data layer could not
filter joined rows in a query. Code was written around that: filters ran in
memory, which needs the gate fields in every public projection and breaks
offset paging when it drops parent rows. Nobody had tested the claim. A probe
on the Docker Mongo (2026-09-28), with prefixed rows that were deleted
afterwards, found every shape in question worked.

Rules:

- A claim that the stack "cannot" do something is a hypothesis until a probe
  has run. Probe it before designing around it, and keep the probe as a
  contract case.
- Filter related records with a query of their own (ADR-0036). Filter in
  memory only when the code must see the rows it drops, and say why in a
  comment.
- An admin screen may read through a public route. Before filtering a public
  read, grep for its consumers: on 2026-09-28 three public routes turned out
  to feed admin edit screens, which need the unfiltered rows.
