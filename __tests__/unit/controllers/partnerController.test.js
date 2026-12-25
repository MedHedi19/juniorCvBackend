const mockUserFind = jest.fn();
const mockUserAggregate = jest.fn();
const mockUserFindById = jest.fn();
const mockPersonalityFind = jest.fn();
const mockPersonalityFindOne = jest.fn();
const mockUpskillingFind = jest.fn();
const mockVarkFind = jest.fn();
const mockUserProgressFind = jest.fn();

jest.mock('../../../src/models/user', () => ({
  find: (...args) => mockUserFind(...args),
  aggregate: (...args) => mockUserAggregate(...args),
  findById: (...args) => mockUserFindById(...args),
}));

jest.mock('../../../src/models/personalityTest', () => ({
  find: (...args) => mockPersonalityFind(...args),
  findOne: (...args) => mockPersonalityFindOne(...args),
}));

jest.mock('../../../src/models/upskillingProgress', () => ({
  find: (...args) => mockUpskillingFind(...args),
}));

jest.mock('../../../src/models/varkTest', () => ({
  find: (...args) => mockVarkFind(...args),
}));

jest.mock('../../../src/models/userProgress', () => ({
  find: (...args) => mockUserProgressFind(...args),
}));

const {
  getUsers,
  getUserById,
} = require('../../../src/controllers/partnerController');

const createResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn((body) => body);
  return res;
};

const chainableLean = (value) => ({
  sort: jest.fn(() => ({
    lean: jest.fn().mockResolvedValue(value),
  })),
  select: jest.fn(() => ({
    sort: jest.fn(() => ({
      lean: jest.fn().mockResolvedValue(value),
    })),
    lean: jest.fn().mockResolvedValue(value),
  })),
  lean: jest.fn().mockResolvedValue(value),
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('partnerController domain & catalogVersion exposure', () => {
  test('getUsers includes domainCode, specialtyId, and catalogVersion for both 2030 and legacy users', async () => {
    mockUserAggregate.mockReturnValue({
      allowDiskUse: jest.fn().mockResolvedValue([
        {
          metadata: [{ total: 2 }],
          users: [
        {
          _id: 'u-2030',
          firstName: 'Amina',
          lastName: 'Ben',
          email: 'amina@example.com',
          createdAt: new Date('2026-12-12'),
          domaine: 14,
          speciality: 0,
          domainCode: 'F15',
          specialtyId: 'F15-S001',
          catalogVersion: '2030',
          discProgression: 100,
          coachingProgression: 0,
          empoweringProgression: 0,
          varkProgression: 0,
          overallProgression: 25,
        },
        {
          _id: 'u-legacy',
          firstName: 'Youssef',
          lastName: 'Ali',
          email: 'youssef@example.com',
          createdAt: new Date('2026-06-01'),
          domaine: 1,
          speciality: 2,
          discProgression: 0,
          coachingProgression: 0,
          empoweringProgression: 0,
          varkProgression: 0,
          overallProgression: 0,
        },
          ],
        },
      ]),
    });

    const res = createResponse();
    await getUsers({}, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        total: 2,
        users: [
          expect.objectContaining({
            id: 'u-2030',
            domaine: 14,
            speciality: 0,
            domainCode: 'F15',
            specialtyId: 'F15-S001',
            catalogVersion: '2030',
          }),
          expect.objectContaining({
            id: 'u-legacy',
            domaine: 1,
            speciality: 2,
            domainCode: null,
            specialtyId: null,
            catalogVersion: null,
          }),
        ],
      })
    );
  });

  test('getUserById includes domainCode, specialtyId, and catalogVersion', async () => {
    mockUserFindById.mockReturnValue(
      chainableLean({
        _id: 'u-2030',
        firstName: 'Amina',
        lastName: 'Ben',
        email: 'amina@example.com',
        createdAt: new Date('2026-12-12'),
        updatedAt: new Date('2026-12-12'),
        domaine: 0,
        speciality: 0,
        domainCode: 'F01',
        specialtyId: 'F01-S001',
        catalogVersion: '2030',
      })
    );
    mockPersonalityFindOne.mockReturnValue(chainableLean(null));

    const res = createResponse();
    await getUserById({ params: { id: 'u-2030' } }, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({
          id: 'u-2030',
          domaine: 0,
          speciality: 0,
          domainCode: 'F01',
          specialtyId: 'F01-S001',
          catalogVersion: '2030',
        }),
      })
    );
  });
});

describe('partnerController DISC record consistency', () => {
  test('getUsers prioritizes a completed DISC record when duplicate records exist', async () => {
    mockUserAggregate.mockReturnValue({
      allowDiskUse: jest.fn().mockResolvedValue([{ metadata: [], users: [] }]),
    });

    const res = createResponse();
    await getUsers({}, res);

    const pipeline = mockUserAggregate.mock.calls[0][0];
    const personalityLookup = pipeline.find((stage) => stage.$lookup?.from === 'personalitytests');

    expect(personalityLookup.pipeline).toEqual([
      { $sort: { completed: -1, completedAt: -1, updatedAt: -1, _id: -1 } },
      { $limit: 1 },
    ]);
  });

  test('getUserById uses the same canonical DISC ordering', async () => {
    mockUserFindById.mockReturnValue(
      chainableLean({
        _id: 'u-1',
        firstName: 'Test',
        lastName: 'User',
        email: 'test@example.com',
        createdAt: new Date('2026-12-12'),
        updatedAt: new Date('2026-12-12'),
      })
    );
    mockPersonalityFindOne.mockReturnValue(chainableLean(null));

    const res = createResponse();
    await getUserById({ params: { id: 'u-1' } }, res);

    expect(mockPersonalityFindOne).toHaveBeenCalledWith({ userId: 'u-1' });
    const query = mockPersonalityFindOne.mock.results[0].value;
    expect(query.sort).toHaveBeenCalledWith({ completed: -1, completedAt: -1, updatedAt: -1, _id: -1 });
  });
});
