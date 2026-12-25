/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardComposerProvider } from '@/components/board/board-composer';
import { BoardComposerBar } from '@/components/board/board-composer-bar';
import { boardViewerFixture, boardViewerStateFixture } from '@/components/board/board-fixtures';
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import type { BoardViewerState } from '@/lib/types/domain/board';
import type { BoardDraftAttachment, BoardDraftState } from '@/lib/types/domain/board-attachment';
import { putWithProgress } from '@/lib/utils/put-with-progress';

import { createQueryClient } from './create-query-wrapper';

/**
 * What the specs of the board's composer share: the board as the composer
 * sees it, the reads the server answers, and a member's hands on the bar.
 *
 * The specs stand in for the server at its seam and nowhere nearer: the
 * Server Actions, `fetch`, and the `PUT` that carries a file with its
 * progress. Each spec file mocks the action modules and `putWithProgress`
 * itself, since a mock is the file's own.
 */

export interface BoardComposerTopic {
  id: string;
  title: string;
}

export const FLEXI: BoardComposerTopic = { id: 'a'.repeat(24), title: 'Flexi discs' };
export const ZINES: BoardComposerTopic = { id: 'b'.repeat(24), title: 'Zine swap' };
export const SONG = new File(['x'], 'demo.mp3', { type: 'audio/mpeg' });
export const DRAFT_ID = 'd'.repeat(24);

/** A file of a name, a type and a size: the size is said, not filled, so a large one costs nothing. */
export const fileOf = (name: string, type: string, bytes = 1024): File => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });

  return file;
};

/** Who is looking: a member who attaches as said, `never` for one who cannot. */
export const memberWhoAttaches = (attaches: BoardAttaches = 'freely'): BoardViewerState =>
  boardViewerStateFixture({ viewer: boardViewerFixture({ attaches }) });

export const NO_DRAFT: BoardDraftState = { agreed: true, draft: null };

/** The server's answer for a member with a draft attachment: ready, unless said otherwise. */
export const draftOf = (over: Partial<BoardDraftAttachment> = {}): BoardDraftState => ({
  agreed: true,
  draft: {
    id: DRAFT_ID,
    kind: 'AUDIO',
    fileName: 'demo.mp3',
    state: 'ready',
    error: null,
    progress: null,
    ...over,
  },
});

/** A read the server answers with an error. */
export const READ_FAILS = Symbol('the read fails');
/** A read the server has not answered yet, and does not while the test looks. */
export const READ_WAITS = Symbol('the read waits');

const DRAFT_PATH = '/api/board/attachments/draft';
const server = {
  /** What each path answers, by how the address starts. */
  answers: new Map<string, unknown>(),
  /** Every address asked for, oldest first. */
  asked: [] as string[],
};

const answerRead = async (input: RequestInfo | URL): Promise<Response> => {
  const url = String(input);
  server.asked.push(url);
  const path = [...server.answers.keys()].find((start) => url.startsWith(start));
  // An answer may be a promise of one: that read waits until the test answers it.
  const answer = await (path === undefined ? READ_FAILS : server.answers.get(path));
  if (answer === READ_WAITS) {
    return new Promise<Response>(() => undefined);
  }

  return answer === READ_FAILS
    ? new Response('{}', { status: 500 })
    : new Response(JSON.stringify(answer));
};

/** What a path answers from now on: every read of an address that starts with it. */
export const serveBoardRead = (path: string, answer: unknown): void => {
  server.answers.set(path, answer);
};

/**
 * What the read of the member's draft attachment answers from now on. Given
 * a promise, each read waits until the test resolves it.
 */
export const serveDraft = (
  answer: BoardDraftState | Promise<BoardDraftState> | typeof READ_FAILS | typeof READ_WAITS
): void => {
  serveBoardRead(DRAFT_PATH, answer);
};

/** How many times the draft attachment has been read. */
export const draftReads = (): number =>
  server.asked.filter((url) => url.startsWith(DRAFT_PATH)).length;

/** Give the spec file that calls it the server's reads, fresh before each test: no draft, agreed. */
export const installBoardComposerServer = (): void => {
  beforeEach(() => {
    server.answers = new Map([[DRAFT_PATH, NO_DRAFT]]);
    server.asked = [];
    vi.stubGlobal('fetch', answerRead);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
};

export interface BoardComposerSceneProps {
  /** Who is looking; a member who attaches freely unless said. */
  viewerState?: BoardViewerState;
  /** The topic on screen; `null` under a view. */
  topic?: BoardComposerTopic | null;
  /** What else is on the board, inside the composer: a message list, a probe. */
  beside?: ReactNode;
}

const FREELY = memberWhoAttaches();

const Scene = ({ viewerState = FREELY, topic = FLEXI, beside }: BoardComposerSceneProps) => (
  <BoardComposerProvider viewerState={viewerState}>
    {beside}
    <BoardComposerBar viewerState={viewerState} topic={topic} mentionNames={['ann', 'bo']} />
  </BoardComposerProvider>
);

/**
 * Open the board as the composer sees it: who is looking, and the bar for
 * the topic on screen.
 *
 * @returns `show`, which changes who is looking or what is on screen and
 *   keeps the rest; `leave`, which leaves the board.
 */
export const renderBoardComposer = (props: BoardComposerSceneProps = {}) => {
  const client = createQueryClient();
  let shown = props;
  const scene = (): ReactNode => (
    <QueryClientProvider client={client}>
      <Scene {...shown} />
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(scene());

  return {
    show: (next: BoardComposerSceneProps): void => {
      shown = { ...shown, ...next };
      rerender(scene());
    },
    leave: unmount,
  };
};

/**
 * A wrapper that mounts the composer, for a spec of something the board
 * draws inside it: a message with its thread, a list, an editor.
 *
 * @param viewerState - Who is looking; a member who cannot attach unless said.
 */
export const createBoardComposerWrapper = (
  viewerState: BoardViewerState = boardViewerStateFixture()
) => {
  const client = createQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <BoardComposerProvider viewerState={viewerState}>{children}</BoardComposerProvider>
    </QueryClientProvider>
  );

  return Wrapper;
};

/** The field for a message of a topic's own, once its editor is ready. */
export const composerField = ({ title }: BoardComposerTopic = FLEXI): Promise<HTMLElement> =>
  screen.findByRole('textbox', { name: `Message ${title}` });

/**
 * Write a mention with the toolbar, which is how a spec puts words in the
 * field: the body is then `<p>@name </p>`.
 */
export const mention = async (name: string): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Mention someone' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: `@${name}` }));
};

export const sendButton = (): HTMLElement => screen.getByRole('button', { name: 'Send' });

/** Write `@bo` in the open topic's field and press Send. */
export const writeAndSend = async (topic: BoardComposerTopic = FLEXI): Promise<void> => {
  await composerField(topic);
  await mention('bo');
  await userEvent.click(sendButton());
};

export const attachButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Attach video or audio' });

/** Pick a file to attach, once the bar knows whether one is waiting. */
export const pickFile = async (file: File = SONG): Promise<void> => {
  await waitFor(() => expect(attachButton()).toBeEnabled());
  // The picker's own filter is the browser's; the composer's rule is what is under test.
  await userEvent.upload(screen.getByLabelText('File to attach'), file, { applyAccept: false });
};

/** Pick a file whose `PUT` never settles: it is on its way for as long as the test looks. */
export const pickFileThatStaysOnItsWay = async (file: File = SONG): Promise<void> => {
  vi.mocked(putWithProgress).mockImplementationOnce(() => new Promise<void>(() => undefined));
  await pickFile(file);
  await screen.findByText(`Uploading ${file.name}`);
};

/** The signal the first file's `PUT` was given: aborted once the upload is cancelled. */
export const putSignal = (): AbortSignal | undefined =>
  vi.mocked(putWithProgress).mock.calls[0]?.[2].signal;
