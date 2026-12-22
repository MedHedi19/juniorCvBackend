const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/partnerController');
const { getAnalytics } = require('../controllers/analyticsController');

router.get('/analytics', getAnalytics);

/**
 * @route   GET /partner/users
 * @desc    List all users with summary (personality, challenges, VARK)
 * @access  Public (partner dashboard - no auth required for now)
 */
router.get('/users', getUsers);
router.get('/coaching-users', getCoachingUsers);
router.get('/empowering-users', getEmpoweringUsers);

/**
 * @route   GET /partner/users/:id
 * @desc    Get full user details + personality test result
 * @access  Public (partner dashboard)
 */
router.get('/users/:id', getUserById);

router.get('/users/:id/payment', getUserPaymentStatus);
router.post('/users/:id/payment', updateUserPaymentStatus);
router.get('/users/:id/empowering-payment', getUserEmpoweringPaymentStatus);
router.post('/users/:id/empowering-payment', updateUserEmpoweringPaymentStatus);

/**
 * @route   GET /partner/users/:id/challenges
 * @desc    Get user's 21-day challenge progress
 * @access  Public (partner dashboard)
 */
router.get('/users/:id/challenges', getUserChallenges);

/**
 * @route   GET /partner/users/:id/quiz-progress
 * @desc    Get user's coaching quiz (7P) progress
 * @access  Public (partner dashboard)
 */
router.get('/users/:id/quiz-progress', getUserQuizProgress);

module.exports = router;
