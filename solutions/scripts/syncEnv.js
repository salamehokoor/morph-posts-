'use strict';
const fs   = require('fs');
const path = require('path');

const DIVISION = 'solutions';
const SOURCE   = path.resolve(__dirname, '..', '..', 'morph-website', '.env.local');
const DEST     = path.resolve(__dirname, '..', '.env');

// Keys copied verbatim from the shared source
const SHARED_KEYS = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'META_GRAPH_API_KEY',
];

// Division-specific key remapping: sourceKey → destKey
// The scripts always read the generic names (META_IG_ACCOUNT_ID, META_FB_PAGE_ID).
// syncEnv handles the per-division translation so the scripts never need to know
// which division they belong to — that guarantee lives in DIVISION= and firebaseInit.js.
const DIVISION_KEY_MAP = {
  META_IG_ID_SOLUTIONS:      'META_IG_ACCOUNT_ID',
  META_FB_PAGE_ID_SOLUTIONS: 'META_FB_PAGE_ID',
};

if (!fs.existsSync(SOURCE)) {
  console.error(`[syncEnv] Source not found: ${SOURCE}`);
  console.error('[syncEnv] Expected path: morph-website/.env.local (sibling of this workspace).');
  process.exit(1);
}

const sourceVars = {};
for (const line of fs.readFileSync(SOURCE, 'utf8').split('\n')) {
  const match = line.match(/^([A-Z_0-9]+)=(.*)$/);
  if (match) sourceVars[match[1]] = match[2];
}

const allRequired = [...SHARED_KEYS, ...Object.keys(DIVISION_KEY_MAP)];
const missing = allRequired.filter(k => !sourceVars[k]);
if (missing.length > 0) {
  console.error(`[syncEnv] Missing keys in source file:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

const outputLines = [
  `DIVISION=${DIVISION}`,
  '',
  '# Meta Graph API',
  `META_GRAPH_API_KEY=${sourceVars.META_GRAPH_API_KEY}`,
  `META_IG_ACCOUNT_ID=${sourceVars[Object.keys(DIVISION_KEY_MAP)[0]]}`,
  `META_FB_PAGE_ID=${sourceVars[Object.keys(DIVISION_KEY_MAP)[1]]}`,
  '',
  '# Firebase Admin SDK',
];
for (const k of ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']) {
  outputLines.push(`${k}=${sourceVars[k]}`);
}
outputLines.push('');

fs.writeFileSync(DEST, outputLines.join('\n'));
console.log(`[syncEnv] ✓ Synced ${DIVISION} workspace (${allRequired.length} keys) → ${DEST}`);
console.log('[syncEnv] Re-run whenever morph-website keys rotate.');
