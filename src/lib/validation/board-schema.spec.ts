/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardDecisionInputSchema,
  boardMessagePageQuerySchema,
  boardMessageSearchQuerySchema,
  boardModeratorGrantInputSchema,
  boardTopicFormSchema,
  boardTopicListQuerySchema,
  boardVoteInputSchema,
  createBoardTopicInputSchema,
  postBoardMessageInputSchema,
  splitBoardTags,
} from './board-schema';

const ID = 'a'.repeat(24);
const AT = '2026-12-17T10:00:00.000Z';

describe('boardTopicListQuerySchema', () => {
  it('reads an empty query as the first page of the trending list', () => {
    expect(boardTopicListQuerySchema.parse({})).toEqual({
      sort: 'trending',
      skip: 0,
      take: 20,
      search: '',
    });
  });

  it('reads the values a query string carries as text', () => {
    expect(
      boardTopicListQuerySchema.parse({ sort: 'oldest', skip: '40', take: '10', search: ' zines ' })
    ).toEqual({ sort: 'oldest', skip: 40, take: 10, search: 'zines' });
  });

  it.each([
    ['an order it does not know', { sort: 'loudest' }],
    ['a negative offset', { skip: '-1' }],
    ['a page larger than the list allows', { take: '41' }],
    ['a search longer than the limit', { search: 'x'.repeat(81) }],
  ])('refuses %s', (_name, query) => {
    expect(boardTopicListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('boardMessagePageQuerySchema', () => {
  it('reads a topic alone as its newest page', () => {
    expect(boardMessagePageQuerySchema.parse({ topic: ID })).toEqual({ topic: ID });
  });

  it('reads a cursor as where the page before it starts', () => {
    expect(boardMessagePageQuerySchema.parse({ topic: ID, at: AT, id: ID })).toEqual({
      topic: ID,
      at: AT,
      id: ID,
    });
  });

  it.each([
    ['no topic', {}],
    ['a topic that is not an id', { topic: 'flexi' }],
    ['half a cursor: the moment alone', { topic: ID, at: AT }],
    ['half a cursor: the id alone', { topic: ID, id: ID }],
    ['a moment that is not one', { topic: ID, at: 'yesterday', id: ID }],
  ])('refuses %s', (_name, query) => {
    expect(boardMessagePageQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('boardMessageSearchQuerySchema', () => {
  it('trims the term', () => {
    expect(boardMessageSearchQuerySchema.parse({ q: '  @ann ' })).toEqual({ q: '@ann' });
  });

  it.each([
    ['no term', {}],
    ['a blank term', { q: '   ' }],
    ['a term longer than the limit', { q: 'x'.repeat(81) }],
  ])('refuses %s', (_name, query) => {
    expect(boardMessageSearchQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('createBoardTopicInputSchema', () => {
  const topic = { title: 'Flexi discs', description: '', category: 'VINYL', tags: ['flexi'] };

  it('accepts a topic with no description and no tags', () => {
    expect(createBoardTopicInputSchema.parse({ ...topic, tags: [] })).toEqual({
      ...topic,
      tags: [],
      attachmentId: null,
    });
  });

  it('takes the draft that goes with the description', () => {
    expect(createBoardTopicInputSchema.parse({ ...topic, attachmentId: ID }).attachmentId).toBe(ID);
  });

  it.each([
    ['title', { title: 'ab' }, 'Give the topic a title of at least 3 characters.'],
    ['title', { title: 'x'.repeat(121) }, 'Keep the title to 120 characters.'],
    ['description', { description: 'x'.repeat(40_001) }, 'Keep the description to 600 characters.'],
    ['category', { category: 'LOUD' }, 'Choose a category.'],
    ['category', { category: 'RECORDS' }, 'Choose a category.'],
    ['tags', { tags: ['a', 'b', 'c', 'd', 'e', 'f'] }, 'Add up to 5 tags.'],
  ])('puts a refusal on the %s field in words a member can read', (field, over, message) => {
    const result = createBoardTopicInputSchema.safeParse({ ...topic, ...over });

    expect(result.error?.issues.map(({ path, message: text }) => [path[0], text])).toEqual([
      [field, message],
    ]);
  });
});

describe('postBoardMessageInputSchema', () => {
  it('accepts a message, and a reply under another', () => {
    const reply = { topicId: ID, parentId: ID, bodyHtml: '<p>hi</p>', attachmentId: null };

    expect(postBoardMessageInputSchema.parse(reply)).toEqual(reply);
    expect(postBoardMessageInputSchema.safeParse({ ...reply, parentId: null }).success).toBe(true);
  });

  it('takes a message that names no draft as one with none', () => {
    const sent = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>' };

    expect(postBoardMessageInputSchema.parse(sent).attachmentId).toBeNull();
  });

  it('accepts the draft to post with a message', () => {
    const sent = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>', attachmentId: ID };

    expect(postBoardMessageInputSchema.parse(sent).attachmentId).toBe(ID);
  });

  it.each([
    ['a topic that is not an id', { topicId: 'x' }],
    ['no body', { bodyHtml: '' }],
    ['a body far past anything the editor writes', { bodyHtml: 'x'.repeat(40_001) }],
    ['a draft that is not an id', { attachmentId: 'x' }],
  ])('refuses %s', (_name, over) => {
    expect(
      postBoardMessageInputSchema.safeParse({ topicId: ID, parentId: null, bodyHtml: 'x', ...over })
        .success
    ).toBe(false);
  });
});

describe('boardVoteInputSchema', () => {
  it.each([1, -1])('accepts a vote of %s', (value) => {
    expect(boardVoteInputSchema.parse({ messageId: ID, value })).toEqual({ messageId: ID, value });
  });

  it.each([0, 2, '1'])('refuses a vote of %s', (value) => {
    expect(boardVoteInputSchema.safeParse({ messageId: ID, value }).success).toBe(false);
  });
});

describe('boardDecisionInputSchema', () => {
  it.each(['APPROVED', 'REMOVED'])('accepts the decision %s', (status) => {
    expect(boardDecisionInputSchema.safeParse({ messageId: ID, status }).success).toBe(true);
  });

  it('refuses holding a message again', () => {
    expect(boardDecisionInputSchema.safeParse({ messageId: ID, status: 'HELD' }).success).toBe(
      false
    );
  });
});

describe('boardModeratorGrantInputSchema', () => {
  const read = (emailOrUsername: unknown) =>
    boardModeratorGrantInputSchema.safeParse({ emailOrUsername });

  it('names the user by their email, lower-cased, when it is given one', () => {
    expect(read(' Fan@Example.com ').data).toEqual({
      emailOrUsername: { email: 'fan@example.com' },
    });
  });

  it('names the user by their username when it is given one', () => {
    expect(read(' fan ').data).toEqual({ emailOrUsername: { username: 'fan' } });
  });

  it.each([
    ['nothing', ''],
    ['an email with no domain', 'fan@'],
    ['what no username can hold', 'tape hiss'],
    ['a username of one character', 'a'],
    ['no text', 7],
  ])('refuses %s', (_name, typed) => {
    expect(read(typed).success).toBe(false);
  });

  it('says what to enter of what is neither', () => {
    expect(read('tape hiss').error?.issues.map(({ message }) => message)).toEqual([
      'Enter an email address or a username.',
    ]);
  });
});

describe('splitBoardTags', () => {
  it('reads tags typed with commas, dropping the blanks', () => {
    expect(splitBoardTags(' vinyl, #merch table ,, first-pressing ')).toEqual([
      'vinyl',
      '#merch table',
      'first-pressing',
    ]);
  });

  it('reads nothing typed as no tags', () => {
    expect(splitBoardTags('   ')).toEqual([]);
  });
});

describe('boardTopicFormSchema', () => {
  const form = {
    title: 'Flexi discs',
    description: '',
    category: 'VINYL',
    tags: 'flexi, 7-inch',
  };

  it('accepts the form as typed, its tags as one line of text', () => {
    expect(boardTopicFormSchema.parse(form)).toEqual(form);
  });

  it('refuses a sixth tag on the tags field', () => {
    const result = boardTopicFormSchema.safeParse({ ...form, tags: 'a, b, c, d, e, f' });

    expect(result.error?.issues.map(({ path, message }) => [path[0], message])).toEqual([
      ['tags', 'Add up to 5 tags.'],
    ]);
  });

  it('keeps the title rule of the action it feeds', () => {
    const result = boardTopicFormSchema.safeParse({ ...form, title: 'ab' });

    expect(result.error?.issues[0]?.message).toBe(
      'Give the topic a title of at least 3 characters.'
    );
  });
});
