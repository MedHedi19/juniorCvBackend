const { summarizePlay28Days } = require('../../../src/services/googlePlayReports');
const { summarizeApple28Days } = require('../../../src/services/appleAnalytics');

describe('store analytics 28-day summaries', () => {
  test('summarizePlay28Days computes 28-day totals and period-over-period % changes', () => {
    const days = [];
    for (let i = 0; i < 56; i += 1) {
      const date = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      const isRecent = i >= 28;
      days.push({
        date,
        installs: isRecent ? 10 : 5,
        uninstalls: 1,
        updates: isRecent ? 4 : 2,
        activeDevices: isRecent ? 305 : 123,
        impressions: isRecent ? 20 : 10,
        acquisitions: isRecent ? 13 : 5,
      });
    }

    const summary = summarizePlay28Days(days);
    expect(summary.daily).toHaveLength(28);
    expect(summary.impressions).toBe(560);
    expect(summary.impressionsChangePct).toBe(100);
    expect(summary.acquisitions).toBe(364);
    expect(summary.acquisitionsChangePct).toBe(160);
    expect(summary.activeDevices).toBe(305);
    expect(summary.activeDevicesChangePct).toBe(148);
    expect(summary.conversionRate).toBe(65);
  });

  test('summarizeApple28Days computes downloads, redownloads, impressions, page views, updates, and conversion rate', () => {
    const dailyMap = new Map();
    for (let i = 0; i < 56; i += 1) {
      const date = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      const isRecent = i >= 28;
      dailyMap.set(date, {
        date,
        firstTimeDownloads: isRecent ? 10 : 2,
        redownloads: isRecent ? 2 : 1,
        updates: isRecent ? 5 : 1,
        impressions: isRecent ? 50 : 20,
        productPageViews: isRecent ? 20 : 5,
        activeUsers: isRecent ? 15 : 5,
        sessions: isRecent ? 30 : 10,
      });
    }

    const summary = summarizeApple28Days(dailyMap);
    expect(summary.daily).toHaveLength(28);
    expect(summary.firstTimeDownloads).toBe(280);
    expect(summary.firstTimeDownloadsChangePct).toBe(400);
    expect(summary.redownloads).toBe(56);
    expect(summary.updates).toBe(140);
    expect(summary.impressions).toBe(1400);
    expect(summary.productPageViews).toBe(560);
    expect(summary.conversionRate).toBe(20);
  });
});
