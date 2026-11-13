/**
 * Production-safe verification: login cookie attrs + online job create.
 * Creates temporary records and deletes them. Does not touch real data.
 */
require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');

(async () => {
  const c = await MongoClient.connect(process.env.DB_URL);
  const db = c.db();
  const TAG = 'logtest_' + Date.now();
  const email = TAG + '@example.com';
  const phone = '01999' + String(Date.now()).slice(-6);
  const jobPhone = '01888' + String(Date.now()).slice(-6);
  const hash = await bcrypt.hash('RegTest#12345', 12);

  const before = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
  };

  await db.collection('users').insertOne({
    name: TAG,
    email,
    password: hash,
    phone,
    role: 'tutor',
    status: 'active',
    credits: 1,
    gender: 'male',
    tutorType: ['offline'],
    teachingMediums: ['bangla medium'],
    teachingClasses: ['Class 5'],
    availableDays: ['Sat'],
    experienceYears: 1,
    location: {
      shortArea: 't',
      mapAddress: 't',
      type: 'Point',
      coordinates: [90.37, 23.81],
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
  });

  const login = await fetch('https://api.tutorliy.com/api/v1/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://tutorliy.com',
    },
    body: JSON.stringify({ email, password: 'RegTest#12345' }),
  });
  const cookies = login.headers.getSetCookie
    ? login.headers.getSetCookie()
    : [];
  const loginBody = await login.json();

  const online = await fetch('http://127.0.0.1:5000/api/v1/job-posts/create-job', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tutoringType: 'online',
      guardianPhone: jobPhone,
      guardianName: TAG + '_online',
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
    }),
  });
  const onlineBody = await online.json();
  let savedOnline = null;
  if (onlineBody?.data?.jobId) {
    savedOnline = await db.collection('jobposts').findOne({
      _id: new ObjectId(String(onlineBody.data.jobId)),
    });
  }

  // cleanup
  await db.collection('users').deleteMany({ email });
  await db.collection('jobposts').deleteMany({ guardianPhone: jobPhone });
  if (onlineBody?.data?.jobId) {
    try {
      await db.collection('jobposts').deleteOne({
        _id: new ObjectId(String(onlineBody.data.jobId)),
      });
    } catch (_) {}
  }

  const after = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
  };

  const refreshCookie = cookies.find((c) => c.startsWith('refreshToken='));
  console.log(
    JSON.stringify(
      {
        before,
        after,
        countsRestored: before.users === after.users && before.jobs === after.jobs,
        loginStatus: login.status,
        loginSuccess: loginBody.success,
        hasToken: !!loginBody?.data?.accessToken,
        refreshCookie,
        cookieHasSecure: !!refreshCookie && /;\s*Secure/i.test(refreshCookie),
        cookieHasSameSiteNone:
          !!refreshCookie && /;\s*SameSite=None/i.test(refreshCookie),
        cookieHttpOnly: !!refreshCookie && /;\s*HttpOnly/i.test(refreshCookie),
        onlineStatus: online.status,
        onlineSuccess: onlineBody.success,
        onlineMsg: onlineBody.message || onlineBody.errorMessage || null,
        onlineHasLocation: !!(savedOnline && savedOnline.location),
        onlineTutoringType: savedOnline?.tutoringType || null,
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
