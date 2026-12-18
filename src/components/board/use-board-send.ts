/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import type { Editor } from '@tiptap/react';

/** The state of sending what an editor holds, and the way to send it. */
export interface BoardSend {
  /** While the body is on its way. */
  sending: boolean;
  /** Why the last body was refused; `null` when it was not, or none was sent. */
  refusal: string | null;
  /** Send what is written. Does nothing while the editor is empty or a send is on its way. */
  send: () => Promise<void>;
}

/**
 * Sends what an editor holds through `onSend`. The editor is read-only
 * while the body is on its way, so nothing typed meanwhile is lost with it;
 * it is emptied once the body is posted and left as written when refused.
 * The caret goes back into it either way, for the next message or the fix.
 *
 * @param editor - The editor; `null` until it is ready.
 * @param onSend - Posts a body: resolves to `null` once posted, or to the
 *   reason it was refused.
 */
export const useBoardSend = (
  editor: Editor | null,
  onSend: (bodyHtml: string) => Promise<string | null>
): BoardSend => {
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const send = async (): Promise<void> => {
    if (editor === null || editor.isEmpty || sending) return;

    setSending(true);
    setRefusal(null);
    editor.setEditable(false);
    const refused = await onSend(editor.getHTML());
    setSending(false);
    setRefusal(refused);
    if (editor.isDestroyed) return;

    editor.setEditable(true);
    if (refused === null) {
      editor.commands.clearContent(true);
    }
    editor.commands.focus();
  };

  return { sending, refusal, send };
};
