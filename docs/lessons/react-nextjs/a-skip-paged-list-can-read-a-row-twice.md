# A skip-paged list can read a row twice

A list read newest first with `skip` and `limit` counts from the top. A row
that arrives between two reads moves every row down one, so the next page
starts with the row the last page ended on.

On 2026-12-28 the admin's list of users (`/admin/users`) flattened its pages
straight into `<li key={user.userId}>`. A signup between the first page and
the second would have listed one user twice: two rows with one key, and two
"Make admin" buttons for one person. Every spec passed, since each gave the
list one page. The code review found it by reading the query.

Rules:

- A list that joins skip-paged reads of a set that can grow lists each id
  once: join the pages through a `Map` keyed by the id.
- Its spec has a case where a later page repeats a row of an earlier one,
  and counts the rows.
- React's "two children with the same key" warning in a spec's output is
  this failure. Read a spec run for it.
