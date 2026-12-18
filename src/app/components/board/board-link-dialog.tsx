/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isHttpsUrl } from '@/lib/utils/is-https-url';

interface BoardLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the address once it is a full https one. */
  onApply: (url: string) => void;
}

const LINK_ERROR = 'Enter a full address that starts with https://';

/**
 * Asks for one address and hands it back only when it is an https URL: the
 * only kind a message keeps. It says up front that a message with a link is
 * held for a moderator, so the wait is no surprise after sending.
 */
export const BoardLinkDialog = ({ open, onOpenChange, onApply }: BoardLinkDialogProps) => {
  const inputId = useId();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  const handleOpenChange = (next: boolean): void => {
    if (!next) {
      setUrl('');
      setError('');
    }
    onOpenChange(next);
  };

  const handleApply = (): void => {
    const trimmed = url.trim();
    if (!isHttpsUrl(trimmed)) {
      setError(LINK_ERROR);
      return;
    }

    onApply(trimmed);
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription>
            A message with a link waits for a moderator before anyone else can see it.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-2">
          <Label htmlFor={inputId}>Link address</Label>
          <Input
            id={inputId}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            aria-invalid={error !== ''}
            onChange={(event) => {
              setUrl(event.target.value);
              setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleApply();
              }
            }}
          />
          {error !== '' && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleApply}>
            Add link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
