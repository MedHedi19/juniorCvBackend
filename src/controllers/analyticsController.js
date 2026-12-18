const User = require('../models/user');
const PersonalityTest = require('../models/personalityTest');
const UserProgress = require('../models/userProgress');
const UpskillingProgress = require('../models/upskillingProgress');
const VarkTest = require('../models/varkTest');
const { fetchPlayInstallStats } = require('../services/googlePlayReports');
const { fetchAppleAnalytics } = require('../services/appleAnalytics');

const CERTIFICATE_PRICE_DT = 49;
const EMPOWERING_PRICE_DT = 69;

function monthKey(date) {
  return new Date(date).toISOString().slice(0, 7);
}

function dayKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function hasValidPhone(phone) {
  if (!phone || typeof phone !== 'string') return false;
  const trimmed = phone.trim();
  if (!trimmed) return false;
  return !trimmed.startsWith('facebook_') && !trimmed.startsWith('linkedin_');
}

async function safePlayStats() {
  try {
    return await fetchPlayInstallStats();
  } catch (error) {
    return {
      configured: true,
      monthly: [],
      lastImportedAt: null,
      error: error.message,
    };
  }
}

async function safeAppleStats() {
  try {
    return await fetchAppleAnalytics();
  } catch (error) {
    return {
      configured: true,
      status: 'error',
      monthly: [],
      appId: null,
      error: error.message,
    };
  }
}

function buildRecentDaysWindow(now, daysCount = 30) {
  const days = [];
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let offset = daysCount - 1; offset >= 0; offset -= 1) {
    const d = new Date(base.getTime() - offset * 24 * 60 * 60 * 1000);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

async function getAnalytics(req, res) {
  try {
    const now = new Date();
    const todayStr = dayKey(now);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevMonthSameElapsedEnd = new Date(
      prevMonthStart.getTime() + (now.getTime() - currentMonthStart.getTime())
    );

    const [users, personalityTests, userProgresses, upskillingProgresses, varkTests, play, apple] =
      await Promise.all([
        User.find()
          .select(
            'createdAt updatedAt phone password socialAuth hasGuideShown domaine speciality domainCode specialtyId catalogVersion certificatePaid empoweringPaid certificateSentCount'
          )
          .lean(),
        PersonalityTest.find()
          .select('userId completed dominantColor completedAt updatedAt')
          .lean(),
        UserProgress.find().select('userId quizProgress updatedAt').lean(),
        UpskillingProgress.find()
          .select('userId challenges completedAt startedAt updatedAt')
          .lean(),
        VarkTest.find().select('userId completed dominantStyle completedAt updatedAt').lean(),
        safePlayStats(),
        safeAppleStats(),
      ]);

    const usersByMonth = new Map();
    const usersByDay = new Map();

    let signupsToday = 0;
    let signupsLast7Days = 0;
    let signupsLast30Days = 0;
    let currentMonthMtd = 0;
    let prevMonthMtd = 0;

    let googleLoginUsers = 0;
    let appleLoginUsers = 0;
    let facebookLoginUsers = 0;
    let linkedinLoginUsers = 0;
    let emailPasswordUsers = 0;
    let validPhoneUsers = 0;

    let guideCompletedUsers = 0;
    let certificatePaidCount = 0;
    let empoweringPaidCount = 0;
    let certificatesSentCount = 0;

    let catalog2030Users = 0;
    let catalogLegacyUsers = 0;
    let catalogUnselectedUsers = 0;

    const domainGroups = new Map();
    const specialtyGroups = new Map();

    for (const user of users) {
      const createdAt = user.createdAt ? new Date(user.createdAt) : null;
      if (createdAt && !Number.isNaN(createdAt.getTime())) {
        const m = monthKey(createdAt);
        const d = dayKey(createdAt);
        usersByMonth.set(m, (usersByMonth.get(m) || 0) + 1);
        usersByDay.set(d, (usersByDay.get(d) || 0) + 1);

        if (d === todayStr) signupsToday += 1;
        if (createdAt >= sevenDaysAgo) signupsLast7Days += 1;
        if (createdAt >= thirtyDaysAgo) signupsLast30Days += 1;
        if (createdAt >= currentMonthStart) currentMonthMtd += 1;
        if (createdAt >= prevMonthStart && createdAt <= prevMonthSameElapsedEnd) {
          prevMonthMtd += 1;
        }
      }

      if (user.socialAuth?.googleId) googleLoginUsers += 1;
      if (user.socialAuth?.appleId) appleLoginUsers += 1;
      if (user.socialAuth?.facebookId) facebookLoginUsers += 1;
      if (user.socialAuth?.linkedinId) linkedinLoginUsers += 1;
      if (user.password) emailPasswordUsers += 1;
      if (hasValidPhone(user.phone)) validPhoneUsers += 1;

      if (user.hasGuideShown) guideCompletedUsers += 1;
      if (user.certificatePaid) certificatePaidCount += 1;
      if (user.empoweringPaid) empoweringPaidCount += 1;
      certificatesSentCount += Number(user.certificateSentCount) || 0;

      const is2030 = user.catalogVersion === '2030' || Boolean(user.domainCode && user.specialtyId);
      const hasDomain = user.domaine !== null && user.domaine !== undefined;

      if (is2030) {
        catalog2030Users += 1;
      } else if (hasDomain) {
        catalogLegacyUsers += 1;
      } else {
        catalogUnselectedUsers += 1;
      }

      if (is2030 || hasDomain) {
        const dKey = is2030 ? `2030:${user.domainCode || user.domaine}` : `legacy:${user.domaine}`;
        const existingDomain = domainGroups.get(dKey) || {
          catalogVersion: is2030 ? '2030' : 'legacy',
          domaine: user.domaine ?? null,
          domainCode: user.domainCode || null,
          count: 0,
        };
        existingDomain.count += 1;
        domainGroups.set(dKey, existingDomain);

        if (user.specialtyId || (user.speciality !== null && user.speciality !== undefined)) {
          const sKey = is2030
            ? `2030:${user.domainCode || user.domaine}:${user.specialtyId || user.speciality}`
            : `legacy:${user.domaine}:${user.speciality}`;
          const existingSpec = specialtyGroups.get(sKey) || {
            catalogVersion: is2030 ? '2030' : 'legacy',
            domaine: user.domaine ?? null,
            speciality: user.speciality ?? null,
            domainCode: user.domainCode || null,
            specialtyId: user.specialtyId || null,
            count: 0,
          };
          existingSpec.count += 1;
          specialtyGroups.set(sKey, existingSpec);
        }
      }
    }

    const activeUserIds30d = new Set();

    const discCounts = { R: 0, J: 0, B: 0, V: 0 };
    const discByMonth = new Map();
    let discCompletedUsers = 0;

    for (const test of personalityTests) {
      if (test.updatedAt && new Date(test.updatedAt) >= thirtyDaysAgo && test.userId) {
        activeUserIds30d.add(String(test.userId));
      }
      if (test.completed) {
        discCompletedUsers += 1;
        if (
          test.dominantColor &&
          Object.prototype.hasOwnProperty.call(discCounts, test.dominantColor)
        ) {
          discCounts[test.dominantColor] += 1;
        }
        const dateRef = test.completedAt || test.updatedAt;
        if (dateRef) {
          const m = monthKey(dateRef);
          discByMonth.set(m, (discByMonth.get(m) || 0) + 1);
        }
      }
    }

    let quiz7pStartedUsers = 0;
    let quiz7pCompletedUsers = 0;

    for (const progress of userProgresses) {
      if (progress.updatedAt && new Date(progress.updatedAt) >= thirtyDaysAgo && progress.userId) {
        activeUserIds30d.add(String(progress.userId));
      }
      const list = Array.isArray(progress.quizProgress) ? progress.quizProgress : [];
      if (list.length > 0) {
        quiz7pStartedUsers += 1;
        const completedCount = list.filter((q) => q.completed).length;
        if (completedCount >= 7 || (list.length >= 7 && completedCount === list.length)) {
          quiz7pCompletedUsers += 1;
        }
      }
    }

    let challengesStartedUsers = 0;
    let challengesCompletedUsers = 0;
    let totalChallengeDaysDone = 0;
    const challengesByMonth = new Map();

    for (const up of upskillingProgresses) {
      if (up.updatedAt && new Date(up.updatedAt) >= thirtyDaysAgo && up.userId) {
        activeUserIds30d.add(String(up.userId));
      }
      challengesStartedUsers += 1;
      const doneDays = Array.isArray(up.challenges)
        ? up.challenges.filter((c) => c.completed).length
        : 0;
      totalChallengeDaysDone += doneDays;
      if (up.completedAt || doneDays >= 21) {
        challengesCompletedUsers += 1;
      }
      const startRef = up.startedAt || up.updatedAt;
      if (startRef) {
        const m = monthKey(startRef);
        challengesByMonth.set(m, (challengesByMonth.get(m) || 0) + 1);
      }
    }

    const varkCounts = { V: 0, A: 0, R: 0, K: 0 };
    let varkCompletedUsers = 0;

    for (const vark of varkTests) {
      if (vark.updatedAt && new Date(vark.updatedAt) >= thirtyDaysAgo && vark.userId) {
        activeUserIds30d.add(String(vark.userId));
      }
      if (vark.completed) {
        varkCompletedUsers += 1;
        if (
          vark.dominantStyle &&
          Object.prototype.hasOwnProperty.call(varkCounts, vark.dominantStyle)
        ) {
          varkCounts[vark.dominantStyle] += 1;
        }
      }
    }

    const dailySignups = buildRecentDaysWindow(now, 30).map((date) => ({
      date,
      registrations: usersByDay.get(date) || 0,
    }));

    const monthly = [
      ...new Set([
        ...usersByMonth.keys(),
        ...discByMonth.keys(),
        ...challengesByMonth.keys(),
        ...play.monthly.map((item) => item.month),
        ...apple.monthly.map((item) => item.month),
      ]),
    ]
      .sort()
      .map((month) => ({
        month,
        registeredUsers: usersByMonth.get(month) || 0,
        discCompleted: discByMonth.get(month) || 0,
        challengesStarted: challengesByMonth.get(month) || 0,
        installs: play.monthly.find((item) => item.month === month)?.installs || 0,
        uninstalls: play.monthly.find((item) => item.month === month)?.uninstalls || 0,
        appleInstalls: apple.monthly.find((item) => item.month === month)?.appleInstalls || 0,
        appleActiveUsers: apple.monthly.find((item) => item.month === month)?.appleActiveUsers || 0,
        appleSessions: apple.monthly.find((item) => item.month === month)?.appleSessions || 0,
      }));

    const latest = monthly.at(-1) || {};
    const previous = monthly.at(-2);
    const registeredGrowth = previous?.registeredUsers
      ? Math.round(
          ((latest.registeredUsers - previous.registeredUsers) / previous.registeredUsers) * 100
        )
      : null;
    const mtdGrowth = prevMonthMtd
      ? Math.round(((currentMonthMtd - prevMonthMtd) / prevMonthMtd) * 100)
      : null;

    const certificateRevenueDt = certificatePaidCount * CERTIFICATE_PRICE_DT;
    const empoweringRevenueDt = empoweringPaidCount * EMPOWERING_PRICE_DT;

    const topDomains = [...domainGroups.values()].sort((a, b) => b.count - a.count).slice(0, 10);
    const topSpecialties = [...specialtyGroups.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return res.json({
      totalUsers: users.length,
      signupsToday,
      signupsLast7Days,
      signupsLast30Days,
      currentMonthMtd,
      prevMonthMtd,
      mtdGrowth,
      activeLearners30d: activeUserIds30d.size,

      googleLoginUsers,
      appleLoginUsers,
      facebookLoginUsers,
      linkedinLoginUsers,
      emailPasswordUsers,
      validPhoneUsers,

      latestMonth: latest.month || null,
      latestMonthUsers: latest.registeredUsers || 0,
      registeredGrowth,
      appleActiveUsers: latest.appleActiveUsers || 0,
      appleSessions: latest.appleSessions || 0,

      funnel: {
        registered: users.length,
        guideCompleted: guideCompletedUsers,
        discCompleted: discCompletedUsers,
        quiz7pStarted: quiz7pStartedUsers,
        quiz7pCompleted: quiz7pCompletedUsers,
        challengesStarted: challengesStartedUsers,
        challengesCompleted: challengesCompletedUsers,
        varkCompleted: varkCompletedUsers,
        avgChallengeDays:
          challengesStartedUsers > 0
            ? Number((totalChallengeDaysDone / challengesStartedUsers).toFixed(1))
            : 0,
      },

      revenue: {
        certificatePaidCount,
        empoweringPaidCount,
        certificatesSentCount,
        certificatePriceDt: CERTIFICATE_PRICE_DT,
        empoweringPriceDt: EMPOWERING_PRICE_DT,
        certificateRevenueDt,
        empoweringRevenueDt,
        totalRevenueDt: certificateRevenueDt + empoweringRevenueDt,
      },

      distributions: {
        disc: discCounts,
        vark: varkCounts,
        catalog: {
          catalog2030: catalog2030Users,
          legacy: catalogLegacyUsers,
          unselected: catalogUnselectedUsers,
        },
      },

      topDomains,
      topSpecialties,
      dailySignups,
      monthly,
      googlePlay: {
        configured: play.configured,
        lastImportedAt: play.lastImportedAt,
        bucket: process.env.GOOGLE_PLAY_BUCKET || '',
        summary28d: play.summary28d || null,
        error: play.error || undefined,
      },
      apple,
    });
  } catch (error) {
    console.error('Analytics: Error fetching analytics:', error);
    return res.status(500).json({ message: 'Unable to load analytics', error: error.message });
  }
}

module.exports = { getAnalytics };
