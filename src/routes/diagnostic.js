// Diagnostic router for testing email functionality
const express = require('express');
const router = express.Router();
const { sendWelcomeEmail } = require('../utils/emailService');
const fs = require('fs');
const { GoogleAuth } = require('google-auth-library');

// Direct debug function that writes to a file
function debugToFile(message) {
  try {
    fs.appendFileSync('diagnostic.log', `[${new Date().toISOString()}] ${message}\n`);
  } catch (err) {
    console.error('Error writing to debug file:', err);
  }
}

// Route to check if emails can be sent
router.post('/test-email', async (req, res) => {
  const { email, firstName } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  try {
    debugToFile(`DIAGNOSTIC: test-email endpoint called for ${email}`);
    console.log(`DIAGNOSTIC: test-email endpoint called for ${email}`);

    // Try to send the email
    const result = await sendWelcomeEmail(email, firstName || 'Test User');

    // Log the result
    debugToFile(`DIAGNOSTIC: Email result - ${JSON.stringify(result)}`);
    console.log(`DIAGNOSTIC: Email result - ${JSON.stringify(result)}`);

    return res.status(200).json({
      message: result.success ? 'Email sent successfully' : 'Email sending failed',
      emailSent: result.success,
      details: result,
    });
  } catch (error) {
    debugToFile(`DIAGNOSTIC ERROR: ${error.message}`);
    debugToFile(`DIAGNOSTIC STACK: ${error.stack}`);
    console.error('DIAGNOSTIC ERROR:', error);

    return res.status(500).json({
      message: 'Error sending test email',
      error: error.message,
      stack: process.env.NODE_ENV === 'production' ? null : error.stack,
    });
  }
});

// Route to check environment variables
router.get('/env-check', (req, res) => {
  // Only return non-sensitive info
  const envInfo = {
    NODE_ENV: process.env.NODE_ENV || 'not set',
    EMAIL_USER: process.env.EMAIL_USER || 'not set',
    EMAIL_HOST: process.env.EMAIL_HOST || 'not set',
    EMAIL_PORT: process.env.EMAIL_PORT || 'not set',
    EMAIL_PASS_SET: process.env.EMAIL_PASS ? true : false,
    EMAIL_PASS_LENGTH: process.env.EMAIL_PASS ? process.env.EMAIL_PASS.length : 0,
  };

  debugToFile(`DIAGNOSTIC: env-check endpoint called, result: ${JSON.stringify(envInfo)}`);
  console.log('DIAGNOSTIC: env-check endpoint called');

  return res.status(200).json(envInfo);
});

// Route to check Google Play configuration
router.get('/google-play-check', async (req, res) => {
  const bucket = process.env.GOOGLE_PLAY_BUCKET;
  const credentialsSet = !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  let credentialsValid = false;
  let tokenValid = false;
  let clientEmail = null;
  let error = null;
  let bucketAccessTest = null;

  if (credentialsSet) {
    try {
      const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
      clientEmail = credentials.client_email || null;
      credentialsValid = !!(credentials.private_key && credentials.client_email);
      
      if (credentialsValid) {
        try {
          const auth = new GoogleAuth({
            credentials,
            scopes: ['https://www.googleapis.com/auth/devstorage.read_only'],
          });
          const client = await auth.getClient();
          const tokenResponse = await client.getAccessToken();
          const accessToken = typeof tokenResponse === 'string' ? tokenResponse : tokenResponse.token;
          tokenValid = !!accessToken;

          // Test actual bucket access
          if (tokenValid && bucket) {
            try {
              const testUrl = new URL(
                `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o?maxResults=1`
              );
              const testResponse = await fetch(testUrl, {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              bucketAccessTest = {
                success: testResponse.ok,
                status: testResponse.status,
                statusText: testResponse.statusText,
              };
            } catch (testError) {
              bucketAccessTest = {
                success: false,
                error: testError.message,
              };
            }
          }
        } catch (tokenError) {
          error = `Token generation failed: ${tokenError.message}`;
        }
      } else {
        error = 'Credentials missing private_key or client_email';
      }
    } catch (parseError) {
      error = `Invalid JSON in GOOGLE_SERVICE_ACCOUNT_JSON: ${parseError.message}`;
      credentialsValid = false;
    }
  }

  const checkResult = {
    bucket: bucket || 'not set',
    credentialsSet,
    credentialsValid,
    tokenValid,
    clientEmail,
    bucketAccessTest,
    error,
  };

  debugToFile(`DIAGNOSTIC: google-play-check result: ${JSON.stringify(checkResult)}`);
  console.log('DIAGNOSTIC: google-play-check endpoint called');

  return res.status(200).json(checkResult);
});

module.exports = router;
