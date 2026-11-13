require('dotenv').config();
const { MongoClient } = require('mongodb');

(async () => {
  const client = new MongoClient(process.env.DB_URL);
  await client.connect();
  const db = client.db();
  const users = db.collection('users');
  const jobs = db.collection('jobposts');

  const userTotal = await users.countDocuments();
  const tutors = await users.countDocuments({ role: 'tutor' });
  const admins = await users.countDocuments({
    role: { $in: ['admin', 'super_admin'] },
  });
  const usersWithLoc = await users.countDocuments({
    'location.coordinates.0': { $exists: true },
  });
  const usersPoint = await users.countDocuments({ 'location.type': 'Point' });
  const usersBadCoords = await users.countDocuments({
    role: 'tutor',
    $or: [
      { 'location.coordinates': { $exists: false } },
      { 'location.coordinates': { $size: 0 } },
      { 'location.coordinates': null },
      { 'location.coordinates.0': { $type: 'string' } },
    ],
  });

  const jobTotal = await jobs.countDocuments();
  const offline = await jobs.countDocuments({ tutoringType: 'offline' });
  const online = await jobs.countDocuments({ tutoringType: 'online' });
  const jobsWithLoc = await jobs.countDocuments({
    'location.coordinates.0': { $exists: true },
  });
  const jobsPoint = await jobs.countDocuments({ 'location.type': 'Point' });
  const offlineWithLoc = await jobs.countDocuments({
    tutoringType: 'offline',
    'location.coordinates.0': { $exists: true },
  });
  const onlineWithLoc = await jobs.countDocuments({
    tutoringType: 'online',
    'location.coordinates.0': { $exists: true },
  });
  const onlineMissingLoc = await jobs.countDocuments({
    tutoringType: 'online',
    $or: [
      { location: { $exists: false } },
      { 'location.coordinates': { $exists: false } },
      { 'location.coordinates': null },
    ],
  });

  const sampleUsers = await users
    .find({ role: 'tutor', 'location.coordinates.0': { $exists: true } })
    .project({ name: 1, location: 1 })
    .limit(3)
    .toArray();
  const sampleJobs = await jobs
    .find({ 'location.coordinates.0': { $exists: true } })
    .project({ tutoringType: 1, location: 1, status: 1 })
    .limit(5)
    .toArray();

  const userIndexes = await users.indexes();
  const jobIndexes = await jobs.indexes();
  const radius = await db
    .collection('adminconfigs')
    .findOne({}, { projection: { jobSearchRadius: 1 } });

  // sanity: BD-ish lng/lat order (lng ~88-93, lat ~20-27)
  const swappedSuspectUsers = await users.countDocuments({
    role: 'tutor',
    'location.coordinates.0': { $gte: 20, $lte: 27 },
    'location.coordinates.1': { $gte: 88, $lte: 93 },
  });

  console.log(
    JSON.stringify(
      {
        before: {
          userTotal,
          tutors,
          admins,
          usersWithLoc,
          usersPoint,
          usersBadCoords,
          jobTotal,
          offline,
          online,
          jobsWithLoc,
          jobsPoint,
          offlineWithLoc,
          onlineWithLoc,
          onlineMissingLoc,
          swappedSuspectUsers,
          jobSearchRadius: radius?.jobSearchRadius,
        },
        user2dsphere: userIndexes.filter((i) =>
          JSON.stringify(i.key).includes('2dsphere'),
        ),
        job2dsphere: jobIndexes.filter((i) =>
          JSON.stringify(i.key).includes('2dsphere'),
        ),
        sampleUsers: sampleUsers.map((u) => ({
          name: u.name,
          type: u.location?.type,
          coordinates: u.location?.coordinates,
          shortArea: u.location?.shortArea,
        })),
        sampleJobs: sampleJobs.map((j) => ({
          tutoringType: j.tutoringType,
          status: j.status,
          type: j.location?.type,
          coordinates: j.location?.coordinates,
          shortArea: j.location?.shortArea,
        })),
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
