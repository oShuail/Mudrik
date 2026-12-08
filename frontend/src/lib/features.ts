// How a feature is named and ordered wherever a spec is listed (proposal, studio review): the studio's
// catalog name (older specs only have the id, so it is made readable), most important first.
import type {AppSpec} from './contracts';

type Feature = AppSpec['features'][number];
const RANK: Record<string, number> = {must: 0, should: 1, could: 2};

export const featureName = (f: Pick<Feature, 'title' | 'catalog_id' | 'id'>) =>
  f.title || (f.catalog_id ?? f.id).replace(/^f_/, '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

/** Client requests before what they need, then must, should, could; the spec's order breaks ties. */
export const byImportance = <T extends Pick<Feature, 'priority' | 'source'>>(list: T[]) =>
  list.map((f, i) => [f, i] as const)
    .sort(([a, i], [b, j]) => (RANK[a.priority ?? 'should'] - RANK[b.priority ?? 'should'])
      || ((a.source === 'dependency' ? 1 : 0) - (b.source === 'dependency' ? 1 : 0)) || i - j)
    .map(([f]) => f);
