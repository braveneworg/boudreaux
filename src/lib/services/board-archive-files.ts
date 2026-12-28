/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardMessagePublic } from '@/lib/board/board-see-message';
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  ArchivableMessage,
  BoardArchiveTarget,
  DeletedBoardMedia,
} from '@/lib/types/domain/board-archive';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { fileKeysOf, keysOfMessages } from './board-message-media';

const idsOf = (messages: ArchivableMessage[]): string[] => messages.map(({ id }) => id);

/** Whether anyone will see a message of a target once that target is restored. */
const isPublicOnceRestored =
  ({ kind, id }: BoardArchiveTarget) =>
  (message: ArchivableMessage): boolean => {
    if (kind === 'topic') {
      return isBoardMessagePublic({ ...message, topicArchivedAt: null });
    }

    return isBoardMessagePublic({
      ...message,
      ...(message.id === id ? { archivedAt: null } : { threadArchivedAt: null }),
    });
  };

/** Take the files of a target's messages that nobody but their author may see off the CDN. */
const takeOffHidden = async (target: BoardArchiveTarget): Promise<void> => {
  const messages = await BoardArchiveRepository.findApprovedIn(target);
  const hidden = messages.filter((message) => !isBoardMessagePublic(message));

  await attachmentStore.unpublish(await keysOfMessages(idsOf(hidden)));
};

/**
 * The attachment files module's interface for what a moderator archives
 * (`BoardAttachmentFiles` is the one for every other write; ADR-0034 and
 * ADR-0039 say where files are). A caller hands over the write that archives
 * or restores a topic or a message, which answers whether it changed
 * anything, and this decides where the files of every message in it sit.
 *
 * Which messages those are, and who may see each, is read afresh after the
 * write: a reply may be archived by itself too, its author removed, or
 * another moderator may have done the opposite meanwhile.
 */
export class BoardArchiveFiles {
  /**
   * A moderator archives a topic, or a message with its replies: the files
   * come off the CDN once it is written, and stay in the private bucket, so
   * that restoring can put them back. Taking them off is best effort: a
   * storage failure is logged and the archiving stands.
   *
   * @throws What the write failed with; no file is touched then.
   */
  static async archived(
    target: BoardArchiveTarget,
    archive: () => Promise<boolean>
  ): Promise<boolean> {
    const changed = await archive();
    await boardAttachmentCleanup(() => takeOffHidden(target), 'taking archived files off the CDN');

    return changed;
  }

  /**
   * A moderator restores a topic or a message: the files of what will show
   * again are on the CDN first, so no reader is sent one that is not there
   * yet. Afterwards those of any message that is not public after all come
   * off again. When that cannot be read, they come off only if the restoring
   * failed.
   *
   * @throws What the store or the write failed with; nothing is restored
   *   when the files could not be published.
   */
  static async restored(
    target: BoardArchiveTarget,
    restore: () => Promise<boolean>
  ): Promise<boolean> {
    const messages = await BoardArchiveRepository.findApprovedIn(target);
    const published = await keysOfMessages(idsOf(messages.filter(isPublicOnceRestored(target))));
    await attachmentStore.publish(published);

    let changed = false;
    try {
      changed = await restore();
      return changed;
    } finally {
      await boardAttachmentCleanup(async () => {
        try {
          await takeOffHidden(target);
        } catch (error) {
          if (!changed) {
            await attachmentStore.unpublish(published);
          }
          throw error;
        }
      }, 'taking off files that were not restored');
    }
  }

  /**
   * A moderator deletes a topic or a message for good: every file its media
   * have, and the uploads they were made from, are deleted once it is
   * written. Each is best effort: a storage failure is logged and the
   * deletion stands.
   *
   * @param remove - The write; it answers the media of what it deleted, or
   *   `null` when there was nothing to delete.
   * @returns Whether there was anything to delete.
   * @throws What the write failed with; no file is deleted then.
   */
  static async deleted(remove: () => Promise<DeletedBoardMedia | null>): Promise<boolean> {
    const media = await remove();
    if (media === null) {
      return false;
    }

    const { attachments, pictures } = media;
    const files = fileKeysOf([attachments, pictures]);
    const uploads = [...attachments, ...pictures].map(({ uploadKey }) => uploadKey);
    await boardAttachmentCleanup(
      () => attachmentStore.unpublish(files),
      'taking deleted files off the CDN'
    );
    await boardAttachmentCleanup(
      () => attachmentStore.deletePrivate([...files, ...uploads]),
      'deleting the files of what was deleted'
    );

    return true;
  }
}
