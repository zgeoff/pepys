import { expectTypeOf } from 'bun:test';
import type { LinkTypeDeclaration } from '@pepys/kit';
import type { KindedID, LinkEnds, LinkRegistryOf } from './link-registry.ts';

// Two link types, so a kind that one type allows and the other refuses tells a check of the pairing
// from a check of the kinds the registry knows at all. Each refused link differs from the valid one
// in one property.
type Registry = LinkRegistryOf<
  | LinkTypeDeclaration<'buoy_moored_at', 'tide:buoy', 'tide:station'>
  | LinkTypeDeclaration<'station_reports_to', 'tide:station', 'tide:office'>
>;

declare const buoy: KindedID<'tide:buoy'>;
declare const station: KindedID<'tide:station'>;
declare const office: KindedID<'tide:office'>;

export const validLink: LinkEnds<Registry> = {
  type: 'buoy_moored_at',
  from: buoy,
  to: { kind: 'entity', id: station },
};

// A link that matches the valid one except in one property.
export function checkRefusedLinks(): void {
  expectTypeOf<{
    type: 'buoy_moored_at';
    from: typeof station;
    to: { kind: 'entity'; id: typeof station };
  }>().not.toExtend<LinkEnds<Registry>>();

  expectTypeOf<{
    type: 'buoy_moored_at';
    from: typeof buoy;
    to: { kind: 'entity'; id: typeof office };
  }>().not.toExtend<LinkEnds<Registry>>();

  expectTypeOf<{
    type: 'buoy_sank';
    from: typeof buoy;
    to: { kind: 'entity'; id: typeof station };
  }>().not.toExtend<LinkEnds<Registry>>();
}
