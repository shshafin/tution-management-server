/**
 * Backfill location.districtId / upazilaId for legacy Google-map profiles.
 *
 * Usage (from server root):
 *   node scripts/backfill-location-hierarchy.js            # dry-run
 *   node scripts/backfill-location-hierarchy.js --apply    # write updates
 *   node scripts/backfill-location-hierarchy.js --apply --collection=users
 *   node scripts/backfill-location-hierarchy.js --apply --collection=jobposts
 *   node scripts/backfill-location-hierarchy.js --limit=50  # sample dry-run
 *
 * Safety:
 * - Never changes coordinates / shortArea / mapAddress
 * - Only fills missing/empty districtId or upazilaId
 * - Does not overwrite existing non-empty hierarchy fields
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const { GeoService } = require('../dist/app/modules/Geo/geo.service');

const APPLY = process.argv.includes('--apply');
const LIMIT_ARG = process.argv.find((a) => a.startsWith('--limit='));
const LIMIT = LIMIT_ARG ? Number(LIMIT_ARG.split('=')[1]) : 0;
const COLL_ARG = process.argv.find((a) => a.startsWith('--collection='));
const ONLY_COLL = COLL_ARG ? COLL_ARG.split('=')[1] : '';

const haversineKm = (lng1, lat1, lng2, lat2) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

const DISTRICT_ALIASES = {
  dhaka: 'Dhaka',
  gazipur: 'Gazipur',
  narayanganj: 'Narayanganj',
  narsingdi: 'Narsingdi',
  tangail: 'Tangail',
  manikganj: 'Manikganj',
  munshiganj: 'Munshiganj',
  chittagong: 'Chattogram',
  chattogram: 'Chattogram',
  comilla: 'Cumilla',
  cumilla: 'Cumilla',
  barisal: 'Barishal',
  barishal: 'Barishal',
  jessore: 'Jashore',
  jashore: 'Jashore',
  bogra: 'Bogura',
  bogura: 'Bogura',
  moulvibazar: 'Maulvibazar',
  maulvibazar: 'Maulvibazar',
  "cox's bazar": "Cox's Bazar",
  coxsbazar: "Cox's Bazar",
  chapainawabganj: 'Nawabganj',
  'chapai nawabganj': 'Nawabganj',
  nawabganj: 'Nawabganj',
  sirajganj: 'Sirajgonj',
  sirajgonj: 'Sirajgonj',
  netrokona: 'Netrokona',
  netrakona: 'Netrokona',
  brahmanbaria: 'Brahmanbaria',
  'brahman baria': 'Brahmanbaria',
  jhalokathi: 'Jhalokati',
  jhalokati: 'Jhalokati',
};

const CITY_UPAZILA_CENTERS = {
  '9001': { lng: 90.3890144, lat: 23.7643863 }, // Dhaka City
  '9002': { lng: 91.8123326, lat: 22.356851 }, // Chattogram City
  '9003': { lng: 89.5645088, lat: 22.845641 }, // Khulna City
  '9004': { lng: 88.6041716, lat: 24.374514 }, // Rajshahi City
  '9005': { lng: 91.8687064, lat: 24.894928 }, // Sylhet City
};

const loadJson = (rel) => {
  const p = path.resolve(process.cwd(), rel);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
};

const buildIndex = () => {
  const districts = loadJson('data/bd-districts.json').districts;
  const upazilas = loadJson('data/bd-upazilas.json').upazilas;

  const byName = new Map();
  for (const d of districts) {
    byName.set(d.name.toLowerCase(), d);
    byName.set(d.bn_name.toLocaleLowerCase('bn'), d);
  }
  for (const [alias, canon] of Object.entries(DISTRICT_ALIASES)) {
    const d = byName.get(canon.toLowerCase());
    if (d) byName.set(alias, d);
  }

  return { districts, upazilas, byName };
};

const inferDistrictFromAddress = (address, byName, districts) => {
  const text = String(address || '').toLocaleLowerCase('bn').trim();
  if (!text) return null;

  // Prefer longer names to avoid partial collisions
  const sorted = [...districts].sort(
    (a, b) =>
      Math.max(b.name.length, b.bn_name.length) -
      Math.max(a.name.length, a.bn_name.length),
  );

  for (const d of sorted) {
    if (
      text.includes(d.name.toLowerCase()) ||
      text.includes(d.bn_name.toLocaleLowerCase('bn'))
    ) {
      return d;
    }
  }

  // Alias scan (e.g. Chittagong, Comilla)
  const aliasKeys = Object.keys(DISTRICT_ALIASES).sort(
    (a, b) => b.length - a.length,
  );
  for (const key of aliasKeys) {
    if (text.includes(key)) {
      const d = byName.get(DISTRICT_ALIASES[key].toLowerCase());
      if (d) return d;
    }
  }

  return null;
};

const nearestDistrictByCoords = (lng, lat, districts, maxKm = 90) => {
  let best = null;
  let bestKm = Infinity;
  for (const d of districts) {
    const dLng = Number(d.long);
    const dLat = Number(d.lat);
    if (!Number.isFinite(dLng) || !Number.isFinite(dLat)) continue;
    const km = haversineKm(lng, lat, dLng, dLat);
    if (km < bestKm) {
      bestKm = km;
      best = d;
    }
  }
  if (!best || bestKm > maxKm) return null;
  return { district: best, distanceKm: Math.round(bestKm * 100) / 100 };
};

const resolveHierarchy = (loc, index) => {
  const coords = loc?.coordinates;
  if (
    !Array.isArray(coords) ||
    coords.length < 2 ||
    !Number.isFinite(Number(coords[0])) ||
    !Number.isFinite(Number(coords[1]))
  ) {
    return { ok: false, reason: 'no_coords' };
  }
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  const address = loc.mapAddress || loc.shortArea || '';

  let district = null;
  let districtSource = '';

  if (loc.districtId) {
    district = index.districts.find((d) => d.id === String(loc.districtId));
    districtSource = 'existing';
  }

  if (!district) {
    district = inferDistrictFromAddress(address, index.byName, index.districts);
    if (district) districtSource = 'address';
  }

  if (!district) {
    const near = nearestDistrictByCoords(lng, lat, index.districts);
    if (near) {
      district = near.district;
      districtSource = `coords:${near.distanceKm}km`;
    }
  }

  if (!district) {
    return { ok: false, reason: 'no_district', lng, lat, address };
  }

  const upas = index.upazilas.filter((u) => u.district_id === district.id);
  let upazila = null;
  let upazilaSource = '';

  if (loc.upazilaId) {
    upazila = upas.find((u) => u.id === String(loc.upazilaId));
    if (upazila) upazilaSource = 'existing';
  }

  if (!upazila) {
    // Address substring match first
    const text = String(address).toLocaleLowerCase('bn');
    const hit = [...upas]
      .sort(
        (a, b) =>
          Math.max(b.name.length, b.bn_name.length) -
          Math.max(a.name.length, a.bn_name.length),
      )
      .find(
        (u) =>
          text.includes(u.name.toLowerCase()) ||
          text.includes(u.bn_name.toLocaleLowerCase('bn')),
      );
    if (hit) {
      upazila = hit;
      upazilaSource = 'address';
    }
  }

  if (!upazila && upas.length) {
    const realUpas = upas.filter((u) => !CITY_UPAZILA_CENTERS[u.id]);
    const cityUpa = upas.find((u) => CITY_UPAZILA_CENTERS[u.id]);

    let best = null;

    if (realUpas.length) {
      const resolved = GeoService.resolveNearestUpazila(
        lng,
        lat,
        realUpas.map((u) => ({ id: u.id, nameEn: u.name, nameBn: u.bn_name })),
        55,
      );
      if (resolved) {
        best = {
          upazila: realUpas.find((u) => u.id === resolved.id),
          km: resolved.distanceKm,
          source: `coords:${resolved.distanceKm}km`,
        };
      }
    }

    if (cityUpa) {
      const c = CITY_UPAZILA_CENTERS[cityUpa.id];
      const cityKm = haversineKm(lng, lat, c.lng, c.lat);
      const cityRank = Math.max(0, cityKm - 1.5);
      if (
        Number.isFinite(cityKm) &&
        cityKm <= 28 &&
        (!best || cityRank <= best.km)
      ) {
        best = {
          upazila: cityUpa,
          km: cityRank,
          source: `city:${Math.round(cityKm * 100) / 100}km`,
        };
      }
    }

    if (best?.upazila) {
      upazila = best.upazila;
      upazilaSource = best.source;
    }
  }

  // Fallback: "{District} Sadar" or city synthetic if present
  if (!upazila) {
    const cityUpa = upas.find((u) => CITY_UPAZILA_CENTERS[u.id]);
    const sadar = upas.find(
      (u) =>
        u.name.toLowerCase().includes('sadar') ||
        u.bn_name.includes('সদর'),
    );
    if (cityUpa) {
      upazila = cityUpa;
      upazilaSource = 'city_fallback';
    } else if (sadar) {
      upazila = sadar;
      upazilaSource = 'sadar_fallback';
    }
  }

  const patch = {};
  const needDistrict = !loc.districtId;
  const needUpazila = !loc.upazilaId;

  if (needDistrict && district) {
    patch['location.districtId'] = district.id;
    patch['location.districtName'] = district.name;
    patch['location.districtNameBn'] = district.bn_name;
  }
  if (needUpazila && upazila) {
    patch['location.upazilaId'] = upazila.id;
    patch['location.upazilaName'] = upazila.name;
    patch['location.upazilaNameBn'] = upazila.bn_name;
  }

  if (!Object.keys(patch).length) {
    return { ok: true, skipped: true, reason: 'already_filled' };
  }

  return {
    ok: true,
    patch,
    district: district.name,
    upazila: upazila?.name || null,
    districtSource,
    upazilaSource: upazila ? upazilaSource : 'none',
    address: address.slice(0, 80),
  };
};

const processCollection = async (col, index, label) => {
  const query = {
    'location.coordinates.0': { $type: 'number' },
    'location.coordinates.1': { $type: 'number' },
    $or: [
      { 'location.districtId': { $exists: false } },
      { 'location.districtId': null },
      { 'location.districtId': '' },
      { 'location.upazilaId': { $exists: false } },
      { 'location.upazilaId': null },
      { 'location.upazilaId': '' },
    ],
  };

  const cursor = col.find(query, {
    projection: { location: 1, email: 1, name: 1, role: 1, guardianName: 1 },
  });
  if (LIMIT > 0) cursor.limit(LIMIT);

  const stats = {
    scanned: 0,
    wouldUpdate: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    noUpazila: 0,
    byDistrictSource: {},
    byUpazilaSource: {},
    samples: [],
  };

  const bulk = [];
  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    stats.scanned += 1;
    const result = resolveHierarchy(doc.location, index);

    if (!result.ok) {
      stats.failed += 1;
      if (stats.samples.length < 12) {
        stats.samples.push({
          id: String(doc._id),
          email: doc.email,
          fail: result.reason,
          address: result.address,
        });
      }
      continue;
    }
    if (result.skipped) {
      stats.skipped += 1;
      continue;
    }

    stats.wouldUpdate += 1;
    stats.byDistrictSource[result.districtSource] =
      (stats.byDistrictSource[result.districtSource] || 0) + 1;
    stats.byUpazilaSource[result.upazilaSource] =
      (stats.byUpazilaSource[result.upazilaSource] || 0) + 1;
    if (result.upazilaSource === 'none') stats.noUpazila += 1;

    if (stats.samples.length < 15) {
      stats.samples.push({
        id: String(doc._id),
        email: doc.email || doc.guardianName,
        address: result.address,
        district: result.district,
        upazila: result.upazila,
        districtSource: result.districtSource,
        upazilaSource: result.upazilaSource,
      });
    }

    if (APPLY) {
      bulk.push({
        updateOne: {
          filter: { _id: doc._id },
          update: { $set: result.patch },
        },
      });
      if (bulk.length >= 200) {
        const r = await col.bulkWrite(bulk, { ordered: false });
        stats.updated += r.modifiedCount;
        bulk.length = 0;
      }
    }
  }

  if (APPLY && bulk.length) {
    const r = await col.bulkWrite(bulk, { ordered: false });
    stats.updated += r.modifiedCount;
  }

  console.log(`\n=== ${label} ===`);
  console.log(JSON.stringify(stats, null, 2));
  return stats;
};

(async () => {
  console.log(
    APPLY
      ? 'MODE: APPLY (writing to DB)'
      : 'MODE: DRY-RUN (no writes). Pass --apply to write.',
  );

  const index = buildIndex();
  console.log(
    `Loaded ${index.districts.length} districts, ${index.upazilas.length} upazilas`,
  );

  const client = await MongoClient.connect(process.env.DB_URL);
  const db = client.db();

  const results = {};
  if (!ONLY_COLL || ONLY_COLL === 'users') {
    results.users = await processCollection(
      db.collection('users'),
      index,
      'users',
    );
  }
  if (!ONLY_COLL || ONLY_COLL === 'jobposts') {
    results.jobs = await processCollection(
      db.collection('jobposts'),
      index,
      'jobposts',
    );
  }

  if (APPLY) {
    const remainingUsers = await db.collection('users').countDocuments({
      'location.coordinates.0': { $type: 'number' },
      $or: [
        { 'location.districtId': { $exists: false } },
        { 'location.districtId': '' },
        { 'location.districtId': null },
      ],
    });
    const withDistrict = await db.collection('users').countDocuments({
      'location.districtId': { $exists: true, $nin: ['', null] },
    });
    const withUpazila = await db.collection('users').countDocuments({
      'location.upazilaId': { $exists: true, $nin: ['', null] },
    });
    console.log('\n=== POST-APPLY USERS ===');
    console.log(JSON.stringify({ remainingUsers, withDistrict, withUpazila }));
  }

  await client.close();
  console.log('\nDONE');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
