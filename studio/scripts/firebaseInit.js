const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const admin = require('firebase-admin');

// ── Division Isolation Guard ───────────────────────────────────────────────
// Derives the expected division from the workspace folder name (solutions/ or studio/).
// If the wrong .env was loaded — or DIVISION was never set — halts immediately.
const expectedDivision = path.basename(path.resolve(__dirname, '..'));
if (!process.env.DIVISION || process.env.DIVISION !== expectedDivision) {
  console.error(`
╔══════════════════════════════════════════════════════════════════════════════╗
║  [ DIVISION MISMATCH ] Isolation Violation — Scripts halted                  ║
║                                                                              ║
║  Expected : DIVISION="${expectedDivision}"                                   ║
║  Found    : DIVISION="${process.env.DIVISION || 'undefined'}"                ║
║                                                                              ║
║  Fix: run   node scripts/syncEnv.js   from this workspace root.              ║
╚══════════════════════════════════════════════════════════════════════════════╝
`);
  process.exit(1);
}

// ── Credential validation ──────────────────────────────────────────────────
const REQUIRED = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];
const missing = REQUIRED.filter((k) => !process.env[k] || process.env[k].startsWith('your_'));

if (missing.length > 0) {
  console.error(`
╔══════════════════════════════════════════════════════════════════════════════╗
║  [ SYSTEM HALTED ] Missing Firebase Service Account Credentials             ║
║                                                                              ║
║  Missing / placeholder variables detected:                                  ║
║  ${missing.map((k) => `→ ${k}`).join('\n║  ')}
║                                                                              ║
║  To fix:                                                                     ║
║  1. Go to Firebase Console → Project Settings → Service Accounts            ║
║  2. Click "Generate new private key" → download the JSON file               ║
║  3. Copy these values into this workspace's .env file:                      ║
║     FIREBASE_PROJECT_ID     = your-project-id                               ║
║     FIREBASE_CLIENT_EMAIL   = firebase-adminsdk-xxx@project.iam...          ║
║     FIREBASE_PRIVATE_KEY    = "-----BEGIN PRIVATE KEY-----\\n...\\n"         ║
║                                                                              ║
║  Scripts will not run until all three credentials are present.               ║
╚══════════════════════════════════════════════════════════════════════════════╝
`);
  process.exit(1);
}

// ── Firebase Admin init (singleton) ────────────────────────────────────────
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId:   process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey:  process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "morph-cd8b5.firebasestorage.app",
  });
}

const adminDb      = admin.firestore();
const adminStorage = admin.storage().bucket();

module.exports = { adminDb, adminStorage };
