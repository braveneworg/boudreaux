/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { S3Client } from '@aws-sdk/client-s3';

import type { Storage } from './place';

/** S3, as the site reaches it: with the key in the env file. */
export const s3Of = ({ region, accessKeyId, secretAccessKey }: Storage): S3Client =>
  new S3Client({ region, credentials: { accessKeyId, secretAccessKey } });
