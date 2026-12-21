/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { redirect } from 'next/navigation';

import { auth } from '@/auth';
import { ProfileForm } from '@/components/forms/profile-form';
import { profileFormDefaults } from '@/components/forms/profile-form-defaults';
import { ContentContainer } from '@/components/ui/content-container';
import { PageContainer } from '@/components/ui/page-container';
import { enabledSocialProviders } from '@/lib/config/runtime-config';

export default async function ProfilePage() {
  const session = await auth();

  // Never an empty form: it saves every field back, and would erase the profile.
  if (!session) {
    redirect('/signin');
  }

  return (
    <PageContainer>
      <ContentContainer>
        {/* The breadcrumb docks inside the first profile section's panel. */}
        <ProfileForm
          socialProviders={enabledSocialProviders()}
          savedProfile={profileFormDefaults(session.user)}
        />
      </ContentContainer>
    </PageContainer>
  );
}
