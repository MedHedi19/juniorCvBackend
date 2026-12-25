const User = require('../models/user');

const GUIDE_SELECT_FIELDS =
  'hasGuideShown domaine speciality domainCode specialtyId catalogVersion guideSituation guideObjective guideChallenge guideTimeInvestment';

const formatGuideFields = (user) => ({
  domaine: user.domaine ?? null,
  speciality: user.speciality ?? null,
  domainCode: user.domainCode ?? null,
  specialtyId: user.specialtyId ?? null,
  catalogVersion: user.catalogVersion ?? null,
  guideSituation: user.guideSituation ?? null,
  guideObjective: user.guideObjective ?? null,
  guideChallenge: user.guideChallenge ?? null,
  guideTimeInvestment: user.guideTimeInvestment ?? null,
});

// GET /guide/status
// Returns hasGuideShown and guide selection fields for the authenticated user
const getGuideStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(GUIDE_SELECT_FIELDS);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({
      hasGuideShown: user.hasGuideShown,
      ...formatGuideFields(user),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /guide/profile
// Returns guide domain/specialty indices and 2030 catalog identifiers for the authenticated user
const getGuideProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(
      'domaine speciality domainCode specialtyId catalogVersion'
    );
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(formatGuideFields(user));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// PUT /guide/profile
// Update domaine/speciality indices and optional 2030 catalog identifiers
const updateGuideProfile = async (req, res) => {
  try {
    const {
      domaine, speciality, domainCode, specialtyId, catalogVersion, hasGuideShown,
      guideSituation, guideObjective, guideChallenge, guideTimeInvestment,
    } = req.body;
      req.body;
    const update = {};

    if (domaine !== undefined) {
      if (typeof domaine !== 'number' || domaine < 0 || !Number.isInteger(domaine)) {
        return res.status(400).json({ message: 'domaine must be a non-negative integer' });
      }
      update.domaine = domaine;
    }
    if (speciality !== undefined) {
      if (typeof speciality !== 'number' || speciality < 0 || !Number.isInteger(speciality)) {
        return res.status(400).json({ message: 'speciality must be a non-negative integer' });
      }
      update.speciality = speciality;
    }
    if (domainCode !== undefined) {
      if (domainCode !== null && (typeof domainCode !== 'string' || !domainCode.trim())) {
        return res.status(400).json({ message: 'domainCode must be a non-empty string' });
      }
      update.domainCode = domainCode === null ? null : domainCode.trim();
    }
    if (specialtyId !== undefined) {
      if (specialtyId !== null && (typeof specialtyId !== 'string' || !specialtyId.trim())) {
        return res.status(400).json({ message: 'specialtyId must be a non-empty string' });
      }
      update.specialtyId = specialtyId === null ? null : specialtyId.trim();
    }
    if (catalogVersion !== undefined) {
      if (
        catalogVersion !== null &&
        (typeof catalogVersion !== 'string' || !['legacy', '2030'].includes(catalogVersion.trim()))
      ) {
        return res
          .status(400)
          .json({ message: 'catalogVersion must be either "legacy" or "2030"' });
      }
      update.catalogVersion = catalogVersion === null ? null : catalogVersion.trim();
    }
    if (
      (domaine !== undefined || speciality !== undefined) &&
      domainCode === undefined &&
      specialtyId === undefined &&
      catalogVersion === undefined
    ) {
      // Clear 2030 metadata when a legacy client explicitly updates numeric indices only
      update.domainCode = null;
      update.specialtyId = null;
      update.catalogVersion = null;
    }
    if (hasGuideShown !== undefined) {
      if (typeof hasGuideShown !== 'boolean') {
        return res.status(400).json({ message: 'hasGuideShown must be a boolean' });
      }
      update.hasGuideShown = hasGuideShown;
    }
    const guideEnums = [
      ['guideSituation', ['student', 'graduate', 'career_change', 'junior', 'senior']],
      ['guideObjective', ['internship', 'job', 'soft_skills', 'career_change']],
      ['guideChallenge', ['self_knowledge', 'confidence', 'communication', 'interview']],
      ['guideTimeInvestment', ['10min', '30min', '1h']],
    ];
    for (const [field, allowed] of guideEnums) {
      const value = req.body[field];
      if (value !== undefined) {
        if (value !== null && !allowed.includes(value)) {
          return res.status(400).json({ message: `${field} has an invalid value` });
        }
        update[field] = value;
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: update },
      { new: true, runValidators: true }
    ).select(GUIDE_SELECT_FIELDS);

    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({
      message: 'Profile updated',
      ...formatGuideFields(user),
      hasGuideShown: user.hasGuideShown,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// PATCH /guide/shown
// Mark the guide as shown (one-time flag)
const markGuideShown = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { hasGuideShown: true } },
      { new: true }
    ).select('hasGuideShown');

    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'Guide marked as shown', hasGuideShown: user.hasGuideShown });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = { getGuideStatus, getGuideProfile, updateGuideProfile, markGuideShown };
