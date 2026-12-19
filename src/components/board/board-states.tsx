/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface BoardLoadingRowsProps {
  /** What is loading, for a screen reader: "Loading topics". */
  label: string;
  /** How many placeholder rows to draw. */
  rows: number;
  className?: string;
}

/** Placeholder rows for a list that is loading. Announced once, by its label. */
export const BoardLoadingRows = ({ label, rows, className }: BoardLoadingRowsProps) => (
  <div role="status" aria-label={label} className={cn('space-y-3 p-4', className)}>
    {Array.from({ length: rows }, (_, row) => (
      <div key={row} aria-hidden="true" className="space-y-2">
        <Skeleton className="h-4 w-3/4 rounded-none bg-black/15" />
        <Skeleton className="h-3 w-1/2 rounded-none bg-black/10" />
      </div>
    ))}
  </div>
);

interface BoardEmptyStateProps {
  /** What is missing: "No topics yet". */
  title: string;
  /** What to do about it. */
  children: ReactNode;
  className?: string;
}

/** A list with nothing in it: what is missing, and the way to change that. */
export const BoardEmptyState = ({ title, children, className }: BoardEmptyStateProps) => (
  <div className={cn('px-5 py-8 text-zinc-950', className)}>
    <p className="text-lg font-semibold">{title}</p>
    <p className="mt-1 max-w-[52ch] text-base text-zinc-800">{children}</p>
  </div>
);

interface BoardErrorStateProps {
  /** What failed: "Topics did not load." */
  message: string;
  onRetry: () => void;
  className?: string;
}

/** A read that failed: what did not load, and a button that asks again. */
export const BoardErrorState = ({ message, onRetry, className }: BoardErrorStateProps) => (
  <div className={cn('flex flex-wrap items-center gap-3 px-5 py-6', className)}>
    <p role="alert" className="text-base font-semibold text-zinc-950">
      {message}
    </p>
    <Button type="button" variant="outline" size="sm" onClick={onRetry}>
      Try again
    </Button>
  </div>
);
