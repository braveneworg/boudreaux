// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { onBoardChange } from '@/lib/board/board-change-signal';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';

import {
  createBoardTopicAction,
  markBoardAnnouncementsReadAction,
  postBoardMessageAction,
  voteBoardMessageAction,
} from './board-actions';
import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from './board-attaching-actions';
import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from './board-attachment-actions';
import {
  decideBoardMessageAction,
  grantBoardModeratorAction,
  kickBoardMemberAction,
  makeBoardSuperUserAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from './board-moderation-actions';
import { confirmBoardPictureAction, requestBoardPictureAction } from './board-picture-actions';

/**
 * Which of the board's actions tell every open board to read again. The
 * signal is the real one; the services behind the actions are stubbed, and
 * answer nothing unless a test says otherwise.
 */

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// Letting a member back is written to the audit log, which this spec does not read.
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: { create: vi.fn() } }));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { post: vi.fn(), vote: vi.fn() },
}));
vi.mock('@/lib/services/board-announcement-service', () => ({
  BoardAnnouncementService: { markRead: vi.fn() },
}));
vi.mock('@/lib/services/board-moderation-service', () => ({
  BoardModerationService: { decide: vi.fn() },
}));
vi.mock('@/lib/services/board-standing-service', () => ({
  BoardStandingService: {
    allowAttaching: vi.fn(),
    disallowAttaching: vi.fn(),
    setAttachExempt: vi.fn(),
    makeSuperUser: vi.fn(),
    grantModerator: vi.fn(),
    removeModerator: vi.fn(),
    removeMember: vi.fn(),
    restoreMember: vi.fn(),
  },
}));
vi.mock('@/lib/services/board-attachment-service', () => ({
  BoardAttachmentService: {
    requestUpload: vi.fn(),
    confirmUpload: vi.fn(async () => ({ attachmentId: 'c'.repeat(24), reencodeStarted: true })),
    runReencode: vi.fn(),
    removeDraft: vi.fn(),
  },
}));
vi.mock('@/lib/services/board-picture-service', () => ({
  BoardPictureService: {
    requestUpload: vi.fn(),
    confirmUpload: vi.fn(async () => ({ pictureId: 'c'.repeat(24), reencodeStarted: true })),
    runReencode: vi.fn(),
  },
}));
vi.mock('next/server', () => ({ after: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const ID = 'b'.repeat(24);
const user = { id: USER_ID, username: 'ann', role: 'admin' };
const viewer: BoardViewer = {
  id: USER_ID,
  username: 'ann',
  isAdmin: true,
  isModerator: true,
  isRemoved: false,
  attaches: 'freely',
};

const topic = { title: 'Flexi discs', description: '', category: 'VINYL', tags: [] };
const message = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>' };

const heard = vi.fn();
let stopListening = (): void => {};

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
  vi.mocked(BoardMessageService.post).mockReset();
  heard.mockReset();
  stopListening = onBoardChange(heard);
});

afterEach(() => {
  stopListening();
});

describe.each([
  ['createBoardTopicAction', createBoardTopicAction, topic],
  ['postBoardMessageAction', postBoardMessageAction, message],
  ['decideBoardMessageAction', decideBoardMessageAction, { messageId: ID, status: 'APPROVED' }],
  ['kickBoardMemberAction', kickBoardMemberAction, { userId: ID }],
  ['restoreBoardMemberAction', restoreBoardMemberAction, { userId: ID }],
] as const)('%s, which changes what every reader sees', (_name, action, input) => {
  it('tells the open boards to read again, once', async () => {
    await action(input);

    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  ['voteBoardMessageAction', voteBoardMessageAction, { messageId: ID, value: 1 }],
  ['markBoardAnnouncementsReadAction', markBoardAnnouncementsReadAction, undefined],
  ['grantBoardModeratorAction', grantBoardModeratorAction, { emailOrUsername: 'fan' }],
  ['removeBoardModeratorAction', removeBoardModeratorAction, { username: 'fan' }],
  ['allowBoardAttachingAction', allowBoardAttachingAction, { username: 'fan' }],
  ['disallowBoardAttachingAction', disallowBoardAttachingAction, { username: 'fan' }],
  ['exemptBoardAttachingAction', exemptBoardAttachingAction, { username: 'fan', exempt: true }],
  [
    'requestBoardUploadAction',
    requestBoardUploadAction,
    { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false },
  ],
  [
    'confirmBoardUploadAction',
    confirmBoardUploadAction,
    { uploadKey: `uploads/${ID}/11111111-2222-3333`, fileName: 'take.mp3' },
  ],
  ['removeBoardDraftAction', removeBoardDraftAction, { attachmentId: ID }],
  ['makeBoardSuperUserAction', makeBoardSuperUserAction, { messageId: ID }],
  [
    'requestBoardPictureAction',
    requestBoardPictureAction,
    { contentType: 'image/jpeg', fileSize: 2048, acceptAgreement: false },
  ],
  [
    'confirmBoardPictureAction',
    confirmBoardPictureAction,
    { uploadKey: `uploads/${ID}/11111111-2222-3333` },
  ],
] as const)('%s, which the next read is soon enough for', (_name, action, input) => {
  it('succeeds', async () => {
    const result = await action(input);

    expect(result.success).toBe(true);
  });

  it('tells no board to read again', async () => {
    await action(input);

    expect(heard).not.toHaveBeenCalled();
  });
});

describe('a write that fails', () => {
  it('tells no board to read again', async () => {
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(new Error('database down'));

    await postBoardMessageAction(message);

    expect(heard).not.toHaveBeenCalled();
  });

  it('tells no board when its input is refused', async () => {
    await postBoardMessageAction({ ...message, bodyHtml: '' });

    expect(heard).not.toHaveBeenCalled();
  });
});
