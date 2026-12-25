const User = require('../models/user');
const PersonalityTest = require('../models/personalityTest');
const UpskillingProgress = require('../models/upskillingProgress');
const UserProgress = require('../models/userProgress');

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * GET /partner/coaching-users
 * Returns the 7P coaching users with server-side search, filters and pagination.
 */
const getCoachingUsers = async (req, res) => {
  try {
    const page = parsePositiveInt(req.query?.page, 1);
    const limit = Math.min(parsePositiveInt(req.query?.limit, 12), 100);
    const search = String(req.query?.search || '').trim();
    const scope = ['all', 'validated', 'nonValidated'].includes(String(req.query?.scope))
      ? String(req.query.scope)
      : 'all';
    const numericQuery = (value, min, max) => {
      if (value === undefined || value === '') return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : null;
    };
    const ratingMin = numericQuery(req.query?.ratingMin, 0, 100);
    const ratingMax = numericQuery(req.query?.ratingMax, 0, 100);
    const completedMin = numericQuery(req.query?.completedMin, 0, 7);
    const completedMax = numericQuery(req.query?.completedMax, 0, 7);
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const userMatch = search ? {
      $or: [
        { firstName: { $regex: escapedSearch, $options: 'i' } },
        { lastName: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
        { $expr: { $regexMatch: { input: { $concat: ['$firstName', ' ', '$lastName'] }, regex: escapedSearch, options: 'i' } } },
      ],
    } : {};

    const pipeline = [
      { $match: userMatch },
      { $lookup: { from: 'userprogresses', localField: '_id', foreignField: 'userId', as: 'progressDocs' } },
      { $set: { progress: { $arrayElemAt: ['$progressDocs', 0] } } },
      { $set: { quizEntries: { $ifNull: ['$progress.quizProgress', []] }, totalQuizzes: 7 } },
      {
        $set: {
          completedQuizzes: { $size: { $filter: { input: '$quizEntries', as: 'quiz', cond: { $eq: ['$$quiz.completed', true] } } } },
          globalScore: { $round: [{ $ifNull: [{ $avg: '$quizEntries.percentage' }, 0] }, 0] },
        },
      },
    ];

    const computedMatch = {};
    if (ratingMin !== null) computedMatch.globalScore = { ...(computedMatch.globalScore || {}), $gte: ratingMin };
    if (ratingMax !== null) computedMatch.globalScore = { ...(computedMatch.globalScore || {}), $lte: ratingMax };
    if (completedMin !== null) computedMatch.completedQuizzes = { ...(computedMatch.completedQuizzes || {}), $gte: completedMin };
    if (completedMax !== null) computedMatch.completedQuizzes = { ...(computedMatch.completedQuizzes || {}), $lte: completedMax };
    const computedStages = Object.keys(computedMatch).length ? [{ $match: computedMatch }] : [];
    const scopeStages = scope === 'validated'
      ? [{ $match: { globalScore: { $gte: 85 } } }]
      : scope === 'nonValidated'
        ? [{ $match: { globalScore: { $lt: 85 } } }]
        : [];

    const [aggregation] = await User.aggregate([
      ...pipeline,
      {
        $facet: {
          summary: [
            ...computedStages,
            { $group: { _id: null, total: { $sum: 1 }, validated: { $sum: { $cond: [{ $gte: ['$globalScore', 85] }, 1, 0] } } } },
            { $set: { nonValidated: { $subtract: ['$total', '$validated'] } } },
            { $project: { _id: 0, total: 1, validated: 1, nonValidated: 1 } },
          ],
          users: [
            ...computedStages,
            ...scopeStages,
            { $sort: { createdAt: -1, _id: 1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            { $project: { firstName: 1, lastName: 1, email: 1, profilePhoto: 1, createdAt: 1, certificateSentCount: 1, certificatePaid: 1, payment: 1, completedQuizzes: 1, totalQuizzes: 1, globalScore: 1 } },
          ],
          filteredTotal: [...computedStages, ...scopeStages, { $count: 'total' }],
        },
      },
    ]).allowDiskUse(true);

    const summary = aggregation?.summary?.[0] || { total: 0, validated: 0, nonValidated: 0 };
    const total = aggregation?.filteredTotal?.[0]?.total || 0;
    const users = (aggregation?.users || []).map((user) => ({
      _id: user._id.toString(), firstName: user.firstName, lastName: user.lastName, email: user.email,
      profilePhoto: user.profilePhoto || null, createdAt: user.createdAt,
      certificateSentCount: user.certificateSentCount || 0, certificatePaid: user.certificatePaid === true,
      payment: user.payment || null, completedQuizzes: user.completedQuizzes || 0,
      totalQuizzes: user.totalQuizzes || 7, globalScore: user.globalScore || 0,
    }));

    return res.json({
      users,
      summary,
      pagination: { page, limit, total, totalPages: total ? Math.ceil(total / limit) : 0, hasNextPage: page * limit < total, hasPreviousPage: page > 1 },
      filters: { search, scope, ratingMin, ratingMax, completedMin, completedMax },
    });
  } catch (error) {
    console.error('Partner: Error fetching paginated coaching users:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/empowering-users
 * Returns 21-day challenge users with server-side search, progress filters and pagination.
 */
const getEmpoweringUsers = async (req, res) => {
  try {
    const page = parsePositiveInt(req.query?.page, 1);
    const limit = Math.min(parsePositiveInt(req.query?.limit, 12), 100);
    const search = String(req.query?.search || '').trim();
    const scope = ['all', 'certified', 'inProgress'].includes(String(req.query?.scope))
      ? String(req.query?.scope)
      : 'all';
    const numericQuery = (value, min = 0, max = 21) => {
      if (value === undefined || value === '') return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : null;
    };
    const completedMin = numericQuery(req.query?.completedMin);
    const completedMax = numericQuery(req.query?.completedMax);
    const coachingMin = numericQuery(req.query?.coachingMin, 0, 100);
    const coachingMax = numericQuery(req.query?.coachingMax, 0, 100);
    const normalizeDisc = (value) => ({
      R: 'R', RED: 'R', ROUGE: 'R',
      J: 'J', Y: 'J', YELLOW: 'J', JAUNE: 'J',
      V: 'V', G: 'V', GREEN: 'V', VERT: 'V',
      B: 'B', BLUE: 'B', BLEU: 'B',
    })[String(value || '').trim().toUpperCase()] || null;
    const discColor = normalizeDisc(req.query?.discColor);
    const discStatus = String(req.query?.discStatus || '').trim().toLowerCase();
    const paymentFilter = (value) => ['paid', 'unpaid'].includes(String(value)) ? String(value) : '';
    const certificatePaidFilter = paymentFilter(req.query?.certificatePaid);
    const empoweringPaidFilter = paymentFilter(req.query?.empoweringPaid);
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const userMatch = search ? {
      $or: [
        { firstName: { $regex: escapedSearch, $options: 'i' } },
        { lastName: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
        { $expr: { $regexMatch: { input: { $concat: ['$firstName', ' ', '$lastName'] }, regex: escapedSearch, options: 'i' } } },
      ],
    } : {};

    const pipeline = [
      { $match: userMatch },
      { $lookup: { from: 'upskillingprogresses', localField: '_id', foreignField: 'userId', as: 'progressDocs' } },
      { $lookup: { from: 'userprogresses', localField: '_id', foreignField: 'userId', as: 'coachingDocs' } },
      { $lookup: { from: 'personalitytests', localField: '_id', foreignField: 'userId', pipeline: [{ $sort: { completed: -1, completedAt: -1, updatedAt: -1, _id: -1 } }, { $limit: 1 }], as: 'personalityDocs' } },
      { $set: { progress: { $arrayElemAt: ['$progressDocs', 0] } } },
      { $set: { coaching: { $arrayElemAt: ['$coachingDocs', 0] }, personality: { $arrayElemAt: ['$personalityDocs', 0] } } },
      { $set: { challengeEntries: { $ifNull: ['$progress.challenges', []] }, totalChallenges: 21 } },
      { $set: { coachingEntries: { $ifNull: ['$coaching.quizProgress', []] } } },
      {
        $set: {
          completedChallenges: { $size: { $filter: { input: '$challengeEntries', as: 'challenge', cond: { $eq: ['$$challenge.completed', true] } } } },
          coachingScore: { $round: [{ $ifNull: [{ $avg: '$coachingEntries.percentage' }, 0] }, 0] },
          discCompleted: { $eq: [{ $ifNull: ['$personality.completed', false] }, true] },
          discResultValue: { $switch: { branches: [{ case: { $eq: ['$personality.dominantColor', 'G'] }, then: 'V' }, { case: { $eq: ['$personality.dominantColor', 'Y'] }, then: 'J' }], default: { $ifNull: ['$personality.dominantColor', null] } } },
        },
      },
    ];

    const computedMatch = {};
    if (completedMin !== null) computedMatch.completedChallenges = { ...(computedMatch.completedChallenges || {}), $gte: completedMin };
    if (completedMax !== null) computedMatch.completedChallenges = { ...(computedMatch.completedChallenges || {}), $lte: completedMax };
    if (coachingMin !== null) computedMatch.coachingScore = { ...(computedMatch.coachingScore || {}), $gte: coachingMin };
    if (coachingMax !== null) computedMatch.coachingScore = { ...(computedMatch.coachingScore || {}), $lte: coachingMax };
    if (discColor) computedMatch.discResultValue = discColor;
    if (discStatus === 'completed' || discStatus === 'not_completed') computedMatch.discCompleted = discStatus === 'completed';
    if (certificatePaidFilter) computedMatch.certificatePaid = certificatePaidFilter === 'paid';
    if (empoweringPaidFilter) computedMatch.empoweringPaid = empoweringPaidFilter === 'paid';
    const computedStages = Object.keys(computedMatch).length ? [{ $match: computedMatch }] : [];
    const scopeStages = scope === 'certified'
      ? [{ $match: { completedChallenges: { $gte: 21 } } }]
      : scope === 'inProgress'
        ? [{ $match: { completedChallenges: { $lt: 21 } } }]
        : [];

    const [aggregation] = await User.aggregate([
      ...pipeline,
      {
        $facet: {
          summary: [
            ...computedStages,
            { $group: { _id: null, total: { $sum: 1 }, certified: { $sum: { $cond: [{ $gte: ['$completedChallenges', 21] }, 1, 0] } }, certificatePaidCount: { $sum: { $cond: ['$certificatePaid', 1, 0] } }, empoweringPaidCount: { $sum: { $cond: ['$empoweringPaid', 1, 0] } } } },
            { $set: { inProgress: { $subtract: ['$total', '$certified'] } } },
            { $project: { _id: 0, total: 1, certified: 1, inProgress: 1, certificatePaidCount: 1, empoweringPaidCount: 1 } },
          ],
          users: [
            ...computedStages,
            ...scopeStages,
            { $sort: { createdAt: -1, _id: 1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            { $project: { firstName: 1, lastName: 1, email: 1, profilePhoto: 1, createdAt: 1, certificateSentCount: 1, certificatePaid: 1, empoweringPaid: 1, payment: 1, personality: 1, completedChallenges: 1, totalChallenges: 1, coachingScore: 1, discCompleted: 1, discResultValue: 1 } },
          ],
          filteredTotal: [...computedStages, ...scopeStages, { $count: 'total' }],
        },
      },
    ]).allowDiskUse(true);

    const summary = aggregation?.summary?.[0] || { total: 0, certified: 0, inProgress: 0, certificatePaidCount: 0, empoweringPaidCount: 0 };
    const total = aggregation?.filteredTotal?.[0]?.total || 0;
    const users = (aggregation?.users || []).map((user) => ({
      _id: user._id.toString(), firstName: user.firstName, lastName: user.lastName, email: user.email,
      profilePhoto: user.profilePhoto || null, createdAt: user.createdAt,
      certificateSentCount: user.certificateSentCount || 0, certificatePaid: user.certificatePaid === true,
      empoweringPaid: user.empoweringPaid === true, payment: user.payment || null,
      discColor: user.discCompleted ? (user.discResultValue || null) : null,
      discCompleted: user.discCompleted === true,
      coachingScore: user.coachingScore || 0,
      completedChallenges: user.completedChallenges || 0, totalChallenges: user.totalChallenges || 21,
    }));

    return res.json({
      users,
      summary,
      pagination: { page, limit, total, totalPages: total ? Math.ceil(total / limit) : 0, hasNextPage: page * limit < total, hasPreviousPage: page > 1 },
      filters: { search, scope, completedMin, completedMax, coachingMin, coachingMax, discColor, discStatus, certificatePaid: certificatePaidFilter, empoweringPaid: empoweringPaidFilter },
    });
  } catch (error) {
    console.error('Partner: Error fetching paginated empowering users:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users
 * Returns a paginated, filtered list of users for the partner dashboard.
 *
 * Pagination and filtering are intentionally performed in MongoDB. The old
 * implementation loaded every user and every progress document into Node.js,
 * which becomes increasingly expensive as the platform grows.
 */
const getUsers = async (req, res) => {
  try {
    const toPositiveInt = (value, fallback) => {
      const parsed = Number.parseInt(value, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };

    const page = toPositiveInt(req.query?.page, 1);
    const limit = Math.min(toPositiveInt(req.query?.limit, 25), 100);
    const search = String(req.query?.search || '').trim();
    const name = String(req.query?.name || '').trim();
    const email = String(req.query?.email || '').trim();
    const normalizeDisc = (value) => ({
      R: 'R', RED: 'R', ROUGE: 'R',
      J: 'J', Y: 'J', YELLOW: 'J', JAUNE: 'J',
      V: 'V', G: 'V', GREEN: 'V', VERT: 'V',
      B: 'B', BLUE: 'B', BLEU: 'B',
    })[String(value || '').trim().toUpperCase()] || String(value || '').trim().toUpperCase();
    const discResult = normalizeDisc(req.query?.discResult);
    const discColor = normalizeDisc(req.query?.discColor);
    const discStatus = String(req.query?.discStatus || '').trim().toLowerCase();

    const range = (value, fallback) => {
      if (value === undefined || value === '') return fallback;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : fallback;
    };

    const minProgression = range(req.query?.minProgression, null);
    const maxProgression = range(req.query?.maxProgression, null);
    const minCoachingProgression = range(req.query?.minCoachingProgression, null);
    const maxCoachingProgression = range(req.query?.maxCoachingProgression, null);
    const minEmpoweringProgression = range(req.query?.minEmpoweringProgression, null);
    const maxEmpoweringProgression = range(req.query?.maxEmpoweringProgression, null);

    const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = (value) => new RegExp(escapeRegex(value), 'i');
    const userMatch = {};

    if (search) {
      const searchRegex = regex(search);
      userMatch.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
        { $expr: { $regexMatch: { input: { $concat: ['$firstName', ' ', '$lastName'] }, regex: escapeRegex(search), options: 'i' } } },
      ];
    }
    if (name) {
      userMatch.$and = [...(userMatch.$and || []), { $or: [{ firstName: regex(name) }, { lastName: regex(name) }] }];
    }
    if (email) userMatch.email = regex(email);

    const pipeline = [
      { $match: userMatch },
      {
        $lookup: {
          from: 'personalitytests',
          localField: '_id',
          foreignField: 'userId',
          // A legacy data issue can leave more than one DISC document for a
          // user. Always select the same canonical result as getUserById:
          // completed results first, then the most recently updated result.
          pipeline: [
            { $sort: { completed: -1, completedAt: -1, updatedAt: -1, _id: -1 } },
            { $limit: 1 },
          ],
          as: 'personalityDocs',
        },
      },
      {
        $lookup: {
          from: 'upskillingprogresses',
          localField: '_id',
          foreignField: 'userId',
          as: 'empoweringDocs',
        },
      },
      {
        $lookup: {
          from: 'userprogresses',
          localField: '_id',
          foreignField: 'userId',
          as: 'coachingDocs',
        },
      },
      {
        $lookup: {
          from: 'varktests',
          localField: '_id',
          foreignField: 'userId',
          as: 'varkDocs',
        },
      },
      {
        $set: {
          personality: { $arrayElemAt: ['$personalityDocs', 0] },
          empowering: { $arrayElemAt: ['$empoweringDocs', 0] },
          coaching: { $arrayElemAt: ['$coachingDocs', 0] },
          vark: { $arrayElemAt: ['$varkDocs', 0] },
        },
      },
      {
        $set: {
          discCompleted: {
            $eq: [{ $ifNull: ['$personality.completed', false] }, true],
          },
          discResultValue: {
            $switch: {
              branches: [
                { case: { $eq: ['$personality.dominantColor', 'G'] }, then: 'V' },
                { case: { $eq: ['$personality.dominantColor', 'Y'] }, then: 'J' },
              ],
              default: { $ifNull: ['$personality.dominantColor', null] },
            },
          },
          coachingEntries: { $ifNull: ['$coaching.quizProgress', []] },
          empoweringEntries: { $ifNull: ['$empowering.challenges', []] },
        },
      },
      {
        $set: {
          coachingCompleted: {
            $size: { $filter: { input: '$coachingEntries', as: 'item', cond: { $eq: ['$$item.completed', true] } } },
          },
          empoweringCompleted: {
            $size: { $filter: { input: '$empoweringEntries', as: 'item', cond: { $eq: ['$$item.completed', true] } } },
          },
        },
      },
      {
        $set: {
          discProgression: { $cond: ['$discCompleted', 100, 0] },
          coachingProgression: { $round: [{ $multiply: [{ $divide: ['$coachingCompleted', 7] }, 100] }, 0] },
          empoweringProgression: { $round: [{ $multiply: [{ $divide: ['$empoweringCompleted', 21] }, 100] }, 0] },
          varkProgression: { $cond: [{ $eq: ['$vark.completed', true] }, 100, 0] },
        },
      },
      {
        $set: {
          overallProgression: {
            $round: [
              { $divide: [{ $add: ['$discProgression', '$coachingProgression', '$empoweringProgression', '$varkProgression'] }, 4] },
              0,
            ],
          },
        },
      },
    ];

    const computedMatch = {};
    if (discResult) computedMatch.discResultValue = discResult;
    if (discColor) computedMatch.discResultValue = discColor;
    if (discStatus === 'completed' || discStatus === 'not_completed') {
      computedMatch.discCompleted = discStatus === 'completed';
    }
    if (minProgression !== null || maxProgression !== null) {
      computedMatch.overallProgression = {};
      if (minProgression !== null) computedMatch.overallProgression.$gte = minProgression;
      if (maxProgression !== null) computedMatch.overallProgression.$lte = maxProgression;
    }
    if (minCoachingProgression !== null || maxCoachingProgression !== null) {
      computedMatch.coachingProgression = {};
      if (minCoachingProgression !== null) computedMatch.coachingProgression.$gte = minCoachingProgression;
      if (maxCoachingProgression !== null) computedMatch.coachingProgression.$lte = maxCoachingProgression;
    }
    if (minEmpoweringProgression !== null || maxEmpoweringProgression !== null) {
      computedMatch.empoweringProgression = {};
      if (minEmpoweringProgression !== null) computedMatch.empoweringProgression.$gte = minEmpoweringProgression;
      if (maxEmpoweringProgression !== null) computedMatch.empoweringProgression.$lte = maxEmpoweringProgression;
    }
    if (Object.keys(computedMatch).length > 0) pipeline.push({ $match: computedMatch });

    pipeline.push({
      $facet: {
        metadata: [{ $count: 'total' }],
        users: [
          { $sort: { createdAt: -1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              firstName: 1,
              lastName: 1,
              email: 1,
              phone: 1,
              profilePhoto: 1,
              createdAt: 1,
              certificateSentCount: 1,
              certificatePaid: 1,
              empoweringPaid: 1,
              domaine: 1,
              speciality: 1,
              domainCode: 1,
              specialtyId: 1,
              catalogVersion: 1,
              personality: 1,
              empowering: 1,
              vark: 1,
              payment: 1,
              discCompleted: 1,
              discResultValue: 1,
              discProgression: 1,
              coachingCompleted: 1,
              empoweringCompleted: 1,
              coachingProgression: 1,
              empoweringProgression: 1,
              varkProgression: 1,
              overallProgression: 1,
            },
          },
        ],
      },
    });

    const [aggregation] = await User.aggregate(pipeline).allowDiskUse(true);
    const total = aggregation?.metadata?.[0]?.total || 0;
    const result = (aggregation?.users || []).map((user) => ({
      id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone || null,
      profilePhoto: user.profilePhoto || null,
      joinDate: user.createdAt,
      certificates: user.certificateSentCount || 0,
      certificatePaid: user.certificatePaid === true,
      empoweringPaid: user.empoweringPaid === true,
      domaine: user.domaine,
      speciality: user.speciality,
      domainCode: user.domainCode || null,
      specialtyId: user.specialtyId || null,
      catalogVersion: user.catalogVersion || null,
      personality: user.personality
        ? { dominantColor: user.personality.dominantColor, completed: user.personality.completed }
        : null,
      challenges: {
        completed: user.empoweringCompleted || 0,
        total: 21,
        personalityColor: user.empowering?.personalityColor || null,
        initialized: !!user.empowering,
        progression: user.empoweringProgression || 0,
      },
      quiz7p: {
        completed: user.coachingCompleted || 0,
        total: 7,
        started: !!user.coaching,
        progression: user.coachingProgression || 0,
      },
      vark: user.vark
        ? {
            dominantStyle: user.vark.dominantStyle,
            completed: user.vark.completed,
            styleCounts: user.vark.styleCounts,
            progression: user.varkProgression || 0,
          }
        : null,
      subscriptionType: user.payment?.subscriptionType || 'free',
      subscriptionStatus: user.payment?.subscriptionStatus || 'active',
      totalSpent: user.payment?.totalSpent || 0,
      progression: {
        disc: user.discProgression || 0,
        coaching7p: user.coachingProgression || 0,
        empowering21d: user.empoweringProgression || 0,
        vark: user.varkProgression || 0,
        overall: user.overallProgression || 0,
      },
    }));

    return res.json({
      users: result,
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
      filters: {
        search,
        name,
        email,
        discResult,
        discColor,
        discStatus,
        minProgression,
        maxProgression,
      },
    });
  } catch (error) {
    console.error('Partner: Error fetching users:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users/:id
 * Returns full user details + personality test result.
 */
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id)
      .select('-password -refreshToken -resetPasswordToken -deletionToken')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const personalityTest = await PersonalityTest.findOne({ userId: id })
      .sort({ completed: -1, completedAt: -1, updatedAt: -1, _id: -1 })
      .lean();

    return res.json({
      user: {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone || null,
        profilePhoto: user.profilePhoto || null,
        joinDate: user.createdAt,
        updatedAt: user.updatedAt,
        certificates: user.certificateSentCount || 0,
        certificateReference: user.certificateReference || null,
        certificatePaid: user.certificatePaid === true,
        certificatePaidAt: user.certificatePaidAt || null,
        certificatePaidNote: user.certificatePaidNote || null,
        empoweringPaid: user.empoweringPaid === true,
        empoweringPaidAt: user.empoweringPaidAt || null,
        empoweringPaidNote: user.empoweringPaidNote || null,
        domaine: user.domaine,
        speciality: user.speciality,
        domainCode: user.domainCode || null,
        specialtyId: user.specialtyId || null,
        catalogVersion: user.catalogVersion || null,
        socialAuth: {
          google: !!user.socialAuth?.googleId,
          facebook: !!user.socialAuth?.facebookId,
          linkedin: !!user.socialAuth?.linkedinId,
          apple: !!user.socialAuth?.appleId,
        },
        hasPassword: !!user.password,
      },
      personalityTest: personalityTest
        ? {
            completed: personalityTest.completed,
            dominantColor: personalityTest.dominantColor,
            colorCounts: personalityTest.colorCounts,
            completedAt: personalityTest.completedAt,
            answers: personalityTest.answers,
          }
        : null,
    });
  } catch (error) {
    console.error('Partner: Error fetching user by id:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users/:id/payment
 * Returns the certificate payment status for a partner dashboard user.
 */
const getUserPaymentStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('certificatePaid certificatePaidAt certificatePaidNote')
      .lean();

    if (!user) return res.status(404).json({ message: 'User not found' });

    return res.json({
      certificatePaid: user.certificatePaid === true,
      certificatePaidAt: user.certificatePaidAt || null,
      certificatePaidNote: user.certificatePaidNote || null,
    });
  } catch (error) {
    console.error('Partner: Error fetching payment status:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * POST /partner/users/:id/payment
 * Sets the certificate payment status from the partner dashboard.
 */
const updateUserPaymentStatus = async (req, res) => {
  try {
    const { paid, note } = req.body || {};
    if (typeof paid !== 'boolean') {
      return res.status(400).json({ message: '`paid` must be a boolean' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.certificatePaid = paid;
    user.certificatePaidAt = paid ? new Date() : null;
    if (note !== undefined) user.certificatePaidNote = note;
    await user.save();

    return res.json({
      success: true,
      certificatePaid: user.certificatePaid,
      certificatePaidAt: user.certificatePaidAt,
      certificatePaidNote: user.certificatePaidNote || null,
    });
  } catch (error) {
    console.error('Partner: Error updating payment status:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users/:id/empowering-payment
 * Returns the Empowering Challenge payment status for a partner dashboard user.
 */
const getUserEmpoweringPaymentStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('empoweringPaid empoweringPaidAt empoweringPaidNote')
      .lean();

    if (!user) return res.status(404).json({ message: 'User not found' });

    return res.json({
      empoweringPaid: user.empoweringPaid === true,
      empoweringPaidAt: user.empoweringPaidAt || null,
      empoweringPaidNote: user.empoweringPaidNote || null,
    });
  } catch (error) {
    console.error('Partner: Error fetching empowering payment status:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * POST /partner/users/:id/empowering-payment
 * Sets the Empowering Challenge payment status from the partner dashboard.
 */
const updateUserEmpoweringPaymentStatus = async (req, res) => {
  try {
    const { paid, note } = req.body || {};
    if (typeof paid !== 'boolean') {
      return res.status(400).json({ message: '`paid` must be a boolean' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.empoweringPaid = paid;
    user.empoweringPaidAt = paid ? new Date() : null;
    if (note !== undefined) user.empoweringPaidNote = note;
    await user.save();

    return res.json({
      success: true,
      empoweringPaid: user.empoweringPaid,
      empoweringPaidAt: user.empoweringPaidAt,
      empoweringPaidNote: user.empoweringPaidNote || null,
    });
  } catch (error) {
    console.error('Partner: Error updating empowering payment status:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users/:id/challenges
 * Returns 21-day challenge progress for a specific user.
 */
const getUserChallenges = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select('firstName lastName email profilePhoto').lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const upskillingProgress = await UpskillingProgress.findOne({ userId: id }).lean();

    if (!upskillingProgress) {
      return res.json({
        user: {
          id: user._id.toString(),
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          profilePhoto: user.profilePhoto || null,
        },
        initialized: false,
        challenges: [],
        summary: {
          completed: 0,
          total: 21,
          percentage: 0,
          personalityColor: null,
          currentStreak: 0,
          startedAt: null,
          completedAt: null,
        },
      });
    }

    // Build all 21 days with status
    const challengeMap = {};
    upskillingProgress.challenges.forEach((c) => {
      challengeMap[c.day] = c;
    });

    const allChallenges = [];
    for (let day = 1; day <= 21; day++) {
      const c = challengeMap[day];
      allChallenges.push({
        day,
        completed: c ? c.completed : false,
        completedAt: c ? c.completedAt || null : null,
        notes: c ? c.notes || '' : '',
        submission: c && c.submission ? c.submission : null,
      });
    }

    const completedCount = allChallenges.filter((c) => c.completed).length;

    return res.json({
      user: {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        profilePhoto: user.profilePhoto || null,
      },
      initialized: true,
      challenges: allChallenges,
      summary: {
        completed: completedCount,
        total: 21,
        percentage: Math.round((completedCount / 21) * 100),
        personalityColor: upskillingProgress.personalityColor,
        currentStreak: upskillingProgress.currentStreak || 0,
        startedAt: upskillingProgress.startedAt || null,
        completedAt: upskillingProgress.completedAt || null,
      },
    });
  } catch (error) {
    console.error('Partner: Error fetching user challenges:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * GET /partner/users/:id/quiz-progress
 * Returns the user's coaching quiz (7P) progress from UserProgress model.
 */
const getUserQuizProgress = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select('firstName lastName email profilePhoto payment').lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userProgress = await UserProgress.findOne({ userId: id }).lean();

    if (!userProgress) {
      return res.json({
        user: {
          id: user._id.toString(),
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          profilePhoto: user.profilePhoto || null,
          subscriptionType: user.payment?.subscriptionType || 'Gratuit',
        },
        quizProgress: [],
        currentQuizIndex: 0,
        updatedAt: null,
      });
    }

    return res.json({
      user: {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        profilePhoto: user.profilePhoto || null,
        subscriptionType: user.payment?.subscriptionType || 'Gratuit',
      },
      quizProgress: userProgress.quizProgress || [],
      currentQuizIndex: userProgress.currentQuizIndex || 0,
      updatedAt: userProgress.updatedAt || null,
    });
  } catch (error) {
    console.error('Partner: Error fetching user quiz progress:', error);
    return res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  getUsers,
  getCoachingUsers,
  getEmpoweringUsers,
  getUserById,
  getUserPaymentStatus,
  updateUserPaymentStatus,
  getUserEmpoweringPaymentStatus,
  updateUserEmpoweringPaymentStatus,
  getUserChallenges,
  getUserQuizProgress,
};
