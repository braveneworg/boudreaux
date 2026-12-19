/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { join } from 'path';

import { checkServerActionGates } from './check-server-action-gates';

// The checker's own rules, on throwaway trees, are in
// check-server-action-gates-rules.spec.ts. This file pins this repository.
const REPO_ROOT = join(__dirname, '..');

describe('this repository', () => {
  const report = checkServerActionGates(REPO_ROOT);

  it('gates every Server Action or declares its module public', () => {
    expect(report.violations).toEqual([]);
  });

  it('declares exactly these modules public', () => {
    const publicModules = [
      ...new Set(
        report.exports.filter(({ access }) => access === 'public').map(({ file }) => file)
      ),
    ].sort();

    expect(publicModules).toEqual([
      'src/lib/actions/check-guest-purchase-action.ts',
      'src/lib/actions/confirm-turnstile-action.ts',
      'src/lib/actions/contact-action.ts',
      'src/lib/actions/create-purchase-checkout-session-action.ts',
      'src/lib/actions/create-purchase-session-action.ts',
      'src/lib/actions/file-submission-report-action.ts',
      'src/lib/actions/get-featured-artists.ts',
      'src/lib/actions/signin-action.ts',
      'src/lib/actions/signup-action.ts',
      'src/lib/actions/stash-signup-consent-action.ts',
      'src/lib/utils/verify-turnstile.ts',
    ]);
  });

  it('gates exactly these exports as signed-in', () => {
    const signedIn = report.exports
      .filter(({ access }) => access === 'signed-in')
      .map(({ name }) => name)
      .sort();

    expect(signedIn).toEqual(
      [
        'addPlaylistItemAction',
        // Who may attach is the moderators' to say, and the exemption an
        // admin's: the attaching service refuses everyone else.
        'allowBoardAttachingAction',
        'disallowBoardAttachingAction',
        'exemptBoardAttachingAction',
        'changeEmailAction',
        'changeUsernameAction',
        'confirmAttachmentUploadAction',
        // Who may attach to a message is a board rule, which the attachment
        // service applies to these three.
        'confirmBoardUploadAction',
        'removeBoardDraftAction',
        'requestBoardUploadAction',
        'createBoardTopicAction',
        'createPlaylistAction',
        // A moderator is a board role the site's gate does not know: these two
        // cross as signed-in and the moderation service refuses everyone else.
        'decideBoardMessageAction',
        'kickBoardMemberAction',
        'deletePlaylistAction',
        'deleteSubmissionAction',
        'generatePlaylistCoverUploadUrlsAction',
        'getCollectionAction',
        'markBoardAnnouncementsReadAction',
        'postBoardMessageAction',
        'publishSubmissionAction',
        'removeAttachmentAction',
        'removePlaylistItemAction',
        'reorderPlaylistItemsAction',
        'requestAttachmentUploadAction',
        'saveSubmissionDraftAction',
        'setSubmissionListedAction',
        'submitAbuseReportAction',
        'updatePlaylistAction',
        'updateProfileAction',
        'voteBoardMessageAction',
      ].sort()
    );
  });

  it('gates exactly these exports as approver', () => {
    const approver = report.exports
      .filter(({ access }) => access === 'approver')
      .map(({ name }) => name)
      .sort();

    expect(approver).toEqual([
      'approveSubmissionAction',
      'markSubmissionReportHandledAction',
      'rejectSubmissionAction',
    ]);
  });
});
