/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { toast } from 'sonner';

import { type SocialProvider } from '@/components/auth/social-provider-buttons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import {
  AppleIcon,
  FacebookIcon,
  GoogleIcon,
  XIcon,
  type BrandIconProps,
} from '@/components/ui/brand-icons';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ZinePanel } from '@/components/ui/zine-panel';
import { authClient } from '@/lib/auth-client';
import { log } from '@/lib/utils/console-logger';
import { reportClientError } from '@/lib/utils/report-client-error';

import { useConnectedAccounts, type ConnectedAccount } from './_hooks/use-connected-accounts';

interface ProviderConfig {
  provider: SocialProvider;
  providerId: string;
  label: string;
  Icon: (props: BrandIconProps) => React.ReactElement;
}

const PROVIDERS: ProviderConfig[] = [
  { provider: 'apple', providerId: 'apple', label: 'Apple', Icon: AppleIcon },
  { provider: 'google', providerId: 'google', label: 'Google', Icon: GoogleIcon },
  { provider: 'facebook', providerId: 'facebook', label: 'Facebook', Icon: FacebookIcon },
  { provider: 'twitter', providerId: 'twitter', label: 'X (Twitter)', Icon: XIcon },
];

/**
 * The linked account row for a provider, if any. Taking the first match keeps
 * better-auth 1.6's `providerId`-only unlink behavior when a provider is
 * linked more than once.
 */
const findLinkedAccount = (
  accounts: ConnectedAccount[] | null,
  providerId: string
): ConnectedAccount | undefined => accounts?.find((account) => account.providerId === providerId);

interface ConnectedAccountsSectionProps {
  /** The social providers the server registered (`enabledSocialProviders()`). */
  enabledProviders: readonly SocialProvider[];
}

/**
 * Profile panel listing the enabled social providers with their link/unlink
 * status. A provider the server no longer registers still shows when this
 * user has an account linked to it, with Unlink but no Link, so the account
 * can be disconnected. Calls `authClient.linkSocial` to initiate the OAuth
 * redirect, and `authClient.unlinkAccount` (behind an AlertDialog confirm) to
 * disconnect.
 */
export const ConnectedAccountsSection = ({ enabledProviders }: ConnectedAccountsSectionProps) => {
  const { accounts, isLoading, error, refetch } = useConnectedAccounts();
  const rows = PROVIDERS.filter(
    ({ provider, providerId }) =>
      enabledProviders.includes(provider) || findLinkedAccount(accounts, providerId) !== undefined
  );

  const handleLink = (provider: SocialProvider): void => {
    void authClient.linkSocial({ provider, callbackURL: '/profile' });
  };

  const handleUnlink = async (accountId: string, label: string): Promise<void> => {
    try {
      // better-auth ≥1.7 selects the account by its own row `id` — passing the
      // provider-side `accountId` would 400 ACCOUNT_NOT_FOUND.
      const { error: unlinkError } = await authClient.unlinkAccount({ accountId });
      if (unlinkError !== null && unlinkError !== undefined) {
        const err = unlinkError instanceof Error ? unlinkError : new Error(String(unlinkError));
        toast.error(`Failed to disconnect from ${label}`);
        reportClientError(err, 'route');
        return;
      }
      toast.success(`Disconnected from ${label}`);
      log('info', `Disconnected from ${label}`);
      await refetch();
    } catch (thrown: unknown) {
      const err = thrown instanceof Error ? thrown : new Error(String(thrown));
      toast.error(`Failed to disconnect from ${label}`);
      reportClientError(err, 'route');
    }
  };

  return (
    <ZinePanel accent="kraft">
      <h2 className="font-fake-four-cutout mb-4 text-2xl tracking-wide text-black uppercase">
        Social accounts
      </h2>

      <Separator className="mb-4" />

      {isLoading && (
        <div className="space-y-4">
          {enabledProviders.map((provider) => (
            <Skeleton key={provider} className="h-10 w-full" />
          ))}
        </div>
      )}

      {!isLoading && error !== null && (
        <Alert variant="destructive">
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      )}

      {!isLoading && error === null && (
        <div>
          {rows.map(({ provider, providerId, label, Icon }) => {
            const linkedAccount = findLinkedAccount(accounts, providerId);

            return (
              <div key={provider} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <span className="font-medium">{label}</span>
                  {linkedAccount ? (
                    <Badge variant="secondary">Connected</Badge>
                  ) : (
                    <span className="text-muted-foreground text-sm">Not connected</span>
                  )}
                </div>

                {linkedAccount ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        Unlink
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Disconnect {label}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          You can reconnect it at any time.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => void handleUnlink(linkedAccount.id, label)}
                        >
                          Disconnect
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : (
                  // Unlinked rows are always enabled providers (see `rows`).
                  <Button variant="outline" size="sm" onClick={() => handleLink(provider)}>
                    Link
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ZinePanel>
  );
};
