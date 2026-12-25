const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: false, // Made optional for social auth users
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: function (v) {
          // Hardened regex against ReDoS attacks (RFC 5322 approximation without catastrophic backtracking)
          return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
            v
          );
        },
        message: (props) => `${props.value} is not a valid email address!`,
      },
    },
    password: {
      type: String,
      minlength: [8, 'Password must be at least 8 characters long'],
    },
    socialAuth: {
      googleId: {
        type: String,
      },
      appleId: {
        type: String,
      },
      facebookId: {
        type: String,
      },
      linkedinId: {
        type: String,
      },
    },
    profilePhoto: {
      type: String,
    },
    resetPasswordToken: {
      type: String,
    },
    resetPasswordExpires: {
      type: Date,
    },
    deletionToken: {
      type: String,
    },
    deletionTokenExpires: {
      type: Date,
    },
    refreshToken: {
      type: String,
    },
    domaine: {
      type: Number,
      default: null,
    },
    speciality: {
      type: Number,
      default: null,
    },
    domainCode: {
      type: String,
      default: null,
    },
    specialtyId: {
      type: String,
      default: null,
    },
    catalogVersion: {
      type: String,
      default: null,
    },
    hasGuideShown: {
      type: Boolean,
      default: false,
    },
    // Answers collected by the onboarding Guide.
    guideSituation: {
      type: String,
      enum: ['student', 'graduate', 'career_change', 'junior', 'senior', null],
      default: null,
    },
    guideObjective: {
      type: String,
      enum: ['internship', 'job', 'soft_skills', 'career_change', null],
      default: null,
    },
    guideChallenge: {
      type: String,
      enum: ['self_knowledge', 'confidence', 'communication', 'interview', null],
      default: null,
    },
    guideTimeInvestment: {
      type: String,
      enum: ['10min', '30min', '1h', null],
      default: null,
    },
    // number of times a certificate was sent to this user
    certificateSentCount: {
      type: Number,
      default: 0,
    },
    // certificate reference number (e.g., 2207-01, 2207-02)
    certificateReference: {
      type: String,
      default: null,
    },
    // Cash payment status set by admin (hand-to-hand payment)
    certificatePaid: {
      type: Boolean,
      default: false,
    },
    certificatePaidAt: {
      type: Date,
      default: null,
    },
    certificatePaidNote: {
      type: String,
      default: null,
    },
    // Empowering Challenge cash payment status set by admin (hand-to-hand payment, 29 DT)
    empoweringPaid: {
      type: Boolean,
      default: false,
    },
    empoweringPaidAt: {
      type: Date,
      default: null,
    },
    empoweringPaidNote: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Create sparse indexes to allow multiple null values
userSchema.index({ phone: 1 }, { sparse: true, unique: true });
userSchema.index({ 'socialAuth.googleId': 1 }, { sparse: true, unique: true });
userSchema.index({ 'socialAuth.appleId': 1 }, { sparse: true, unique: true });
userSchema.index({ 'socialAuth.facebookId': 1 }, { sparse: true, unique: true });
userSchema.index({ 'socialAuth.linkedinId': 1 }, { sparse: true, unique: true });
// Dashboard list queries sort by newest users and commonly search by email/name.
userSchema.index({ createdAt: -1, _id: 1 });
userSchema.index({ firstName: 1, lastName: 1 });

// Async middleware must not use `next` — Mongoose 9+ doesn't pass it (causes "next is not a function")
userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);

module.exports = User;
