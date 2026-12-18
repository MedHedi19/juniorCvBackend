const mockUserFind = jest.fn();
const mockPersonalityFind = jest.fn();
const mockUserProgressFind = jest.fn();
const mockUpskillingFind = jest.fn();
const mockVarkFind = jest.fn();
const mockFetchPlayInstallStats = jest.fn();
const mockFetchAppleAnalytics = jest.fn();

jest.mock('../../../src/models/user', () => ({
  find: (...args) => mockUserFind(...args),
}));

jest.mock('../../../src/models/personalityTest', () => ({
  find: (...args) => mockPersonalityFind(...args),
}));

jest.mock('../../../src/models/userProgress', () => ({
  find: (...args) => mockUserProgressFind(...args),
}));

jest.mock('../../../src/models/upskillingProgress', () => ({
  find: (...args) => mockUpskillingFind(...args),
}));

jest.mock('../../../src/models/varkTest', () => ({
  find: (...args) => mockVarkFind(...args),
}));

jest.mock('../../../src/services/googlePlayReports', () => ({
  fetchPlayInstallStats: (...args) => mockFetchPlayInstallStats(...args),
}));

jest.mock('../../../src/services/appleAnalytics', () => ({
  fetchAppleAnalytics: (...args) => mockFetchAppleAnalytics(...args),
}));

const { getAnalytics } = require('../../../src/controllers/analyticsController');

const chainableLean = (value) => ({
  select: jest.fn(() => ({
    lean: jest.fn().mockResolvedValue(value),
  })),
});

const createResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn((body) => body);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('analyticsController pro admin stats', () => {
  test('aggregates funnel, revenue, DISC/VARK, 2030 vs legacy catalog, and survives store API failures', async () => {
    const now = new Date();
    const recentDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

    mockUserFind.mockReturnValue(
      chainableLean([
        {
          _id: 'u1',
          createdAt: now,
          phone: '+21622000111',
          socialAuth: { googleId: 'g1' },
          hasGuideShown: true,
          domaine: 0,
          speciality: 17,
          domainCode: 'F01',
          specialtyId: 'F01-S018',
          catalogVersion: '2030',
          certificatePaid: true,
          empoweringPaid: true,
          certificateSentCount: 1,
        },
        {
          _id: 'u2',
          createdAt: recentDate,
          phone: 'facebook_12345',
          password: 'hash',
          socialAuth: { appleId: 'a1' },
          hasGuideShown: true,
          domaine: 1,
          speciality: 0,
          catalogVersion: null,
          certificatePaid: false,
          empoweringPaid: false,
          certificateSentCount: 0,
        },
      ])
    );

    mockPersonalityFind.mockReturnValue(
      chainableLean([
        { userId: 'u1', completed: true, dominantColor: 'R', completedAt: now, updatedAt: now },
        { userId: 'u2', completed: true, dominantColor: 'B', completedAt: recentDate, updatedAt: recentDate },
      ])
    );

    mockUserProgressFind.mockReturnValue(
      chainableLean([
        {
          userId: 'u1',
          updatedAt: now,
          quizProgress: Array.from({ length: 7 }, (_, i) => ({
            quizName: `Q${i + 1}`,
            completed: true,
          })),
        },
      ])
    );

    mockUpskillingFind.mockReturnValue(
      chainableLean([
        {
          userId: 'u1',
          startedAt: recentDate,
          updatedAt: now,
          completedAt: now,
          challenges: Array.from({ length: 21 }, (_, i) => ({
            day: i + 1,
            completed: true,
          })),
        },
      ])
    );

    mockVarkFind.mockReturnValue(
      chainableLean([
        { userId: 'u1', completed: true, dominantStyle: 'V', completedAt: now, updatedAt: now },
      ])
    );

    mockFetchPlayInstallStats.mockRejectedValue(new Error('GCS permission denied'));
    mockFetchAppleAnalytics.mockResolvedValue({
      configured: true,
      status: 'error',
      monthly: [],
      appId: null,
      error: 'The API key in use does not allow this request',
    });

    const res = createResponse();
    await getAnalytics({}, res);

    expect(res.status).not.toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        totalUsers: 2,
        signupsToday: 1,
        signupsLast7Days: 2,
        activeLearners30d: 2,
        googleLoginUsers: 1,
        appleLoginUsers: 1,
        emailPasswordUsers: 1,
        validPhoneUsers: 1,
        funnel: expect.objectContaining({
          registered: 2,
          guideCompleted: 2,
          discCompleted: 2,
          quiz7pStarted: 1,
          quiz7pCompleted: 1,
          challengesStarted: 1,
          challengesCompleted: 1,
          varkCompleted: 1,
          avgChallengeDays: 21,
        }),
        revenue: expect.objectContaining({
          certificatePaidCount: 1,
          empoweringPaidCount: 1,
          certificatesSentCount: 1,
          certificateRevenueDt: 49,
          empoweringRevenueDt: 69,
          totalRevenueDt: 118,
        }),
        distributions: expect.objectContaining({
          disc: { R: 1, J: 0, B: 1, V: 0 },
          vark: { V: 1, A: 0, R: 0, K: 0 },
          catalog: { catalog2030: 1, legacy: 1, unselected: 0 },
        }),
        googlePlay: expect.objectContaining({
          configured: true,
          error: 'GCS permission denied',
        }),
        apple: expect.objectContaining({
          status: 'error',
          error: 'The API key in use does not allow this request',
        }),
      })
    );
  });
});
