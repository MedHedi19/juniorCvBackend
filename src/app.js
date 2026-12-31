const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const errorHandler = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const dbConfig = require('./config/db');
const cors = require('cors');
const session = require('express-session');
const app = express();
const quizRoutes = require('./routes/quizRoutes');
const personalityRoutes = require('./routes/personalityRoutes');
const jobScrapingRoutes = require('./routes/jobScraping');
const jobApplicationRoutes = require('./routes/jobApplications');
const userDataDeletionRoutes = require('./routes/userDataDeletion');
const facebookDataDeletionRoutes = require('./routes/facebookDataDeletion');
const certification = require('./routes/certification');
const challengeRoutes = require('./routes/challenges');
const varkRoutes = require('./routes/varkRoutes');
const accountDeletionRoutes = require('./routes/accountDeletion');
const guideRoutes = require('./routes/guide');
const partnerRoutes = require('./routes/partnerRoutes');
const diagnosticRoutes = require('./routes/diagnostic');
const openAppRoutes = require('./routes/openApp');

// Initialize Passport
require('./config/passport')(app);

// CORS Configuration - More permissive for development
const corsOptions = {
  origin: true, // Allow all origins during development
  credentials: true,
  optionsSuccessStatus: 200,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};

// Middleware
app.use(cors(corsOptions));
app.use(bodyParser.json({ limit: '10mb' })); // Reduced limit since no file uploads
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));

// Public assets used by email clients, including the welcome-email logo.
app.use('/email-assets', express.static(path.join(__dirname, '../public'), { maxAge: '1d' }));

// Session middleware - required for Facebook data deletion API
app.use(
  session({
    secret: process.env.JWT_SECRET || 'your-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    },
  })
);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    auth: {
      googleAuth: !!process.env.GOOGLE_CLIENT_ID,
      appleAuth: !!(process.env.APPLE_CLIENT_ID || process.env.APPLE_BUNDLE_ID),
      facebookAuth: !!process.env.FACEBOOK_APP_ID,
      linkedinAuth: !!process.env.LINKEDIN_CLIENT_ID,
    },
    baseUrl: process.env.BASE_URL,
  });
});

// Facebook Data Deletion endpoint at root level
app.get('/fb-deletion', (req, res) => {
  res.status(200).json({
    url_confirmation: 'success',
    confirmation_code: process.env.FACEBOOK_CONFIRMATION_CODE || '1234567890',
  });
});

app.post('/fb-deletion', (req, res) => {
  res.status(200).json({
    url_confirmation: 'success',
    confirmation_code: process.env.FACEBOOK_CONFIRMATION_CODE || '1234567890',
  });
});

// Serve static files from public folder
app.use('/public', express.static(path.join(__dirname, 'public')));

// Database connection

// Database connection
dbConfig();

// Simple health check for UptimeRobot (no DB check for speed)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// Root route for health check
app.get('/', (req, res) => {
  res.status(200).json({
    message: 'Junior CV Backend API is running successfully!',
    version: '1.0.2',
    timestamp: new Date().toISOString(),
    endpoints: {
      auth: '/auth',
      profile: '/profile',
      quiz: '/quiz',
      personality: '/personality',
      jobs: '/jobs',
      applications: '/applications',
      certification: '/certification',
      challenges: '/challenges',
      accountDeletion: '/account-deletion',
      guide: '/guide',
    },
  });
});

// GET handler for browser access to delete-account endpoint
// Redirects to the public deletion request page (Google Play compliance)
app.get('/auth/delete-account', (req, res) => {
  res.redirect('/account-deletion');
});

// Routes
app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);
app.use('/quiz', quizRoutes);
app.use('/personality', personalityRoutes);
app.use('/jobs', jobScrapingRoutes);
app.use('/applications', jobApplicationRoutes);
app.use('/api/user', userDataDeletionRoutes);
app.use('/certification', certification);
app.use('/challenges', challengeRoutes);
app.use('/vark', varkRoutes);
app.use('/guide', guideRoutes);
app.use('/partner', partnerRoutes);
app.use('/diagnostic', diagnosticRoutes);
app.use('/open-app', openAppRoutes);

// Public Account Deletion Routes (Google Play Compliance)
// URL to declare: https://yourdomain.com/account-deletion
app.use('/account-deletion', accountDeletionRoutes);

// Facebook Data Deletion Endpoint - Required for Facebook App Compliance
// This is the dedicated endpoint we'll use in the Facebook Developer Console
app.use('/data-deletion', facebookDataDeletionRoutes);

// Error handling middleware
app.use(errorHandler);

module.exports = app;
