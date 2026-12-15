const mockFindById = jest.fn();
const mockFindByIdAndUpdate = jest.fn();

jest.mock('../../../src/models/user', () => ({
  findById: (...args) => mockFindById(...args),
  findByIdAndUpdate: (...args) => mockFindByIdAndUpdate(...args),
}));

const {
  getGuideStatus,
  getGuideProfile,
  updateGuideProfile,
} = require('../../../src/controllers/guideController');

const createResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn((body) => body);
  return res;
};

const createRequest = (body = {}) => ({
  user: { id: 'user-1' },
  body,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('guideController legacy and 2030 catalog support', () => {
  test('saves and returns 2030 catalog identifiers alongside numeric indices', async () => {
    const updatedUser = {
      domaine: 0,
      speciality: 0,
      domainCode: 'F01',
      specialtyId: 'F01-S001',
      catalogVersion: '2030',
      hasGuideShown: true,
    };
    const mockSelect = jest.fn().mockResolvedValue(updatedUser);
    mockFindByIdAndUpdate.mockReturnValue({ select: mockSelect });

    const res = createResponse();
    await updateGuideProfile(
      createRequest({
        domaine: 0,
        speciality: 0,
        domainCode: 'F01',
        specialtyId: 'F01-S001',
        catalogVersion: '2030',
        hasGuideShown: true,
      }),
      res
    );

    expect(mockFindByIdAndUpdate).toHaveBeenCalledWith(
      'user-1',
      {
        $set: {
          domaine: 0,
          speciality: 0,
          domainCode: 'F01',
          specialtyId: 'F01-S001',
          catalogVersion: '2030',
          hasGuideShown: true,
        },
      },
      { new: true, runValidators: true }
    );
    expect(res.json).toHaveBeenCalledWith({
      message: 'Profile updated',
      ...updatedUser,
    });
  });

  test('supports legacy numeric-only updates and clears stale 2030 fields', async () => {
    const updatedUser = {
      domaine: 1,
      speciality: 2,
      domainCode: null,
      specialtyId: null,
      catalogVersion: null,
      hasGuideShown: true,
    };
    const mockSelect = jest.fn().mockResolvedValue(updatedUser);
    mockFindByIdAndUpdate.mockReturnValue({ select: mockSelect });

    const res = createResponse();
    await updateGuideProfile(
      createRequest({
        domaine: 1,
        speciality: 2,
        hasGuideShown: true,
      }),
      res
    );

    expect(mockFindByIdAndUpdate).toHaveBeenCalledWith(
      'user-1',
      {
        $set: {
          domaine: 1,
          speciality: 2,
          domainCode: null,
          specialtyId: null,
          catalogVersion: null,
          hasGuideShown: true,
        },
      },
      { new: true, runValidators: true }
    );
    expect(res.json).toHaveBeenCalledWith({
      message: 'Profile updated',
      ...updatedUser,
    });
  });

  test('returns 400 when catalogVersion, domainCode, or specialtyId is invalid', async () => {
    const res1 = createResponse();
    await updateGuideProfile(createRequest({ catalogVersion: 'invalid' }), res1);
    expect(res1.status).toHaveBeenCalledWith(400);

    const res2 = createResponse();
    await updateGuideProfile(createRequest({ domainCode: '   ' }), res2);
    expect(res2.status).toHaveBeenCalledWith(400);

    const res3 = createResponse();
    await updateGuideProfile(createRequest({ specialtyId: 123 }), res3);
    expect(res3.status).toHaveBeenCalledWith(400);
  });

  test('getGuideProfile returns null defaults for legacy users without 2030 fields', async () => {
    const mockSelect = jest.fn().mockResolvedValue({
      domaine: 2,
      speciality: 4,
    });
    mockFindById.mockReturnValue({ select: mockSelect });

    const res = createResponse();
    await getGuideProfile(createRequest(), res);

    expect(res.json).toHaveBeenCalledWith({
      domaine: 2,
      speciality: 4,
      domainCode: null,
      specialtyId: null,
      catalogVersion: null,
    });
  });

  test('getGuideStatus returns 2030 fields and hasGuideShown', async () => {
    const mockSelect = jest.fn().mockResolvedValue({
      hasGuideShown: true,
      domaine: 14,
      speciality: 1,
      domainCode: 'F15',
      specialtyId: 'F15-S002',
      catalogVersion: '2030',
    });
    mockFindById.mockReturnValue({ select: mockSelect });

    const res = createResponse();
    await getGuideStatus(createRequest(), res);

    expect(res.json).toHaveBeenCalledWith({
      hasGuideShown: true,
      domaine: 14,
      speciality: 1,
      domainCode: 'F15',
      specialtyId: 'F15-S002',
      catalogVersion: '2030',
    });
  });
});
