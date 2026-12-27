# ADR-0041: A retired topic category is read as General, and no topic is rewritten

- **Status**: Proposed. The owner asked on 2026-12-27 for 44 topic
  categories, General and 43 new ones, in place of the board's ten, and
  approved each name. They were told that topics in the nine that go are
  shown under General. How that is done, and the headings in the dropdown,
  are this record's choices; merging the change that carries it accepts
  them.
- **Date**: 2026-12-27

## Context

A topic's category is a name stored on its row, and the names it may be are
a fixed list in the code. Nine of the ten names leave that list. Topics on
the live board are stored with some of them, and pages opened before the
deploy still ask for them.

A rollback changes nothing in the database
([ADR-0021](0021-a-rollback-is-code-only-and-targets-a-version-tag.md)), so
the version before this one has to be able to read what this one stores.

## Decision

**What is stored stays as it is. The board reads a category it does not
have as General.**

- **The version before this one learned to do so first** (#1052). After a
  rollback, a topic of a new category is one of General's until this version
  is back, and then has its own category again.
- **The schema's list keeps the retired names** and only gains the new
  ones, because topics are stored with them. The rollback tripwire therefore
  stays clear. The app's own list has the 44, and a new topic is refused any
  other.
- **A stored category and a shown one are two types.** `StoredBoardCategory`
  has the retired names and `BoardCategory` has not, so the type checker
  finds a read that forgets the step between them.
- **An address or a request that names a retired category leads to General's
  topics**, as that is where its topics are. A shared link keeps working, and
  so does a page left open during the deploy. In a request, a name the board
  never had is still refused.
- **A retired name is never used again.** The topics stored with it would
  come back under the new meaning.
- **The dropdown lists the 43 under seven headings.** The headings order the
  dropdown and mean nothing else: they are not stored, searched or shown on
  a topic.

## Alternatives considered

- **Rewriting the stored topics to General.** It would be a change to live
  data for no change on screen, and a rollback could not undo it.
- **Finding each old topic a new category.** Shows became Live Shows, Tour
  Dates, House Shows and Festivals, and only a person can say which of them
  a topic is about.
- **Taking the retired names out of the schema's list.** The list would no
  longer describe what is stored, and the tripwire would block a rollback in
  the middle of an incident.

## Consequences

- Another category is added in two places, `board-categories.ts` and the
  schema's list, and the type checker fails until both have it.
- One that is retired moves to `BOARD_RETIRED_CATEGORIES`, and stays in the
  schema's list.
- After a rollback, a page left open on one of the 43 is refused its list by
  the older version until it is reloaded. That version is out already and
  cannot be changed.
- A retired category that a moderator had archived is no longer on the
  archive page. Its topics are shown under General, archived or not.
