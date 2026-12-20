/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import { deleteVideoCascade } from '../helpers/e2e-db';

const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0';

// A save's enrichment writes its suggestions seconds after the response, so a
// spec's cleanup can run while they land. One that failed there left its
// videos behind, and they pushed a seeded row off another spec's page.
test('a video is deleted while suggestions are still being written to it', async () => {
  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  const stamp = randomUUID().slice(0, 8);
  const { id: videoId } = await prisma.video.create({
    data: {
      title: `E2E Cleanup ${stamp}`,
      artist: `ZZ E2E Cleanup Artist ${stamp}`,
      category: 'INFORMATIONAL',
      s3Key: `media/videos/e2e/e2e-cleanup-${stamp}.mp4`,
      fileName: 'e2e-cleanup.mp4',
      mimeType: 'video/mp4',
      fileSize: BigInt(1048576),
      archivedAt: new Date('2000-01-01T00:00:00.000Z'),
    },
    select: { id: true },
  });

  let writing = true;
  const keepWriting = async (): Promise<void> => {
    while (writing) {
      await prisma.videoEnrichmentSuggestion.create({
        data: { videoId, field: 'description', value: stamp, confidence: 'high', sources: [] },
      });
    }
  };
  const writers = Promise.allSettled(Array.from({ length: 4 }, keepWriting));

  try {
    await expect
      .poll(() => prisma.videoEnrichmentSuggestion.count({ where: { videoId } }))
      .toBeGreaterThan(0);

    await deleteVideoCascade(videoId);

    expect(await prisma.video.count({ where: { id: videoId } })).toBe(0);
  } finally {
    writing = false;
    await writers;
    await deleteVideoCascade(videoId);
    await prisma.$disconnect();
  }
});
