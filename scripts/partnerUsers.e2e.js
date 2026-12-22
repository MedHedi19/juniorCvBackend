const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'e2e-test-secret';

const User = require('../src/models/user');
const PersonalityTest = require('../src/models/personalityTest');
const UserProgress = require('../src/models/userProgress');
const UpskillingProgress = require('../src/models/upskillingProgress');
const VarkTest = require('../src/models/varkTest');
const app = require('../src/app');

async function main() {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());

  try {
    const [amina, youssef, noTest] = await User.create([
      { firstName: 'Amina', lastName: 'Blue', email: 'amina@example.com' },
      { firstName: 'Youssef', lastName: 'Red', email: 'youssef@example.com' },
      { firstName: 'No', lastName: 'Test', email: 'notest@example.com' },
    ]);

    await PersonalityTest.create([
      { userId: amina._id, completed: true, dominantColor: 'B' },
      { userId: youssef._id, completed: true, dominantColor: 'R' },
    ]);
    await UserProgress.create({
      userId: amina._id,
      quizProgress: Array.from({ length: 7 }, (_, index) => ({
        quizName: `P${index + 1}`,
        completed: index < 4,
        percentage: index < 4 ? 80 : 0,
      })),
    });
    await UpskillingProgress.create({
      userId: amina._id,
      personalityColor: 'bleu',
      challenges: Array.from({ length: 21 }, (_, index) => ({
        day: index + 1,
        completed: index < 10,
      })),
    });
    await VarkTest.create({ userId: amina._id, completed: true, dominantStyle: 'V' });

    const firstPage = await request(app)
      .get('/partner/users?page=1&limit=1&discColor=blue&minProgression=25')
      .expect(200);

    assert.equal(firstPage.body.total, 1);
    assert.equal(firstPage.body.page, 1);
    assert.equal(firstPage.body.limit, 1);
    assert.equal(firstPage.body.users[0].email, 'amina@example.com');
    assert.equal(firstPage.body.users[0].progression.disc, 100);
    assert.equal(firstPage.body.users[0].progression.coaching7p, 57);
    assert.equal(firstPage.body.users[0].progression.empowering21d, 48);
    assert.equal(firstPage.body.users[0].progression.vark, 100);
    assert.equal(firstPage.body.users[0].quiz7p.completed, 4);
    assert.equal(firstPage.body.users[0].challenges.completed, 10);

    const secondPage = await request(app).get('/partner/users?page=2&limit=1').expect(200);

    assert.equal(secondPage.body.total, 3);
    assert.equal(secondPage.body.users.length, 1);
    assert.equal(secondPage.body.hasPreviousPage, true);

    const unfinished = await request(app)
      .get('/partner/users?discStatus=not_completed')
      .expect(200);

    assert.equal(unfinished.body.total, 1);
    assert.equal(unfinished.body.users[0].email, 'notest@example.com');

    const coachingPage = await request(app)
      .get('/partner/coaching-users?search=amina&completedMin=1&page=1&limit=1')
      .expect(200);

    assert.equal(coachingPage.body.pagination.total, 1);
    assert.equal(coachingPage.body.pagination.page, 1);
    assert.equal(coachingPage.body.pagination.limit, 1);
    assert.equal(coachingPage.body.users[0].email, 'amina@example.com');
    assert.equal(coachingPage.body.users[0].completedQuizzes, 4);
    assert.equal(coachingPage.body.users[0].totalQuizzes, 7);
    assert.equal(coachingPage.body.users[0].globalScore, 46);

    const empoweringPage = await request(app)
      .get('/partner/empowering-users?search=amina&completedMin=5&page=1&limit=1')
      .expect(200);

    assert.equal(empoweringPage.body.pagination.total, 1);
    assert.equal(empoweringPage.body.users[0].email, 'amina@example.com');
    assert.equal(empoweringPage.body.users[0].completedChallenges, 10);
    assert.equal(empoweringPage.body.users[0].totalChallenges, 21);

    console.log('partner, coaching and empowering users E2E: PASS');
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
}

main().catch((error) => {
  console.error('partner users E2E: FAIL');
  console.error(error);
  process.exitCode = 1;
});
