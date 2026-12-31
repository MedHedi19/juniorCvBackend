const nodemailer = require('nodemailer');

// Email configuration
const createTransporter = () => {
  // Create a direct SMTP transport
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.EMAIL_PORT || '587'),
    secure: (process.env.EMAIL_PORT || '587') === '465', // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
};

// Send password reset email
const sendPasswordResetEmail = async (email, resetPin, firstName) => {
  try {
    const transporter = createTransporter();

    // Email content
    const mailOptions = {
      from: `"JuniorsCV Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Code de réinitialisation - JuniorsCV',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #003B73; color: white; padding: 20px; text-align: center; }
            .content { padding: 30px 20px; background-color: #f9f9f9; }
            .pin-box { 
              background-color: #fff; 
              border: 3px solid #39C16C; 
              border-radius: 10px; 
              padding: 20px; 
              text-align: center; 
              margin: 20px 0;
            }
            .pin { 
              font-size: 36px; 
              font-weight: bold; 
              color: #003B73; 
              letter-spacing: 8px;
              font-family: monospace;
            }
            .footer { padding: 20px; text-align: center; font-size: 12px; color: #666; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>JuniorsCV</h1>
            </div>
            <div class="content">
              <h2>Bonjour ${firstName},</h2>
              <p>Vous avez demandé la réinitialisation de votre mot de passe pour votre compte JuniorsCV.</p>
              
              <div class="pin-box">
                <h3 style="margin: 0 0 10px 0; color: #003B73;">Votre code de réinitialisation :</h3>
                <div class="pin">${resetPin}</div>
                <p style="margin: 10px 0 0 0; font-size: 14px; color: #666;">
                  Entrez ce code dans l'application mobile
                </p>
              </div>
              
              <p><strong>Ce code expire dans 1 heure.</strong></p>
              <p>Si vous n'avez pas demandé cette réinitialisation, veuillez ignorer cet email.</p>
              <p><strong>Important :</strong> Ne partagez jamais ce code avec quelqu'un d'autre.</p>
            </div>
            <div class="footer">
              <p>© 2025 JuniorsCV. Tous droits réservés.</p>
              <p>Cet email a été envoyé automatiquement, merci de ne pas y répondre.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        Bonjour ${firstName},
        
        Vous avez demandé la réinitialisation de votre mot de passe pour votre compte JuniorsCV.
        
        VOTRE CODE DE RÉINITIALISATION : ${resetPin}
        
        Entrez ce code dans l'application mobile pour réinitialiser votre mot de passe.
        
        Ce code expire dans 1 heure.
        
        Si vous n'avez pas demandé cette réinitialisation, veuillez ignorer cet email.
        
        Important : Ne partagez jamais ce code avec quelqu'un d'autre.
        
        © 2025 JuniorsCV. Tous droits réservés.
      `,
    };

    // Send email
    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending password reset email:', error);
    throw new Error('Failed to send password reset email');
  }
};

// Send welcome email
const sendLegacyWelcomeEmail = async (email, firstName) => {
  try {
    // Validate inputs
    if (!email) {
      return { success: false, error: 'Missing recipient email address' };
    }

    if (!firstName) {
      firstName = 'User';
    }

    // Create email transport
    const transporter = createTransporter();

    const mailOptions = {
      from: `"JuniorsCV Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Bienvenue sur JuniorsCV !',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 0; }
            .header { background-color: #003B73; color: white; padding: 30px 20px; text-align: center; border-radius: 8px 8px 0 0; }
            .header h1 { margin: 0; font-size: 28px; }
            .logo { width: 120px; height: auto; margin-bottom: 15px; }
            .content { padding: 35px 25px; background-color: #f9f9f9; border-left: 1px solid #ddd; border-right: 1px solid #ddd; }
            .welcome-message { font-size: 18px; margin-bottom: 25px; color: #003B73; }
            .features { background-color: white; padding: 20px; border-radius: 8px; margin-bottom: 25px; border: 1px solid #eaeaea; }
            .features h3 { color: #003B73; margin-top: 0; }
            .features ul { padding-left: 20px; }
            .features li { margin-bottom: 10px; }
            .button { display: inline-block; background-color: #003B73; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; margin-top: 15px; }
            .footer { padding: 20px; text-align: center; font-size: 12px; color: #666; background-color: #f0f0f0; border-radius: 0 0 8px 8px; border: 1px solid #ddd; border-top: none; }
            .social { margin: 15px 0; }
            .social a { margin: 0 10px; text-decoration: none; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Bienvenue sur JuniorsCV !</h1>
            </div>
            <div class="content">
              <p class="welcome-message">Bonjour ${firstName},</p>
              <p>Nous sommes ravis de vous accueillir dans la communauté JuniorsCV ! Votre compte a été créé avec succès.</p>
              
              <div class="features">
                <h3>🚀 Avec JuniorsCV, vous pouvez maintenant :</h3>
                <ul>
                  <li><strong>Créer votre CV professionnel</strong> - Des modèles modernes adaptés à votre secteur d'activité</li>
                  <li><strong>Générer des lettres de motivation personnalisées</strong> - Impressionnez les recruteurs</li>
                  <li><strong>Passer des tests de personnalité</strong> - Découvrez vos forces et vos talents</li>
                  <li><strong>Accéder à des conseils de coaching</strong> - Préparez-vous pour vos entretiens</li>
                </ul>
              </div>
              
              <p>Notre mission est de vous aider à décrocher le job de vos rêves et à développer votre carrière professionnelle.</p>
              
              <p>Pour commencer, connectez-vous à votre compte et explorez toutes les fonctionnalités disponibles :</p>
              
              <div style="text-align: center;">
                <a href="https://juniorcv.com/login" class="button">Commencer maintenant</a>
              </div>
            </div>
            <div class="footer">
              <p>Si vous avez des questions, n'hésitez pas à nous contacter à <a href="mailto:support@juniorcv.com">support@juniorcv.com</a></p>
              <div class="social">
                <a href="https://facebook.com/juniorcv">Facebook</a> | 
                <a href="https://linkedin.com/company/juniorcv">LinkedIn</a> | 
                <a href="https://instagram.com/juniorcv">Instagram</a>
              </div>
              <p>© 2025 JuniorsCV. Tous droits réservés.</p>
            </div>
          </div>
        </body>
        </html>
      `,
    };

    // Send email
    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      code: error.code,
    };
  }
};

// Send social login welcome email
const sendLegacySocialWelcomeEmail = async (email, firstName, provider) => {
  try {
    const transporter = createTransporter();

    // Get provider information
    const providerInfo = {
      google: {
        name: 'Google',
        color: '#DB4437',
        icon: '🔍',
      },
      facebook: {
        name: 'Facebook',
        color: '#4267B2',
        icon: '👥',
      },
      linkedin: {
        name: 'LinkedIn',
        color: '#0077B5',
        icon: '💼',
      },
    };

    const { name: providerName, icon } = providerInfo[provider] || {
      name: 'Social Media',
      icon: '🌐',
    };

    const mailOptions = {
      from: `"JuniorsCV Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Bienvenue sur JuniorsCV !',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 0; }
            .header { background-color: #003B73; color: white; padding: 30px 20px; text-align: center; border-radius: 8px 8px 0 0; }
            .header h1 { margin: 0; font-size: 28px; }
            .logo { width: 120px; height: auto; margin-bottom: 15px; }
            .content { padding: 35px 25px; background-color: #f9f9f9; border-left: 1px solid #ddd; border-right: 1px solid #ddd; }
            .welcome-message { font-size: 18px; margin-bottom: 25px; color: #003B73; }
            .social-login-info { 
              background-color: #e8f4fc; 
              border-left: 4px solid #003B73; 
              padding: 15px; 
              margin-bottom: 25px;
              border-radius: 4px;
            }
            .features { background-color: white; padding: 20px; border-radius: 8px; margin-bottom: 25px; border: 1px solid #eaeaea; }
            .features h3 { color: #003B73; margin-top: 0; }
            .features ul { padding-left: 20px; }
            .features li { margin-bottom: 10px; }
            .button { display: inline-block; background-color: #003B73; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; margin-top: 15px; }
            .footer { padding: 20px; text-align: center; font-size: 12px; color: #666; background-color: #f0f0f0; border-radius: 0 0 8px 8px; border: 1px solid #ddd; border-top: none; }
            .social { margin: 15px 0; }
            .social a { margin: 0 10px; text-decoration: none; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Bienvenue sur JuniorsCV !</h1>
            </div>
            <div class="content">
              <p class="welcome-message">Bonjour ${firstName},</p>
              
              <div class="social-login-info">
                <p><strong>${icon} Vous vous êtes connecté(e) avec ${providerName}</strong></p>
                <p>Merci d'avoir choisi JuniorsCV ! Votre compte a été créé avec succès en utilisant votre compte ${providerName}.</p>
              </div>
              
              <p>Nous sommes ravis de vous accueillir dans la communauté JuniorsCV !</p>
              
              <div class="features">
                <h3>🚀 Avec JuniorsCV, vous pouvez maintenant :</h3>
                <ul>
                  <li><strong>Créer votre CV professionnel</strong> - Des modèles modernes adaptés à votre secteur d'activité</li>
                  <li><strong>Générer des lettres de motivation personnalisées</strong> - Impressionnez les recruteurs</li>
                  <li><strong>Passer des tests de personnalité</strong> - Découvrez vos forces et vos talents</li>
                  <li><strong>Accéder à des conseils de coaching</strong> - Préparez-vous pour vos entretiens</li>
                  <li><strong>Trouver des offres d'emploi</strong> - Adaptées à votre profil et vos compétences</li>
                </ul>
              </div>
              
              <p>Notre mission est de vous aider à décrocher le job de vos rêves et à développer votre carrière professionnelle.</p>
              
              <p>Pour commencer, explorez toutes les fonctionnalités disponibles :</p>
              
              <div style="text-align: center;">
                <a href="https://juniorcv.com/login" class="button">Commencer maintenant</a>
              </div>
            </div>
            <div class="footer">
              <p>Si vous avez des questions, n'hésitez pas à nous contacter à <a href="mailto:support@juniorcv.com">support@juniorcv.com</a></p>
              <div class="social">
                <a href="https://facebook.com/juniorcv">Facebook</a> | 
                <a href="https://linkedin.com/company/juniorcv">LinkedIn</a> | 
                <a href="https://instagram.com/juniorcv">Instagram</a>
              </div>
              <p>© 2025 JuniorsCV. Tous droits réservés.</p>
            </div>
          </div>
        </body>
        </html>
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

// Shared welcome email for normal signup and first-time social signup.
const sendWelcomeEmail = async (email, firstName) => {
  try {
    if (!email) return { success: false, error: 'Missing recipient email address' };

    const displayName = firstName || 'Boostifyer';
    const safeFirstName = escapeHtml(displayName);
    // Use our own domain instead of a third-party URL shortener (reduces spam risk)
    const appUrl = process.env.EMAIL_APP_URL || 'https://api.juniorscv.com/open-app';
    const safeAppUrl = escapeHtml(appUrl);
    // Only use a public HTTPS image URL. Do not attach local images: Gmail
    // displays CID attachments separately and may classify them as spam.
    const logoUrl = process.env.EMAIL_LOGO_URL;
    const logoHtml = logoUrl && /^https:\/\//i.test(logoUrl)
      ? `<img src="${escapeHtml(logoUrl)}" alt="Boostify Skills" width="82" height="82" style="display:block;width:82px;height:82px;border:0;border-radius:18px;margin:0 auto 10px;">`
      : '';
    const transporter = createTransporter();
    const mailOptions = {
      from: `Boostify Skills <${process.env.EMAIL_USER}>`,
      replyTo: process.env.EMAIL_REPLY_TO || process.env.EMAIL_USER,
      to: email,
      subject: 'Bienvenue chez Boostify Skills',
      text: [
        `Bonjour ${displayName},`,
        '',
        'Bienvenue dans la communauté des Boostifyers !',
        '',
        'Ton compte Boostify Skills a été créé avec succès.',
        'Prêt(e) à booster ton potentiel ?',
        '',
        `Ouvrir l'application : ${appUrl}`,
        '',
        "L'équipe Boostify Skills",
        'Learn. Play. Grow. Succeed.',
        '',
        'BOOSTIFY SKILLS © 2026',
        'Powered by Juniors CV | Passerelle des professionnels',
      ].join('\n'),
      html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Bienvenue chez Boostify Skills</title></head>
<body style="margin:0;padding:0;background:#f1f5f7;font-family:Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f7;padding:30px 10px;"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td align="center" style="padding:25px 20px 38px;background:#18b8b0;background:linear-gradient(135deg,#45cdb7 0%,#0878b5 100%);border-radius:0 0 50% 50% / 0 0 26px 26px;">${logoHtml}<div style="color:#ffffff;font-size:34px;font-weight:bold;line-height:1;">Boostify</div><div style="color:#ffffff;font-size:16px;font-weight:bold;letter-spacing:2px;">Skills</div></td></tr>
<tr><td style="padding:35px 30px 18px;color:#263746;text-align:center;"><h1 style="color:#087f91;font-size:25px;line-height:1.35;margin:0 0 20px;">Bienvenue dans la communauté<br>des Boostifyers, ${safeFirstName} !</h1><div style="color:#16aaa9;font-size:24px;letter-spacing:8px;margin:0 0 18px;">— • —</div><div style="width:48px;height:48px;line-height:48px;border-radius:50%;margin:0 auto 18px;background:#e5f8f4;color:#16a96e;font-size:27px;font-weight:bold;">✓</div><p style="font-size:16px;line-height:1.7;margin:0 0 18px;">Ton compte a été créé avec succès.</p><p style="font-size:16px;line-height:1.7;margin:0;">Prêt(e) à booster ton potentiel ?</p></td></tr>
<tr><td align="center" style="padding:10px 30px 35px;"><a href="${safeAppUrl}" style="background:#079b9d;color:#ffffff;text-decoration:none;padding:16px 35px;border-radius:8px;font-size:17px;font-weight:bold;display:inline-block;">LET'S BOOST YOUR SKILLS!</a></td></tr>
<tr><td style="padding:17px 30px 15px;background:#eefafa;text-align:center;border-radius:22px 22px 0 0;"><div style="font-size:28px;color:#079b9d;line-height:1;margin-bottom:5px;">👥</div><p style="font-size:18px;font-weight:bold;color:#078b91;margin:0 0 3px;">L'équipe Boostify Skills</p><div style="color:#16aaa9;font-size:18px;line-height:1;letter-spacing:6px;margin:0 0 3px;">— • —</div><p style="font-size:17px;font-weight:bold;color:#078b91;line-height:1.25;margin:0;">Learn. Play. Grow. Succeed.</p></td></tr>
<tr><td align="center" style="background:#075d82;padding:22px;color:#ffffff;"><p style="font-size:13px;margin:0 0 8px;font-weight:bold;">BOOSTIFY SKILLS © 2026</p><p style="font-size:12px;margin:0;color:#d9eeee;">Powered by Juniors CV | Passerelle des professionnels</p></td></tr>
</table></td></tr></table></body></html>`,
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    return { success: false, error: error.message, code: error.code };
  }
};

// Compatibility wrapper for any remaining callers.
const sendSocialWelcomeEmail = (email, firstName) => sendWelcomeEmail(email, firstName);

// Send a certificate email with PDF attachment
const sendCertificateEmail = async (email, firstName, pdfBuffer) => {
  try {
    const transporter = createTransporter();
    const mailOptions = {
      from: `"JuniorsCV Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Votre certificat JuniorsCV',
      html: `
          <p>Bonjour ${firstName},</p>
          <p>Félicitations pour avoir complété le parcours 7P. Veuillez trouver votre certificat en pièce jointe.</p>
          <p>Cordialement,<br/>L'équipe JuniorsCV</p>
        `,
      attachments: [
        {
          filename: 'JuniorsCV-Certificate.pdf',
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending certificate email:', error);
    return { success: false, error: error.message };
  }
};
const sendCertificateEmail_21 = async (email, firstName, pdfBuffer) => {
  try {
    const transporter = createTransporter();
    const mailOptions = {
      from: `"JuniorsCV Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Votre certificat JuniorsCV',
      html: `
          <p>Bonjour ${firstName},</p>
          <p>Félicitations pour avoir complété le "21 day challenge". Veuillez trouver votre certificat en pièce jointe.</p>
          <p>Cordialement,<br/>L'équipe JuniorsCV</p>
        `,
      attachments: [
        {
          filename: 'JuniorsCV-Certificate.pdf',
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending certificate email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send account deletion confirmation email
 * Required for Google Play compliance - allows users to delete account via web
 */
const sendAccountDeletionEmail = async (email, firstName, confirmationUrl) => {
  try {
    const transporter = createTransporter();

    const mailOptions = {
      from: `"Boostify Skills" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: '⚠️ Confirmation de suppression de compte - Boostify Skills',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 0; }
            .header { background-color: #dc3545; color: white; padding: 30px 20px; text-align: center; border-radius: 8px 8px 0 0; }
            .header h1 { margin: 0; font-size: 24px; }
            .content { padding: 35px 25px; background-color: #f9f9f9; border-left: 1px solid #ddd; border-right: 1px solid #ddd; }
            .warning-box { 
              background-color: #fff3cd; 
              border: 1px solid #ffc107; 
              padding: 20px; 
              border-radius: 8px; 
              margin: 20px 0;
            }
            .warning-box h3 { color: #856404; margin: 0 0 10px 0; }
            .warning-box ul { margin: 0; padding-left: 20px; color: #856404; }
            .warning-box li { margin-bottom: 5px; }
            .button-container { text-align: center; margin: 30px 0; }
            .button { 
              display: inline-block; 
              background-color: #dc3545; 
              color: white; 
              padding: 15px 35px; 
              text-decoration: none; 
              border-radius: 8px; 
              font-weight: bold;
              font-size: 16px;
            }
            .expire-note {
              background: #e3f2fd;
              border: 1px solid #2196f3;
              padding: 12px;
              border-radius: 8px;
              font-size: 14px;
              color: #1565c0;
              text-align: center;
            }
            .footer { 
              padding: 20px; 
              text-align: center; 
              font-size: 12px; 
              color: #666; 
              background-color: #f0f0f0; 
              border-radius: 0 0 8px 8px; 
              border: 1px solid #ddd; 
              border-top: none; 
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>⚠️ Suppression de compte</h1>
            </div>
            <div class="content">
              <p>Bonjour ${firstName},</p>
              <p>Vous avez demandé la suppression de votre compte Boostify Skills. Cette action est <strong>irréversible</strong>.</p>
              
              <div class="warning-box">
                <h3>🗑️ Les données suivantes seront supprimées :</h3>
                <ul>
                  <li>Votre profil et informations personnelles</li>
                  <li>Vos résultats de tests de personnalité</li>
                  <li>Votre progression et certificats</li>
                  <li>Toutes vos candidatures enregistrées</li>
                </ul>
              </div>
              
              <p><strong>Si vous souhaitez vraiment supprimer votre compte</strong>, cliquez sur le bouton ci-dessous :</p>
              
              <div class="button-container">
                <a href="${confirmationUrl}" class="button" style="color: white;">Confirmer la suppression</a>
              </div>
              
              <div class="expire-note">
                ⏰ Ce lien expire dans <strong>48 heures</strong>. Après cette date, vous devrez faire une nouvelle demande.
              </div>
              
              <p style="margin-top: 25px; color: #666; font-size: 14px;">
                Si vous n'avez pas demandé cette suppression, ignorez simplement cet email. Votre compte restera actif.
              </p>
            </div>
            <div class="footer">
              <p>Si vous avez des questions, contactez-nous à <a href="mailto:support@boostifyskills.com">support@boostifyskills.com</a></p>
              <p>© 2025 Boostify Skills. Tous droits réservés.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
Bonjour ${firstName},

Vous avez demandé la suppression de votre compte Boostify Skills. Cette action est IRRÉVERSIBLE.

Les données suivantes seront supprimées :
- Votre profil et informations personnelles
- Vos résultats de tests de personnalité
- Votre progression et certificats
- Toutes vos candidatures enregistrées

Pour confirmer la suppression, cliquez sur ce lien :
${confirmationUrl}

Ce lien expire dans 48 heures.

Si vous n'avez pas demandé cette suppression, ignorez cet email.

© 2025 Boostify Skills. Tous droits réservés.
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending account deletion email:', error);
    throw new Error('Failed to send account deletion email');
  }
};

module.exports = {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendSocialWelcomeEmail,
  sendCertificateEmail,
  sendCertificateEmail_21,
  sendAccountDeletionEmail,
};
