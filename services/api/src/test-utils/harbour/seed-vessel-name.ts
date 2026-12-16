import type { LiveWriter } from '../start-live-writer.ts';

// Renames every vessel through a live writer, as the host's own write to the vessel file.
export function seedVesselName(writer: Pick<LiveWriter, 'run'>, name: string): Promise<void> {
  return writer.run(`update harbour_vessel set name = '${name.replaceAll("'", "''")}'`);
}
