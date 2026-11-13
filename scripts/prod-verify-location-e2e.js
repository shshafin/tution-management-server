/**
 * Offline job create with OSM coords + data integrity snapshot.
 * Temp records cleaned up.
 */
require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');

(async () => {
  const c = await MongoClient.connect(process.env.DB_URL);
  const db = c.db();
  const TAG = 'loce2e_' + Date.now();
  const phone = '0155' + String(Date.now()).slice(-7); // 11-digit BD mobile

  const before = {
    users: await db.collection('users').countDocuments(),
    tutors: await db.collection('users').countDocuments({ role: 'tutor' }),
    jobs: await db.collection('jobposts').countDocuments(),
    offlineJobs: await db
      .collection('jobposts')
      .countDocuments({ tutoringType: 'offline' }),
    onlineJobs: await db
      .collection('jobposts')
      .countDocuments({ tutoringType: 'online' }),
    jobsWithCoords: await db.collection('jobposts').countDocuments({
      'location.coordinates.0': { $type: 'number' },
      'location.coordinates.1': { $type: 'number' },
    }),
    tutorsWithCoords: await db.collection('users').countDocuments({
      role: 'tutor',
      'location.coordinates.0': { $type: 'number' },
      'location.coordinates.1': { $type: 'number' },
    }),
  };

  const places = ['Mirpur 10', 'Kazipara', 'Bashundhara', 'Dhanmondi', 'Banani'];
  const geoResults = {};
  for (const q of places) {
    const r = await fetch(
      `http://127.0.0.1:5000/api/v1/geo/autocomplete?q=${encodeURIComponent(q)}&limit=1`,
    );
    const b = await r.json();
    geoResults[q] = b?.data?.[0] || null;
  }
  const bangla = await (
    await fetch(
      'http://127.0.0.1:5000/api/v1/geo/autocomplete?q=' +
        encodeURIComponent('মিরপুর') +
        '&limit=1',
    )
  ).json();

  const pick = geoResults['Mirpur 10'];
  const [lng, lat] = pick.coordinates;
  const create = await fetch('http://127.0.0.1:5000/api/v1/job-posts/create-job', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tutoringType: 'offline',
      guardianPhone: phone,
      guardianName: TAG,
      studentGender: 'male',
      tutorGenderPreference: 'any',
      studyCategory: 'bangla medium',
      classLevel: 'Class 5',
      subjects: ['Mathematics'],
      specialPreferences: {
        isExperiencedRequired: false,
        isPublicVarsityRequired: false,
        isSubjectBackgroundRequired: false,
      },
      minSalary: 3000,
      maxSalary: 5000,
      numberOfStudents: 1,
      preferredTime: 'evening',
      daysPerWeek: 3,
      demoClassDate: new Date().toISOString().slice(0, 10),
      location: {
        shortArea: pick.label,
        mapAddress: pick.label,
        type: 'Point',
        coordinates: [lng, lat],
        detailedAddress: 'House test, road test',
      },
    }),
  });
  const createBody = await create.json();
  let saved = null;
  if (createBody?.data?.jobId) {
    saved = await db.collection('jobposts').findOne({
      _id: new ObjectId(String(createBody.data.jobId)),
    });
  }

  // sample old offline job coords intact
  const oldSample = await db.collection('jobposts').findOne(
    {
      tutoringType: 'offline',
      'location.coordinates.0': { $exists: true },
      guardianName: { $not: new RegExp('^' + TAG) },
    },
    { projection: { location: 1, tutoringType: 1 } },
  );

  const jobIndexes = await db.collection('jobposts').indexes();
  const has2dsphere = jobIndexes.some((i) =>
    Object.values(i.key || {}).includes('2dsphere'),
  );

  // cleanup
  await db.collection('jobposts').deleteMany({ guardianPhone: phone });
  if (createBody?.data?.jobId) {
    await db.collection('jobposts').deleteOne({
      _id: new ObjectId(String(createBody.data.jobId)),
    });
  }

  const after = {
    users: await db.collection('users').countDocuments(),
    tutors: await db.collection('users').countDocuments({ role: 'tutor' }),
    jobs: await db.collection('jobposts').countDocuments(),
  };

  console.log(
    JSON.stringify(
      {
        before,
        after,
        countsRestored:
          before.users === after.users &&
          before.jobs === after.jobs &&
          before.tutors === after.tutors,
        geoResults: Object.fromEntries(
          Object.entries(geoResults).map(([k, v]) => [
            k,
            v
              ? {
                  label: v.label,
                  coordinates: v.coordinates,
                  lngLatOrder:
                    Array.isArray(v.coordinates) &&
                    v.coordinates[0] > 80 &&
                    v.coordinates[0] < 95 &&
                    v.coordinates[1] > 20 &&
                    v.coordinates[1] < 27,
                }
              : null,
          ]),
        ),
        banglaLabel: bangla?.data?.[0]?.label || null,
        createStatus: create.status,
        createSuccess: createBody.success,
        savedCoords: saved?.location?.coordinates || null,
        savedType: saved?.location?.type || null,
        savedLngLatOrder:
          saved?.location?.coordinates &&
          saved.location.coordinates[0] > 80 &&
          saved.location.coordinates[1] < 30,
        oldSampleCoords: oldSample?.location?.coordinates || null,
        oldSampleType: oldSample?.location?.type || null,
        has2dsphere,
      },
      null,
      2,
    ),
  );
  await c.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
