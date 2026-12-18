/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';
import { Fragment } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from '@/components/ui/navigation-menu';
import { useNavMenuGroups } from '@/hooks/use-nav-menu-groups';
import { cn } from '@/lib/utils';
import { getNavLinkProps } from '@/lib/utils/nav-link-props';

import { DesktopMenuDrawer } from './desktop-menu-drawer';

/** Diamond separator between top-level entries (decorative, as before). */
const Bullet = () => (
  <li className="flex self-center" role="presentation" aria-hidden="true">
    <span className="block size-2 rotate-45 bg-zinc-50" />
  </li>
);

/**
 * Desktop primary nav (deck two of the masthead): Home · Music ▾ · Label ▾ ·
 * Community · [My Collection] · Contact Us at full cutout scale. Symmetric `px-38` (152px)
 * insets keep true centering while making logo/"Home" overlap geometrically
 * impossible at every xl viewport — the row wraps instead of colliding.
 *
 * A wrapped row hangs below the header, over the page, and takes the clicks
 * meant for what it covers. The insets leave 976px, and the six entries a
 * signed-in visitor has need 950px at this gap (`gap-x-4`); at `gap-x-5`
 * they needed 990px and wrapped. `desktop-header.spec.ts` keeps them on one
 * row. A seventh entry, or a longer name, has to earn that room first.
 */
export const DesktopMenu = () => {
  const pathname = usePathname();
  const entries = useNavMenuGroups();

  return (
    <NavigationMenu
      viewport={false}
      delayDuration={150}
      className="font-fake-four-cutout absolute inset-x-0 top-21 z-50 max-w-none justify-center px-38 text-2xl"
    >
      <NavigationMenuList className="flex-wrap justify-center gap-x-4 gap-y-4">
        {entries.map((entry, index) => (
          <Fragment key={entry.kind === 'link' ? entry.item.name : entry.group.label}>
            {entry.kind === 'link' ? (
              <NavigationMenuItem>
                <NavigationMenuLink
                  asChild
                  className={cn(
                    'bg-transparent p-0 text-2xl text-zinc-50 no-underline underline-offset-8 transition-colors duration-200',
                    'hover:bg-transparent hover:underline focus:bg-transparent focus:text-zinc-50',
                    'aria-[current=page]:underline',
                    entry.item.color
                  )}
                >
                  {/* Classes live on NavigationMenuLink so its cn() tailwind-merges
                      them over the shadcn defaults (Slot would only concatenate). */}
                  <Link
                    href={entry.item.href}
                    // Static nav targets fully prefetch on viewport by default;
                    // internal links get the hover boost, which upgrades
                    // force-dynamic ones (home) to a full data prefetch the
                    // moment pointer intent shows.
                    {...getNavLinkProps(entry.item, pathname)}
                  >
                    {entry.item.name}
                  </Link>
                </NavigationMenuLink>
              </NavigationMenuItem>
            ) : (
              <DesktopMenuDrawer group={entry.group} pathname={pathname} />
            )}
            {index < entries.length - 1 && <Bullet />}
          </Fragment>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
};
