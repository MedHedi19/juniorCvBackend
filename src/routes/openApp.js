const express = require('express');
const router = express.Router();

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.JuniorsCV.app';
const APP_STORE_URL = 'https://apps.apple.com/app/id6761494589';

// GET /open-app - Smart redirect to the right mobile store (replaces third-party URL shorteners)
router.get('/', (req, res) => {
  const ua = req.get('user-agent') || '';
  if (/android/i.test(ua)) return res.redirect(302, PLAY_STORE_URL);
  if (/iPhone|iPad|iPod/i.test(ua)) return res.redirect(302, APP_STORE_URL);

  return res.type('html').send(`<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Boostify Skills</title></head>
<body style="margin:0;padding:40px 20px;background:#f1f5f7;font-family:Arial,sans-serif;text-align:center;color:#263746;">
<div style="max-width:420px;margin:0 auto;background:#fff;padding:32px;border-radius:14px;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
<h1 style="color:#087f91;margin:0 0 12px;">Boostify Skills</h1>
<p style="margin:0 0 24px;line-height:1.5;">Télécharge ou ouvre l'application sur ton appareil :</p>
<a href="${PLAY_STORE_URL}" style="display:block;background:#079b9d;color:#fff;text-decoration:none;padding:14px 20px;border-radius:8px;font-weight:bold;margin-bottom:12px;">Google Play (Android)</a>
<a href="${APP_STORE_URL}" style="display:block;background:#075d82;color:#fff;text-decoration:none;padding:14px 20px;border-radius:8px;font-weight:bold;">App Store (iOS)</a>
</div></body></html>`);
});

module.exports = router;
