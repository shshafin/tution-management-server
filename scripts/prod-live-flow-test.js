/**
 * Live production smoke test (temp users/jobs only).
 * Restores admin radius + deletes all temp records.
 */
require('dotenv').config();
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');

const API = 'https://api.tutorliy.com/api/v1';
const TAG = 'livetest_' + Date.now();
const PASS = 'LiveTest#2026Aa';

const near = [90.3714629, 23.810407]; // Mirpur 10
const far = [90.45, 23.9]; // outside ~4km

async function json(res) {
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text), cookies: res.headers.getSetCookie?.() || [] };
  } catch {
    return { status: res.status, body: text, cookies: [] };
  }
}

(async () => {
  const c = await MongoClient.connect(process.env.DB_URL);
  const db = c.db();
  const report = { steps: [], ok: true };

  const before = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
    apps: await db.collection('tutorapplications').countDocuments(),
  };

  const cfgBefore = await db.collection('adminconfigs').findOne({});
  const originalRadius = cfgBefore?.jobSearchRadius ?? 4;

  const hash = await bcrypt.hash(PASS, 12);
  const tutorEmail = `${TAG}_tutor@example.com`;
  const adminEmail = `${TAG}_admin@example.com`;

  const tutorIns = await db.collection('users').insertOne({
    name: TAG + '_tutor',
    email: tutorEmail,
    password: hash,
    phone: '0171' + String(Date.now()).slice(-7),
    role: 'tutor',
    status: 'active',
    credits: 10,
    gender: 'male',
    tutorType: ['offline'],
    teachingMediums: ['bangla medium'],
    teachingClasses: ['Class 5'],
    availableDays: ['Sat'],
    experienceYears: 1,
    location: {
      shortArea: 'মিরপুর ১০',
      mapAddress: 'মিরপুর ১০',
      type: 'Point',
      coordinates: near,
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

  await db.collection('users').insertOne({
    name: TAG + '_admin',
    email: adminEmail,
    password: hash,
    phone: '0181' + String(Date.now()).slice(-7),
    role: 'admin',
    status: 'active',
    credits: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // 1) Tutor login
  const tutorLogin = await json(
    await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://tutorliy.com',
      },
      body: JSON.stringify({ email: tutorEmail, password: PASS }),
    }),
  );
  const tutorToken = tutorLogin.body?.data?.accessToken;
  const tutorCookieOk = (tutorLogin.cookies || []).some(
    (x) =>
      x.startsWith('refreshToken=') &&
      /Secure/i.test(x) &&
      /SameSite=None/i.test(x),
  );
  report.steps.push({
    step: 'tutor_login',
    status: tutorLogin.status,
    success: !!tutorLogin.body?.success && !!tutorToken,
    cookieSecureSameSiteNone: tutorCookieOk,
    role: tutorLogin.body?.data?.user?.role,
  });
  if (!tutorToken) report.ok = false;

  // 2) Admin login
  const adminLogin = await json(
    await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://tutorliy.com',
      },
      body: JSON.stringify({ email: adminEmail, password: PASS }),
    }),
  );
  const adminToken = adminLogin.body?.data?.accessToken;
  report.steps.push({
    step: 'admin_login',
    status: adminLogin.status,
    success: !!adminLogin.body?.success && !!adminToken,
    role: adminLogin.body?.data?.user?.role,
  });
  if (!adminToken) report.ok = false;

  // 3) Create near + far offline jobs (guardian flow)
  const nearPhone = '0161' + String(Date.now()).slice(-7);
  const farPhone = '0162' + String(Date.now()).slice(-7);

  const nearJobRes = await json(
    await fetch(`${API}/job-posts/create-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tutoringType: 'offline',
        guardianPhone: nearPhone,
        guardianName: TAG + '_near_job',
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
          shortArea: 'মিরপুর ১০',
          mapAddress: 'মিরপুর ১০',
          type: 'Point',
          coordinates: near,
          detailedAddress: 'Live test near house',
        },
      }),
    }),
  );

  const farJobRes = await json(
    await fetch(`${API}/job-posts/create-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tutoringType: 'offline',
        guardianPhone: farPhone,
        guardianName: TAG + '_far_job',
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
          shortArea: 'Far Area',
          mapAddress: 'Far Area',
          type: 'Point',
          coordinates: far,
          detailedAddress: 'Live test far house',
        },
      }),
    }),
  );

  const nearJobId = nearJobRes.body?.data?.jobId;
  const farJobId = farJobRes.body?.data?.jobId;
  report.steps.push({
    step: 'job_post_near',
    status: nearJobRes.status,
    success: !!nearJobRes.body?.success && !!nearJobId,
    jobId: nearJobId || null,
  });
  report.steps.push({
    step: 'job_post_far',
    status: farJobRes.status,
    success: !!farJobRes.body?.success && !!farJobId,
    jobId: farJobId || null,
  });
  if (!nearJobId || !farJobId) report.ok = false;

  async function feed(radiusNote) {
    const qs = new URLSearchParams({
      latitude: String(near[1]),
      longitude: String(near[0]),
      tutorType: 'offline',
      tutorGender: 'male',
    });
    const res = await json(
      await fetch(`${API}/job-posts/job-feed?` + qs, {
        headers: { Authorization: tutorToken },
      }),
    );
    const data = res.body?.data || [];
    const ours = data.filter((j) =>
      String(j.guardianName || '').startsWith(TAG),
    );
    return {
      radiusNote,
      status: res.status,
      seesNear: ours.some((j) => String(j._id) === String(nearJobId)),
      seesFar: ours.some((j) => String(j._id) === String(farJobId)),
      ourNames: ours.map((j) => j.guardianName),
    };
  }

  // Ensure radius is original (4)
  await fetch(`${API}/admin-config/update`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: adminToken,
    },
    body: JSON.stringify({ jobSearchRadius: originalRadius }),
  });

  const feedAt4 = await feed(`radius=${originalRadius}km`);
  report.steps.push({ step: 'feed_at_current_radius', ...feedAt4 });
  if (!(feedAt4.seesNear && !feedAt4.seesFar)) report.ok = false;

  // 4) Tutor apply to near job
  const applyRes = await json(
    await fetch(`${API}/tutor-applications/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: tutorToken,
      },
      body: JSON.stringify({ jobPostId: String(nearJobId) }),
    }),
  );
  const myApps = await json(
    await fetch(`${API}/tutor-applications/my-applications`, {
      headers: { Authorization: tutorToken },
    }),
  );
  const appliedIds = (myApps.body?.data || []).map((a) =>
    String(a.jobPost?._id || a.jobPost || ''),
  );
  report.steps.push({
    step: 'tutor_apply',
    status: applyRes.status,
    success: !!applyRes.body?.success,
    message: applyRes.body?.message || applyRes.body?.errorMessage,
    appearsInMyApplications: appliedIds.includes(String(nearJobId)),
  });
  if (!applyRes.body?.success) report.ok = false;

  // 5) Admin radius check: set to 1km then back
  const set1 = await json(
    await fetch(`${API}/admin-config/update`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: adminToken,
      },
      body: JSON.stringify({ jobSearchRadius: 1 }),
    }),
  );
  const cfg1 = await json(await fetch(`${API}/admin-config/`));
  const feedAt1 = await feed('radius=1km');

  // Create a job ~2.5km away to prove radius shrink hides it
  // (far is already ~12km; at 1km near job at same coords still visible)
  // Also verify admin can read config
  report.steps.push({
    step: 'admin_set_radius_1km',
    updateSuccess: !!set1.body?.success,
    configRadius: cfg1.body?.data?.jobSearchRadius,
    feed: feedAt1,
  });

  // Restore radius
  const restore = await json(
    await fetch(`${API}/admin-config/update`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: adminToken,
      },
      body: JSON.stringify({ jobSearchRadius: originalRadius }),
    }),
  );
  const cfgRestored = await json(await fetch(`${API}/admin-config/`));
  const feedRestored = await feed(`radius_restored=${originalRadius}km`);
  report.steps.push({
    step: 'admin_restore_radius',
    updateSuccess: !!restore.body?.success,
    configRadius: cfgRestored.body?.data?.jobSearchRadius,
    feed: feedRestored,
    restoredCorrectly:
      cfgRestored.body?.data?.jobSearchRadius === originalRadius,
  });
  if (cfgRestored.body?.data?.jobSearchRadius !== originalRadius) {
    // force restore via mongo if API failed
    await db
      .collection('adminconfigs')
      .updateOne({}, { $set: { jobSearchRadius: originalRadius } });
    report.ok = false;
  }

  // Prove 1km vs larger: insert mid job ~3km from Mirpur and test
  // Kazipara ~1.3km, Bashundhara R/A ~7km — use Bashundhara coords as mid-far for 1km test
  // For stronger proof: at radius 1, a job ~3km away should hide; at 4 it may still hide if >4.
  // Use coordinates ~2km from Mirpur 10:
  const mid = [90.385, 23.81]; // roughly east of Mirpur, ~1.5-2km
  const midPhone = '0163' + String(Date.now()).slice(-7);
  const midJobRes = await json(
    await fetch(`${API}/job-posts/create-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tutoringType: 'offline',
        guardianPhone: midPhone,
        guardianName: TAG + '_mid_job',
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
          shortArea: 'Mid',
          mapAddress: 'Mid',
          type: 'Point',
          coordinates: mid,
          detailedAddress: 'mid',
        },
      }),
    }),
  );
  const midJobId = midJobRes.body?.data?.jobId;

  await fetch(`${API}/admin-config/update`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: adminToken,
    },
    body: JSON.stringify({ jobSearchRadius: 1 }),
  });
  const feedTight = await feed('radius=1km_with_mid');
  await fetch(`${API}/admin-config/update`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: adminToken,
    },
    body: JSON.stringify({ jobSearchRadius: 5 }),
  });
  const feedWide = await feed('radius=5km_with_mid');
  await fetch(`${API}/admin-config/update`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: adminToken,
    },
    body: JSON.stringify({ jobSearchRadius: originalRadius }),
  });

  report.steps.push({
    step: 'radius_effect_mid_job',
    midJobCreated: !!midJobId,
    at1km_seesNear: feedTight.seesNear,
    at1km_seesMid: feedTight.ourNames.some((n) => String(n).endsWith('_mid_job')),
    at5km_seesNear: feedWide.seesNear,
    at5km_seesMid: feedWide.ourNames.some((n) => String(n).endsWith('_mid_job')),
    feedTightNames: feedTight.ourNames,
    feedWideNames: feedWide.ourNames,
    radiusControlsMatching:
      !feedTight.ourNames.some((n) => String(n).endsWith('_mid_job')) &&
      feedWide.ourNames.some((n) => String(n).endsWith('_mid_job')),
  });

  // Final force restore radius
  await db
    .collection('adminconfigs')
    .updateOne({}, { $set: { jobSearchRadius: originalRadius } });

  // Cleanup temp data
  const appDel = await db.collection('tutorapplications').deleteMany({
    tutor: tutorIns.insertedId,
  });
  const jobDel = await db.collection('jobposts').deleteMany({
    guardianName: new RegExp('^' + TAG),
  });
  const userDel = await db.collection('users').deleteMany({
    email: { $in: [tutorEmail, adminEmail] },
  });

  const after = {
    users: await db.collection('users').countDocuments(),
    jobs: await db.collection('jobposts').countDocuments(),
    apps: await db.collection('tutorapplications').countDocuments(),
    radius: (await db.collection('adminconfigs').findOne({})).jobSearchRadius,
  };

  report.cleanup = {
    deletedApps: appDel.deletedCount,
    deletedJobs: jobDel.deletedCount,
    deletedUsers: userDel.deletedCount,
  };
  report.counts = {
    before,
    after,
    restored:
      before.users === after.users &&
      before.jobs === after.jobs &&
      before.apps === after.apps &&
      after.radius === originalRadius,
  };
  report.originalRadius = originalRadius;
  if (!report.counts.restored) report.ok = false;

  // Mark radius effect step success into ok
  const radiusStep = report.steps.find((s) => s.step === 'radius_effect_mid_job');
  if (radiusStep && !radiusStep.radiusControlsMatching) report.ok = false;

  console.log(JSON.stringify(report, null, 2));
  await c.close();
  process.exit(report.ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
