const User = require('../models/user');
const { fetchPlayInstallStats } = require('../services/googlePlayReports');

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
    const monthly = [...new Set([
      ...usersByMonth.keys(),
      ...play.monthly.map((item) => item.month),
    ])]
      .sort()
      .map((month) => ({
        month,
        registeredUsers: usersByMonth.get(month) || 0,
        installs: play.monthly.find((item) => item.month === month)?.installs || 0,
        uninstalls: play.monthly.find((item) => item.month === month)?.uninstalls || 0,
      }));

    return res.json({
      totalUsers: users.length,
      googleLoginUsers: users.filter((user) => user.socialAuth?.googleId).length,
      appleLoginUsers: users.filter((user) => user.socialAuth?.appleId).length,
      monthly,
      googlePlay: {
        configured: play.configured,
        lastImportedAt: play.lastImportedAt,
        bucket: process.env.GOOGLE_PLAY_BUCKET || '',
      },
    });
  } catch (error) {
    console.error('Analytics: Error fetching analytics:', error);
    return res.status(500).json({ message: 'Unable to load analytics', error: error.message });
  }
}

module.exports = { getAnalytics };
