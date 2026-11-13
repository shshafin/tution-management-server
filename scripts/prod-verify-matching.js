/**
 * Controlled matching regression with temp tutors/jobs. Cleans up after.
 * Does not modify real production records.
 */
require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

(async () => {
  const c = await MongoClient.connect(process.env.DB_URL);
  const db = c.db();
  const TAG = 'matchtest_' + Date.now();
  const ids = { users: [], jobs: [] };

  const before = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
  };

  const config = await db.collection('adminconfigs').findOne({});
  const radiusKm = config?.jobSearchRadius ?? 4;

  const hash = await bcrypt.hash('MatchTest#12345', 12);
  async function makeTutor({ suffix, tutorType, coordinates }) {
    const email = `${TAG}_${suffix}@example.com`;
    const doc = {
      name: `${TAG}_${suffix}`,
      email,
      password: hash,
      phone: '0177' + String(Date.now()).slice(-6) + suffix.slice(0, 1),
      role: 'tutor',
      status: 'active',
      credits: 5,
      gender: 'male',
      tutorType,
      teachingMediums: ['bangla medium'],
      teachingClasses: ['Class 5'],
      availableDays: ['Sat'],
      experienceYears: 1,
      location: {
        shortArea: suffix,
        mapAddress: suffix,
        type: 'Point',
        coordinates,
      },
      secondaryInfo: {
        background: 'bangla medium',
        institute: 'T',
        group: 'science',
        result: '5',
        passingYear: '2015',
      },
      higherSecondaryInfo: {
        background: 'bangla medium',
        institute: 'T',
        group: 'science',
        result: '5',
        passingYear: '2017',
      },
      bachelorInfo: {
        institute: 'T',
        discipline: 'science',
        major: 'Computer Science & Engineering (CSE)',
        passingYear: '2021',
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const r = await db.collection('users').insertOne(doc);
    ids.users.push(r.insertedId);
    return { ...doc, _id: r.insertedId };
  }

  async function makeJob({ suffix, tutoringType, coordinates, mapAddress }) {
    const doc = {
      tutoringType,
      guardianPhone: '0166' + String(Date.now()).slice(-6) + suffix.slice(0, 1),
      guardianName: `${TAG}_${suffix}`,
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    if (tutoringType === 'offline' && coordinates) {
      doc.location = {
        shortArea: suffix,
        mapAddress: mapAddress || suffix,
        type: 'Point',
        coordinates,
        detailedAddress: 'test',
      };
    }
    const r = await db.collection('jobposts').insertOne(doc);
    ids.jobs.push(r.insertedId);
    return { ...doc, _id: r.insertedId };
  }

  // Mirpur-ish near: [90.368, 23.807]
  // Far (outside 4km): Gulshan-ish distant [90.45, 23.90] ~12km+
  const near = [90.368, 23.807];
  const far = [90.45, 23.9];
  // Old Google-style nearby coords (same GeoJSON shape)
  const oldGoogleNear = [90.3695, 23.8082];

  const offlineNearTutor = await makeTutor({
    suffix: 'offnear',
    tutorType: ['offline'],
    coordinates: near,
  });
  const offlineFarTutor = await makeTutor({
    suffix: 'offfar',
    tutorType: ['offline'],
    coordinates: far,
  });
  const onlineOnlyTutor = await makeTutor({
    suffix: 'ononly',
    tutorType: ['online'],
    coordinates: near,
  });
  const bothTutor = await makeTutor({
    suffix: 'both',
    tutorType: ['offline', 'online'],
    coordinates: near,
  });

  const jobNear = await makeJob({
    suffix: 'near',
    tutoringType: 'offline',
    coordinates: near,
  });
  const jobFar = await makeJob({
    suffix: 'far',
    tutoringType: 'offline',
    coordinates: far,
  });
  const jobOld = await makeJob({
    suffix: 'oldg',
    tutoringType: 'offline',
    coordinates: oldGoogleNear,
    mapAddress: 'Google-style old Mirpur',
  });
  const jobOnline = await makeJob({
    suffix: 'online',
    tutoringType: 'online',
  });

  // Call feed API with forged access tokens using server secret
  const secret = process.env.JWT_ACCESS_SECRET;
  async function feedFor(user) {
    const token = jwt.sign(
      {
        userId: String(user._id),
        email: user.email,
        name: user.name,
        role: user.role,
        location: user.location,
        credits: user.credits,
        gender: user.gender,
        tutorType: user.tutorType,
      },
      secret,
      { expiresIn: '1h' },
    );
    const [lng, lat] = user.location.coordinates;
    const qs = new URLSearchParams({
      page: '1',
      limit: '50',
      latitude: String(lat),
      longitude: String(lng),
      tutorType: Array.isArray(user.tutorType)
        ? user.tutorType.join(',')
        : String(user.tutorType || ''),
      tutorGender: user.gender || 'male',
    });
    const res = await fetch(
      `http://127.0.0.1:5000/api/v1/job-posts/job-feed?${qs}`,
      {
        headers: { Authorization: token },
      },
    );
    const body = await res.json();
    const jobs = body?.data || [];
    const ours = jobs.filter((j) =>
      String(j.guardianName || '').startsWith(TAG),
    );
    return {
      status: res.status,
      ids: ours.map((j) => String(j._id)),
      types: ours.map((j) => j.tutoringType),
      names: ours.map((j) => j.guardianName),
    };
  }

  const results = {
    radiusKm,
    offlineNear: await feedFor(offlineNearTutor),
    offlineFar: await feedFor(offlineFarTutor),
    onlineOnly: await feedFor(onlineOnlyTutor),
    both: await feedFor(bothTutor),
  };

  const nearIds = new Set([
    String(jobNear._id),
    String(jobOld._id),
  ]);
  const farId = String(jobFar._id);
  const onlineId = String(jobOnline._id);

  const checks = {
    offlineNearSeesNearAndOld: nearIds.isSubsetOf
      ? nearIds.isSubsetOf(new Set(results.offlineNear.ids))
      : [...nearIds].every((id) => results.offlineNear.ids.includes(id)),
    offlineNearDoesNotSeeFar: !results.offlineNear.ids.includes(farId),
    offlineFarSeesFar: results.offlineFar.ids.includes(farId),
    offlineFarDoesNotSeeNear: !results.offlineFar.ids.includes(String(jobNear._id)),
    onlineOnlySeesOnline: results.onlineOnly.ids.includes(onlineId),
    onlineOnlyNoOffline: !results.onlineOnly.ids.some((id) =>
      [String(jobNear._id), farId, String(jobOld._id)].includes(id),
    ),
    bothSeesOnlineAndNear: results.both.ids.includes(onlineId) &&
      results.both.ids.includes(String(jobNear._id)),
    bothSeesOldGoogle: results.both.ids.includes(String(jobOld._id)),
  };

  // indexes
  const jobIndexes = await db.collection('jobposts').indexes();
  const has2dsphere = jobIndexes.some(
    (i) =>
      i.key &&
      (i.key['location'] === '2dsphere' ||
        i.key['location.coordinates'] === '2dsphere' ||
        Object.values(i.key).includes('2dsphere')),
  );

  // cleanup
  if (ids.users.length)
    await db.collection('users').deleteMany({ _id: { $in: ids.users } });
  if (ids.jobs.length)
    await db.collection('jobposts').deleteMany({ _id: { $in: ids.jobs } });

  const after = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
  };

  console.log(
    JSON.stringify(
      {
        before,
        after,
        countsRestored: before.users === after.users && before.jobs === after.jobs,
        has2dsphere,
        checks,
        results,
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
