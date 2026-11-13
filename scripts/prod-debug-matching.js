require('dotenv').config();
const { MongoClient } = require('mongodb');

(async () => {
  const c = await MongoClient.connect(process.env.DB_URL);
  const db = c.db();
  const TAG = 'dbgmatch_' + Date.now();
  const near = [90.368, 23.807];
  const far = [90.45, 23.9];

  const baseJob = {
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
    demoClassDate: new Date(),
    status: 'published',
    isOtpVerified: true,
    totalApplications: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const jNear = await db.collection('jobposts').insertOne({
    ...baseJob,
    tutoringType: 'offline',
    guardianPhone: '01661234567',
    guardianName: TAG + '_near',
    location: {
      shortArea: 'n',
      mapAddress: 'n',
      type: 'Point',
      coordinates: near,
    },
  });
  const jFar = await db.collection('jobposts').insertOne({
    ...baseJob,
    tutoringType: 'offline',
    guardianPhone: '01661234568',
    guardianName: TAG + '_far',
    location: {
      shortArea: 'f',
      mapAddress: 'f',
      type: 'Point',
      coordinates: far,
    },
  });
  const jOnline = await db.collection('jobposts').insertOne({
    ...baseJob,
    tutoringType: 'online',
    guardianPhone: '01661234569',
    guardianName: TAG + '_online',
  });
  const jOld = await db.collection('jobposts').insertOne({
    ...baseJob,
    tutoringType: 'offline',
    guardianPhone: '01661234570',
    guardianName: TAG + '_oldg',
    location: {
      shortArea: 'old',
      mapAddress: 'Google-style',
      type: 'Point',
      coordinates: [90.3695, 23.8082],
    },
  });

  const cfg = await db.collection('adminconfigs').findOne({});
  const radius = (cfg?.jobSearchRadius || 4) * 1000;

  const mongoNear = await db
    .collection('jobposts')
    .find({
      status: 'published',
      isOtpVerified: true,
      tutoringType: 'offline',
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: near },
          $maxDistance: radius,
        },
      },
    })
    .project({ guardianName: 1 })
    .toArray();

  async function feed(tutorType) {
    const qs = new URLSearchParams({
      latitude: String(near[1]),
      longitude: String(near[0]),
      tutorType,
      tutorGender: 'male',
    });
    const body = await (
      await fetch('http://127.0.0.1:5000/api/v1/job-posts/job-feed?' + qs)
    ).json();
    const data = body.data || [];
    const ours = data.filter((j) =>
      String(j.guardianName || '').startsWith(TAG),
    );
    return {
      total: data.length,
      ours: ours.map((j) => ({
        name: j.guardianName,
        type: j.tutoringType,
        id: String(j._id),
      })),
      sampleKeys: data[0] ? Object.keys(data[0]) : [],
      message: body.message,
    };
  }

  const apiOffline = await feed('offline');
  const apiOnline = await feed('online');
  const apiBoth = await feed('offline,online');

  // far tutor perspective
  const qsFar = new URLSearchParams({
    latitude: String(far[1]),
    longitude: String(far[0]),
    tutorType: 'offline',
    tutorGender: 'male',
  });
  const apiFar = await (
    await fetch('http://127.0.0.1:5000/api/v1/job-posts/job-feed?' + qsFar)
  ).json();
  const farOurs = (apiFar.data || []).filter((j) =>
    String(j.guardianName || '').startsWith(TAG),
  );

  const checks = {
    mongoSeesNearAndOld: mongoNear
      .map((x) => x.guardianName)
      .filter((n) => String(n).startsWith(TAG))
      .sort(),
    offlineSeesNear: apiOffline.ours.some((j) => j.name.endsWith('_near')),
    offlineSeesOld: apiOffline.ours.some((j) => j.name.endsWith('_oldg')),
    offlineNoFar: !apiOffline.ours.some((j) => j.name.endsWith('_far')),
    farSeesFar: farOurs.some((j) =>
      String(j.guardianName || '').endsWith('_far'),
    ),
    farNoNear: !farOurs.some((j) =>
      String(j.guardianName || '').endsWith('_near'),
    ),
    onlineSeesOnline: apiOnline.ours.some((j) => j.name.endsWith('_online')),
    onlineNoOffline: !apiOnline.ours.some(
      (j) =>
        j.name.endsWith('_near') ||
        j.name.endsWith('_far') ||
        j.name.endsWith('_oldg'),
    ),
    bothSeesOnlineAndNear:
      apiBoth.ours.some((j) => j.name.endsWith('_online')) &&
      apiBoth.ours.some((j) => j.name.endsWith('_near')),
  };

  await db.collection('jobposts').deleteMany({
    _id: {
      $in: [
        jNear.insertedId,
        jFar.insertedId,
        jOnline.insertedId,
        jOld.insertedId,
      ],
    },
  });

  console.log(
    JSON.stringify(
      {
        radiusKm: cfg?.jobSearchRadius,
        checks,
        apiOffline,
        apiOnline,
        apiBoth,
        farOurs: farOurs.map((j) => j.guardianName),
        counts: {
          users: await db.collection('users').countDocuments(),
          jobs: await db.collection('jobposts').countDocuments(),
        },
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
