const User = require('../models/user');
const { fetchPlayInstallStats } = require('../services/googlePlayReports');
const { fetchAppleAnalytics } = require('../services/appleAnalytics');

function monthKey(date) {
  return new Date(date).toISOString().slice(0, 7);
}

async function getAnalytics(req, res) {
  try {
    const users = await User.find().select('createdAt socialAuth').lean();
    const usersByMonth = new Map();

    users.forEach((user) => {
      const month = monthKey(user.createdAt);
      usersByMonth.set(month, (usersByMonth.get(month) || 0) + 1);
    });

    const play = await fetchPlayInstallStats();
    const apple = await fetchAppleAnalytics();
    const monthly = [...new Set([
      ...usersByMonth.keys(),
      ...play.monthly.map((item) => item.month),
      ...apple.monthly.map((item) => item.month),
    ])]
      .sort()
      .map((month) => ({
        month,
        registeredUsers: usersByMonth.get(month) || 0,
        installs: play.monthly.find((item) => item.month === month)?.installs || 0,
        uninstalls: play.monthly.find((item) => item.month === month)?.uninstalls || 0,
        appleInstalls: apple.monthly.find((item) => item.month === month)?.appleInstalls || 0,
        appleActiveUsers: apple.monthly.find((item) => item.month === month)?.appleActiveUsers || 0,
        appleSessions: apple.monthly.find((item) => item.month === month)?.appleSessions || 0,
      }));

    const latest = monthly.at(-1) || {};
    const previous = monthly.at(-2);
    const registeredGrowth = previous?.registeredUsers
      ? Math.round(((latest.registeredUsers - previous.registeredUsers) / previous.registeredUsers) * 100)
      : null;

    return res.json({
      totalUsers: users.length,
      googleLoginUsers: users.filter((user) => user.socialAuth?.googleId).length,
      appleLoginUsers: users.filter((user) => user.socialAuth?.appleId).length,
      latestMonth: latest.month || null,
      latestMonthUsers: latest.registeredUsers || 0,
      registeredGrowth,
      appleActiveUsers: latest.appleActiveUsers || 0,
      appleSessions: latest.appleSessions || 0,
      monthly,
      googlePlay: {
        configured: play.configured,
        lastImportedAt: play.lastImportedAt,
        bucket: process.env.GOOGLE_PLAY_BUCKET || '',
      },
      apple,
    });
  } catch (error) {
    console.error('Analytics: Error fetching analytics:', error);
    return res.status(500).json({ message: 'Unable to load analytics', error: error.message });
  }
}

module.exports = { getAnalytics };
