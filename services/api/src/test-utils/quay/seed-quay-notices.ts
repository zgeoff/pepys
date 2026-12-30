import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { seedConsumerVersion, writeCurrentVersion } from '../seed-consumer-version.ts';
import { quayNoticeConsumer } from './quay-plugin.ts';

export interface SeededNotice {
  number: number;
  title: string;
  body?: string | null;
  code?: string | null;
  updatedAt?: string;
}

interface SeededVersion {
  storeDirectory: string;

  // 'v1' unless a test swaps to another
  version?: string;
  notices: readonly SeededNotice[];
}

// Writes the notices as the host would and points `current` at them. A second call for the same
// version replaces its file, as rows that change within a version do.
export async function seedQuayNotices(options: SeededVersion): Promise<void> {
  const storeDirectory = options.storeDirectory;
  const notices = options.notices;
  const version = options.version ?? 'v1';

  await rm(join(storeDirectory, quayNoticeConsumer.name, version), {
    recursive: true,
    force: true,
  });

  await seedConsumerVersion({
    storeDirectory,
    consumer: quayNoticeConsumer,
    version,
    rows: {
      quay_notice: notices.map((notice) => ({
        id: `quay:notice:${notice.number}`,
        number: notice.number,
        code: notice.code ?? null,
        title: notice.title,
        body: notice.body ?? null,
        updated_at: notice.updatedAt ?? '2026-11-01T08:00:00Z',
      })),
      quay_notice_alias: notices.map((notice) => ({
        alias: `acme/quay#${notice.number}`,
        entity_id: `quay:notice:${notice.number}`,
        updated_at: notice.updatedAt ?? '2026-11-01T08:00:00Z',
      })),
    },
  });

  await writeCurrentVersion(storeDirectory, quayNoticeConsumer, version);
}
