import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import config from '../../config';
import AppError from '../../errors/appError';
import httpStatus from 'http-status';

export type GeoSuggestion = {
  label: string;
  coordinates: [number, number];
  kind: string;
};

export type AutocompleteFilters = {
  districtLng?: number;
  districtLat?: number;
  districtNameEn?: string;
  districtNameBn?: string;
  upazilaNameEn?: string;
  upazilaNameBn?: string;
  /** Search radius in km around district/upazila center */
  radiusKm?: number;
};

let db: DatabaseSync | null = null;

const resolveGeoDbPath = () => {
  if (config.geo_db_path) {
    return path.isAbsolute(config.geo_db_path)
      ? config.geo_db_path
      : path.resolve(process.cwd(), config.geo_db_path);
  }
  return path.resolve(process.cwd(), 'data', 'bd_places.sqlite');
};

export const getGeoDb = () => {
  if (db) return db;
  const dbPath = resolveGeoDbPath();
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
  } catch {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      'Geo database is unavailable',
      `Failed to open SQLite geo DB at ${dbPath}`,
    );
  }
  return db;
};

export const countMeaningfulChars = (input: string) => {
  const matches = input.match(/[A-Za-z0-9\u0980-\u09FF]/g);
  return matches ? matches.length : 0;
};

export const normalizeQueryText = (text: string) => {
  let t = text.toLocaleLowerCase('bn');
  t = t.replace(/[–—]/g, '-');
  t = t.replace(/r\/a/gi, 'residential area');
  t = t.replace(/[/\\|,;]+/g, ' ');
  t = t.replace(/[^\w\s\u0980-\u09FF-]+/gu, ' ');
  t = t.replace(/[-_]+/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/([^\d\s])(\d)/g, '$1 $2').replace(/(\d)([^\d\s])/g, '$1 $2');
  return t.trim();
};

const escapeFtsToken = (tok: string) => tok.replace(/"/g, ' ');

export const buildStrictFtsQuery = (q: string) => {
  const tokens = normalizeQueryText(q).split(' ').filter(Boolean);
  if (!tokens.length) return '';
  return tokens.map((tok) => `"${escapeFtsToken(tok)}"*`).join(' AND ');
};

export const buildLooseFtsQuery = (q: string) => {
  const tokens = normalizeQueryText(q).split(' ').filter(Boolean);
  if (!tokens.length) return '';
  return tokens.map((tok) => `"${escapeFtsToken(tok)}"*`).join(' OR ');
};

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Make labels readable: drop OSM admin junk, use clear Western digits. */
export const cleanLabel = (label: string) => {
  let t = String(label || '');
  t = t.replace(/,?\s*\((admin\d+|upazila|union_or_ward|ward_or_locality|district|road|place|suburb|town|city)\)/gi, '');
  t = t.replace(/,?\s*\(admin\d+\)/gi, '');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  // Normalize "Mirpur-10" / "মিরপুর-10" spacing
  t = t.replace(/(\S)-(\d)/g, '$1 $2');
  return t;
};

const isNoiseLabel = (label: string, subtype: string) => {
  const lower = label.toLocaleLowerCase('bn');
  if (subtype === 'admin5' || subtype === 'country') return true;
  if (lower.includes('সীমানা') || lower.includes('boundary')) return true;
  if (/\(admin\d+\)/i.test(label)) return true;
  return false;
};

const haversineKm = (
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
) => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

type RawRow = {
  label: string;
  lng: number;
  lat: number;
  kind: string;
  subtype: string;
  name_en: string | null;
  name_bn: string | null;
};

const SEARCH_SQL = `
  SELECT
    p.label,
    p.lng,
    p.lat,
    p.kind,
    p.subtype,
    p.name_en,
    p.name_bn,
    p.rank,
    bm25(places_fts) AS score
  FROM places_fts
  JOIN places p ON p.id = places_fts.rowid
  WHERE places_fts MATCH ?
    AND p.subtype NOT IN ('admin5', 'country')
  ORDER BY
    CASE p.kind
      WHEN 'place' THEN 0
      WHEN 'admin' THEN 1
      WHEN 'road' THEN 2
      WHEN 'address' THEN 3
      WHEN 'poi' THEN 4
      ELSE 5
    END,
    p.rank DESC,
    score
  LIMIT ?
`;

const resolveUpazilaCenter = (
  upazilaNameEn?: string,
  upazilaNameBn?: string,
): { lng: number; lat: number } | null => {
  if (!upazilaNameEn && !upazilaNameBn) return null;
  const database = getGeoDb();
  const stmt = database.prepare(`
    SELECT lng, lat FROM places
    WHERE kind IN ('place', 'admin')
      AND subtype IN ('upazila', 'town', 'suburb', 'city', 'district')
      AND (
        lower(COALESCE(name_en,'')) = lower(?)
        OR name_bn = ?
        OR lower(label) = lower(?)
        OR label = ?
      )
    ORDER BY
      CASE subtype WHEN 'upazila' THEN 0 WHEN 'town' THEN 1 ELSE 2 END,
      rank DESC
    LIMIT 1
  `);
  const en = upazilaNameEn || '';
  const bn = upazilaNameBn || '';
  const row = stmt.get(en, bn, en, bn) as
    | { lng: number; lat: number }
    | undefined;
  if (!row) return null;
  return { lng: Number(row.lng), lat: Number(row.lat) };
};

const runSearch = (ftsQuery: string, fetchLimit: number): RawRow[] => {
  const database = getGeoDb();
  const stmt = database.prepare(SEARCH_SQL);
  return stmt.all(ftsQuery, fetchLimit) as RawRow[];
};

const finalizeResults = (
  rows: RawRow[],
  limit: number,
  filters?: AutocompleteFilters,
): GeoSuggestion[] => {
  const center = (() => {
    const upa = resolveUpazilaCenter(
      filters?.upazilaNameEn,
      filters?.upazilaNameBn,
    );
    if (upa) return { ...upa, radiusKm: filters?.radiusKm ?? 14 };
    if (
      typeof filters?.districtLng === 'number' &&
      typeof filters?.districtLat === 'number'
    ) {
      return {
        lng: filters.districtLng,
        lat: filters.districtLat,
        radiusKm: filters?.radiusKm ?? 42,
      };
    }
    return null;
  })();

  const districtTokens = [
    filters?.districtNameEn,
    filters?.districtNameBn,
  ]
    .filter(Boolean)
    .map((s) => String(s).toLocaleLowerCase('bn'));

  const upazilaTokens = [filters?.upazilaNameEn, filters?.upazilaNameBn]
    .filter(Boolean)
    .map((s) => String(s).toLocaleLowerCase('bn'));

  const cleaned: GeoSuggestion[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (isNoiseLabel(row.label, row.subtype)) continue;

    const lng = Number(row.lng);
    const lat = Number(row.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    if (center) {
      const dist = haversineKm(center.lng, center.lat, lng, lat);
      if (dist > center.radiusKm) continue;
    }

    let label = cleanLabel(row.label);
    if (!label) continue;

    // Append district context when missing (helps duplicate place names)
    const labelLower = label.toLocaleLowerCase('bn');
    if (
      districtTokens.length &&
      !districtTokens.some((t) => labelLower.includes(t))
    ) {
      const distName = filters?.districtNameBn || filters?.districtNameEn;
      if (distName) label = `${label}, ${distName}`;
    }

    // If upazila selected, prefer rows that mention it; soft-filter when far naming mismatch
    if (upazilaTokens.length) {
      const mentionsUpa = upazilaTokens.some((t) => labelLower.includes(t));
      const mentionsInName =
        upazilaTokens.some(
          (t) =>
            String(row.name_en || '')
              .toLocaleLowerCase('bn')
              .includes(t) || String(row.name_bn || '').includes(t),
        ) || mentionsUpa;
      // Keep spatially filtered results even without name match (areas inside upazila)
      // but drop obvious other-district admin leftovers
      if (row.kind === 'admin' && !mentionsInName) continue;
    }

    const key = label.toLocaleLowerCase('bn');
    if (seen.has(key)) continue;
    seen.add(key);

    cleaned.push({
      label,
      coordinates: [lng, lat],
      kind: row.kind,
    });
    if (cleaned.length >= limit) break;
  }

  return cleaned;
};

const autocompleteFromDB = (
  rawQuery: string,
  rawLimit?: number,
  filters?: AutocompleteFilters,
) => {
  const q = (rawQuery || '').trim();
  if (!q) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Query is required', 'q is empty');
  }
  if (countMeaningfulChars(q) < 2) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      'Query too short',
      'Minimum 2 meaningful characters required',
    );
  }

  let limit = Number(rawLimit ?? 20);
  if (!Number.isFinite(limit) || limit < 1) limit = 20;
  limit = Math.min(Math.floor(limit), 25);

  const strict = buildStrictFtsQuery(q);
  if (!strict) return [] as GeoSuggestion[];

  // Over-fetch then filter/dedupe/clean — more candidates = richer related suggestions
  const fetchLimit = Math.min(120, Math.max(limit * 10, 60));
  let rows = runSearch(strict, fetchLimit);
  if (rows.length < limit) {
    const loose = buildLooseFtsQuery(q);
    if (loose) {
      const more = runSearch(loose, fetchLimit);
      const seenIds = new Set(
        rows.map((r) => `${r.label}|${r.lng}|${r.lat}`),
      );
      for (const row of more) {
        const k = `${row.label}|${row.lng}|${row.lat}`;
        if (!seenIds.has(k)) {
          rows.push(row);
          seenIds.add(k);
        }
      }
    }
  }

  return finalizeResults(rows, limit, filters);
};

export type UpazilaCandidate = {
  id: string;
  nameEn: string;
  nameBn: string;
};

export type ResolvedUpazila = {
  id: string;
  nameEn: string;
  nameBn: string;
  distanceKm: number;
};

const normalizeAdminName = (s: string) =>
  String(s || '')
    .toLocaleLowerCase('bn')
    .replace(/subdistrict|upazila|উপজেলা|জেলা|city|সিটি|metropolitan|মহানগর/gi, '')
    .replace(/[^a-z0-9\u0980-\u09FF]+/gu, '')
    .replace(/borhan/g, 'burhan')
    .replace(/charfasson|charfashion/g, 'charfasson')
    .replace(/চরফ্যাশন|চরফ্যাসন/g, 'চরফ্যাশন')
    .replace(/chittagong/g, 'chattogram')
    .trim();

/** Synthetic city upazilas (metro) — centers used when OSM has no matching upazila name */
const CITY_CANDIDATE_CENTERS: Record<
  string,
  { lng: number; lat: number }
> = {
  '9001': { lng: 90.3890144, lat: 23.7643863 }, // Dhaka City
  '9002': { lng: 91.8123326, lat: 22.356851 }, // Chattogram City
  '9003': { lng: 89.5645088, lat: 22.845641 }, // Khulna City
  '9004': { lng: 88.6041716, lat: 24.374514 }, // Rajshahi City
  '9005': { lng: 91.8687064, lat: 24.894928 }, // Sylhet City
};

/**
 * Pick nearest upazila among district candidates using OSM admin/town centers.
 * Used to restore missing upazilaId on legacy profiles that only have coords.
 */
const resolveNearestUpazila = (
  lng: number,
  lat: number,
  candidates: UpazilaCandidate[],
  maxKm = 55,
): ResolvedUpazila | null => {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (!candidates?.length) return null;

  const database = getGeoDb();
  const rows = database
    .prepare(
      `
    SELECT label, name_en, name_bn, subtype, lng, lat
    FROM places
    WHERE kind IN ('admin', 'place')
      AND subtype IN ('upazila', 'town', 'city', 'suburb')
  `,
    )
    .all() as Array<{
    label: string;
    name_en: string | null;
    name_bn: string | null;
    subtype: string;
    lng: number;
    lat: number;
  }>;

  type Scored = ResolvedUpazila & { rank: number };
  let best: Scored | null = null;

  for (const c of candidates) {
    const keys = [c.nameEn, c.nameBn]
      .filter(Boolean)
      .map((n) => normalizeAdminName(n));
    if (!keys.length) continue;

    const cityCenter = CITY_CANDIDATE_CENTERS[c.id];
    if (cityCenter) {
      const dist = haversineKm(lng, lat, cityCenter.lng, cityCenter.lat);
      if (Number.isFinite(dist) && dist <= maxKm) {
        // Mild metro preference so old-Dhaka areas map to City over Keraniganj town
        const rank = Math.max(0, dist - 1.5);
        if (!best || rank < best.rank) {
          best = {
            id: c.id,
            nameEn: c.nameEn,
            nameBn: c.nameBn,
            distanceKm: Math.round(dist * 100) / 100,
            rank,
          };
        }
      }
      // City synthetic: center distance is enough (avoid alias false-positives)
      continue;
    }

    for (const row of rows) {
      // Neighbourhoods often reuse upazila names (e.g. "Nawabganj" suburb in Dhaka city)
      if (row.subtype !== 'upazila' && row.subtype !== 'town') continue;

      const hay = normalizeAdminName(
        `${row.label || ''} ${row.name_en || ''} ${row.name_bn || ''}`,
      );
      if (!hay) continue;
      const matched = keys.some((k) => {
        if (k.length < 4) return false;
        return hay === k || hay.includes(k) || (k.includes(hay) && hay.length >= 4);
      });
      if (!matched) continue;

      const dist = haversineKm(lng, lat, Number(row.lng), Number(row.lat));
      if (!Number.isFinite(dist) || dist > maxKm) continue;

      // Distance-first; slight preference for official upazila nodes
      const rank = dist + (row.subtype === 'upazila' ? 0 : 0.2);

      if (!best || rank < best.rank) {
        best = {
          id: c.id,
          nameEn: c.nameEn,
          nameBn: c.nameBn,
          distanceKm: Math.round(dist * 100) / 100,
          rank,
        };
      }
    }
  }

  if (!best) return null;
  return {
    id: best.id,
    nameEn: best.nameEn,
    nameBn: best.nameBn,
    distanceKm: best.distanceKm,
  };
};

export const GeoService = {
  autocompleteFromDB,
  resolveGeoDbPath,
  cleanLabel,
  resolveNearestUpazila,
};
