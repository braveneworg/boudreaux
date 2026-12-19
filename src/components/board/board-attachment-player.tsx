/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { VideoPlayer } from '@/components/ui/video/video-player';
import type { BoardAttachmentView } from '@/lib/types/domain/board-attachment';
import { cn } from '@/lib/utils';

interface BoardAttachmentPlayerProps {
  attachment: BoardAttachmentView;
  /** Who posted it, for its accessible name; `null` when their account has no username. */
  author: string | null;
  className?: string;
}

/**
 * The video or audio a message was posted with (ADR-0034). A video is the
 * site's own player behind its poster, and audio the browser's; neither
 * loads anything until asked, since a topic may hold many.
 */
export const BoardAttachmentPlayer = ({
  attachment: { kind, url, posterUrl },
  author,
  className,
}: BoardAttachmentPlayerProps) => {
  const label = `${kind === 'VIDEO' ? 'Video' : 'Audio'} from ${author ?? 'a member'}`;

  return kind === 'AUDIO' ? (
    <audio
      controls
      preload="none"
      src={url}
      aria-label={label}
      className={cn('w-full max-w-xl', className)}
    />
  ) : (
    <div className={cn('max-w-xl', className)}>
      <VideoPlayer title={label} src={url} posterUrl={posterUrl} />
    </div>
  );
};
