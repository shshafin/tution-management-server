require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const http = require('http');

const TAG = 'REGTEST_' + Date.now();

(async () => {
  const client = new MongoClient(process.env.DB_URL);
  await client.connect();
  const db = client.db();
  const users = db.collection('users');
  const jobs = db.collection('jobposts');

  const mirpur = [90.3714629, 23.810407];
  const far = [91.7832, 22.3569]; // Chittagong-ish
  const radiusKm = (await db.collection('adminconfigs').findOne({}))?.jobSearchRadius || 4;

  const passwordHash = await bcrypt.hash('RegTest#12345', 12);

  const offlineTutor = {
    name: TAG + '_offline_tutor',
    email: `${TAG}_offline@example.com`,
    password: passwordHash,
    phone: '01999888770',
    role: 'tutor',
    status: 'active',
    credits: 5,
    gender: 'male',
    tutorType: ['offline'],
    teachingMediums: ['bangla medium'],
    teachingClasses: ['Class 5'],
    availableDays: ['Sat'],
    experienceYears: 1,
    location: {
      shortArea: 'Mirpur 10 TEST',
      mapAddress: 'Mirpur 10 TEST',
      type: 'Point',
      coordinates: mirpur,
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

  const onlineTutor = {
    ...offlineTutor,
    name: TAG + '_online_tutor',
    email: `${TAG}_online@example.com`,
    phone: '01999888771',
    tutorType: ['online'],
  };

  const bothTutor = {
    ...offlineTutor,
    name: TAG + '_both_tutor',
    email: `${TAG}_both@example.com`,
    phone: '01999888772',
    tutorType: ['online', 'offline'],
  };

  const farTutor = {
    ...offlineTutor,
    name: TAG + '_far_tutor',
    email: `${TAG}_far@example.com`,
    phone: '01999888773',
    location: {
      shortArea: 'Far TEST',
      mapAddress: 'Far TEST',
      type: 'Point',
      coordinates: far,
    },
  };

  const nearJob = {
    tutoringType: 'offline',
    guardianPhone: '01999888774',
    guardianName: TAG + '_guardian',
    location: {
      shortArea: 'Mirpur 10 OSM TEST',
      mapAddress: 'Mirpur 10 OSM TEST',
      detailedAddress: 'House test',
      type: 'Point',
      coordinates: mirpur,
    },
    studentGender: 'male',
    tutorGenderPreference: 'any',
    studyCategory: 'bangla medium',
    classLevel: 'Class 5',
    subjects: ['Mathematics'],
    specialPreferences: {
      isExperiencedRequired: false,
      isPublicVarsityRequired: false,
      isSubjectBackgroundRequired: false,
      selectedSubjectBackground: [],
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

  const onlineJob = {
    ...nearJob,
    tutoringType: 'online',
    guardianPhone: '01999888775',
    guardianName: TAG + '_online_guardian',
  };
  delete onlineJob.location;

  const farJob = {
    ...nearJob,
    guardianPhone: '01999888776',
    guardianName: TAG + '_far_guardian',
    location: {
      shortArea: 'Far Job TEST',
      mapAddress: 'Far Job TEST',
      detailedAddress: 'x',
      type: 'Point',
      coordinates: far,
    },
  };

  // Keep one OLD-style Google-like record nearby (existing pattern)
  const oldStyleJob = {
    ...nearJob,
    guardianPhone: '01999888777',
    guardianName: TAG + '_oldstyle_guardian',
    location: {
      shortArea: 'Mirpur-10, Dhaka, Bangladesh',
      mapAddress: 'Mirpur-10, Dhaka, Bangladesh',
      detailedAddress: 'legacy',
      type: 'Point',
      coordinates: [90.3687, 23.807],
    },
  };

  const uIns = await users.insertMany([
    offlineTutor,
    onlineTutor,
    bothTutor,
    farTutor,
  ]);
  const jIns = await jobs.insertMany([nearJob, onlineJob, farJob, oldStyleJob]);

  const ids = {
    users: Object.values(uIns.insertedIds).map(String),
    jobs: Object.values(jIns.insertedIds).map(String),
  };

  // Use production feed endpoint with coords (no auth) for offline radius via query
  const feed = async (params) => {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`http://127.0.0.1:5000/api/v1/job-posts/job-feed?${qs}`);
    const json = await res.json();
    const data = json.data || [];
    const tagged = data.filter(
      (j) =>
        typeof j.guardianName === 'string' && j.guardianName.startsWith(TAG),
    );
    return tagged.map((j) => ({
      id: String(j._id),
      tutoringType: j.tutoringType,
      shortArea: j.location?.shortArea,
      guardianName: j.guardianName,
    }));
  };

  const offlineFeed = await feed({
    tutorType: 'offline',
    tutorGender: 'male',
    longitude: String(mirpur[0]),
    latitude: String(mirpur[1]),
  });
  const farFeed = await feed({
    tutorType: 'offline',
    tutorGender: 'male',
    longitude: String(far[0]),
    latitude: String(far[1]),
  });
  const onlineFeed = await feed({
    tutorType: 'online',
    tutorGender: 'male',
  });
  const bothFeed = await feed({
    tutorType: 'online,offline',
    tutorGender: 'male',
    longitude: String(mirpur[0]),
    latitude: String(mirpur[1]),
  });

  // Login cookie attribute check with temp offline tutor
  const loginRes = await fetch('https://api.tutorliy.com/api/v1/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://tutorliy.com',
    },
    body: JSON.stringify({
      email: offlineTutor.email,
      password: 'RegTest#12345',
    }),
  });
  const setCookie = loginRes.headers.getSetCookie
    ? loginRes.headers.getSetCookie()
    : [];
  const loginJson = await loginRes.json();

  // Online job create validation via API body (no auth required for create?)
  const onlineCreate = await fetch(
    'http://127.0.0.1:5000/api/v1/job-posts/create-job',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tutoringType: 'online',
        guardianPhone: '01999888778',
        guardianName: TAG + '_online_create',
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
    },
  );
  const onlineCreateJson = await onlineCreate.json();
  if (onlineCreateJson?.data?.jobId) {
    ids.jobs.push(String(onlineCreateJson.data.jobId));
  }

  // Offline create without location should fail
  const offlineFail = await fetch(
    'http://127.0.0.1:5000/api/v1/job-posts/create-job',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tutoringType: 'offline',
        guardianPhone: '01999888779',
        guardianName: TAG + '_offline_fail',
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
    },
  );
  const offlineFailJson = await offlineFail.json();

  const afterUsers = await users.countDocuments();
  const afterJobs = await jobs.countDocuments();

  // Cleanup ONLY tagged test records
  await users.deleteMany({ email: { $regex: `^${TAG}_` } });
  await jobs.deleteMany({ guardianName: { $regex: `^${TAG}` } });
  // also cleanup online create by phone
  await jobs.deleteMany({
    guardianPhone: { $in: ['01999888778', '01999888779'] },
  });

  const cleanedUsers = await users.countDocuments();
  const cleanedJobs = await jobs.countDocuments();

  console.log(
    JSON.stringify(
      {
        radiusKm,
        offlineFeedNear: offlineFeed,
        farTutorPerspective: farFeed,
        onlineOnlyFeed: onlineFeed,
        bothFeed,
        login: {
          status: loginRes.status,
          success: loginJson.success,
          hasAccessToken: !!loginJson?.data?.accessToken,
          setCookie,
        },
        onlineCreate: {
          status: onlineCreate.status,
          success: onlineCreateJson.success,
          message: onlineCreateJson.message || onlineCreateJson.errorMessage,
        },
        offlineWithoutLocation: {
          status: offlineFail.status,
          success: offlineFailJson.success,
          errorMessage: offlineFailJson.errorMessage || offlineFailJson.message,
        },
        counts: { afterUsers, afterJobs, cleanedUsers, cleanedJobs },
      },
      null,
      2,
    ),
  );

  await client.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
