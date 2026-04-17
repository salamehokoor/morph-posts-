'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { adminDb } = require('./firebaseInit');
const https = require('https');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { scorePost } = require('./logic');

const TRUTH_PATH = path.resolve(__dirname, '..', 'raw_analytics', 'truth.json');
const VISUAL_CACHE_DIR = path.resolve(__dirname, '..', 'raw_analytics', 'visual_cache');

// ── Meta Graph API (reach, shares, comments only) ─────────────────────────
function fetchMetaInsights() {
  const token = process.env.META_GRAPH_API_KEY;
  const igAccountId = process.env.META_IG_ACCOUNT_ID;

  if (!token || !igAccountId) {
    console.log('[analytics] Meta credentials not set — skipping Meta fetch.');
    return Promise.resolve({});
  }

  const fields = 'id,timestamp,insights.metric(reach,shares,comments)';
  const url = `https://graph.facebook.com/v19.0/${igAccountId}/media?fields=${encodeURIComponent(fields)}&limit=50&access_token=${token}`;

  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        try {
          const body = JSON.parse(raw);
          if (body.error) { console.error('[analytics] Meta error:', body.error.message); return resolve({}); }
          const result = {};
          for (const post of body.data ?? []) {
            const metrics = {};
            for (const m of post.insights?.data ?? []) {
              metrics[m.name] = m.values?.[0]?.value ?? 0;
            }
            result[post.id] = { source: 'meta', postId: post.id, timestamp: post.timestamp, ...metrics };
          }
          resolve(result);
        } catch (err) { reject(err); }
      });
    }).on('error', reject);
  });
}

// ── Firestore (last 50 for this division, ordered by createdAt desc) ──────────
// NOTE: the .where() + .orderBy() combination requires a Firestore composite index
// on (division ASC, createdAt DESC). Create it in the Firebase Console or via
// firestore.indexes.json if you see a "missing index" error on first run.
async function fetchFirebasePosts() {
  const division = process.env.DIVISION;
  if (!division) throw new Error('[analytics] DIVISION env var not set — cannot safely query Firestore.');

  const snapshot = await adminDb
    .collection('social_posts')
    .where('division', '==', division)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  const result = {};
  snapshot.forEach(doc => {
    const data = doc.data();
    const id = data.metaPostId || doc.id;
    result[id] = {
      source: 'firebase',
      docId: doc.id,
      strategyId:    data.ai_metadata?.strategy_id || null,
      caption:       data.caption    || null,
      target_lang:   data.target_lang || null,   // explicit — primary language signal for inferLanguage
      caption_ar:    data.caption_ar  || null,   // explicit — fallback language detection
      caption_en:    data.caption_en  || null,   // explicit — fallback language detection
      is_experiment: data.ai_metadata?.is_experiment ?? false,
      observer_score: data.ai_metadata?.observer_score ?? null,
      slides: data.slides || [],
      ai_metadata: data.ai_metadata || {},
      ...data,
    };
  });
  return result;
}

// ── Download top-5 Slide 1 images ─────────────────────────────────────────
async function downloadVisualCache(topPosts) {
  fs.mkdirSync(VISUAL_CACHE_DIR, { recursive: true });

  for (const post of topPosts) {
    const slide1 = (post.slides || []).find(s => s.slideNumber === 1);
    if (!slide1?.storageUrl) continue;

    const dest = path.join(VISUAL_CACHE_DIR, `${post.rank}-${post.postId}.png`);
    try {
      const response = await axios.get(slide1.storageUrl, { responseType: 'arraybuffer' });
      fs.writeFileSync(dest, Buffer.from(response.data));
      console.log(`[analytics] Cached slide 1 → ${path.basename(dest)}`);
      post.slideImagePath = dest;
    } catch (err) {
      console.warn(`[analytics] Could not download slide for ${post.postId}: ${err.message}`);
      post.slideImagePath = null;
    }
  }
}

// ── Merge posts (pure, exported for testing) ───────────────────────────────
function mergePosts(metaPosts, firebasePosts) {
  const merged = { ...firebasePosts };
  for (const [id, metaData] of Object.entries(metaPosts)) {
    merged[id] = merged[id] ? { ...merged[id], ...metaData } : metaData;
  }
  return merged;
}

// ── Language Inference ─────────────────────────────────────────────────────
// Reads target_lang from Firestore first; falls back to caption field analysis.
// Returns 'Arabic', 'English', 'Bilingual', or 'Arabic' as the safe default.
function inferLanguage(post) {
  if (post.target_lang) return post.target_lang;
  const hasAr = typeof post.caption_ar === 'string' && post.caption_ar.trim().length > 0;
  const hasEn = typeof post.caption_en === 'string' && post.caption_en.trim().length > 0;
  if (hasAr && hasEn) return 'Bilingual';
  if (hasAr) return 'Arabic';
  if (hasEn) return 'English';
  return 'Arabic'; // legacy posts without caption fields default to Arabic
}

// ── Main IO wrapper ────────────────────────────────────────────────────────
async function fetchAnalytics({ dryRun = false } = {}) {
  console.log('[analytics] Fetching Meta insights...');
  const metaPosts = await fetchMetaInsights();
  console.log('[analytics] Fetching Firebase posts (last 50)...');
  const firebasePosts = await fetchFirebasePosts();
  const merged = mergePosts(metaPosts, firebasePosts);

  // Score every post and build the posts array
  const posts = Object.values(merged).map(p => {
    const score = scorePost(p.reach || 0, p.shares || 0, p.comments || 0, p.likes || 0);
    return {
      postId:        p.postId || p.docId,
      docId:         p.docId || null,
      strategyId:    p.strategyId || null,
      caption:       p.caption || null,
      language_mode: inferLanguage(p),
      is_experiment: p.is_experiment ?? false,
      observer_score: p.observer_score ?? null,
      reach:          p.reach    ?? null,
      shares:         p.shares   ?? null,
      comments:       p.comments ?? null,
      likes:          p.likes    ?? null,
      score: Math.round(score * 1e4) / 1e4,
      slideImagePath: null,
      slides: p.slides || [],
      ai_metadata: p.ai_metadata || {},
    };
  });

  // Top 5 by composite score — extract hook + visual_theme from ai_metadata
  const topPosts = [...posts]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((p, i) => ({
      rank:          i + 1,
      postId:        p.postId,
      score:         p.score,
      hook:          p.ai_metadata?.hook_formula || null,
      visual_theme:  p.ai_metadata?.visual_theme || null,
      language_mode: p.language_mode || null,
      slides:        p.slides,
      slideImagePath: null,
    }));

  // Tag top-5 posts in the main posts array
  const topIds = new Set(topPosts.map(p => p.postId));
  for (const p of posts) {
    if (topIds.has(p.postId)) p.isTopPost = true;
  }

  if (!dryRun) {
    await downloadVisualCache(topPosts);
    // Write slideImagePath back to main posts array
    for (const tp of topPosts) {
      const p = posts.find(p => p.postId === tp.postId);
      if (p) p.slideImagePath = tp.slideImagePath;
    }
  } else {
    console.log('[analytics] [DRY-RUN] Skipping visual cache download.');
  }

  const truth = { generatedAt: new Date().toISOString(), posts, topPosts };

  if (!dryRun) {
    fs.mkdirSync(path.dirname(TRUTH_PATH), { recursive: true });
    fs.writeFileSync(TRUTH_PATH, JSON.stringify(truth, null, 2));
    console.log(`[analytics] Saved ${posts.length} merged posts → truth.json`);
  } else {
    console.log(`[analytics] [DRY-RUN] Would save ${posts.length} posts to truth.json`);
  }

  return truth;
}

module.exports = { fetchAnalytics, mergePosts };

if (require.main === module) {
  fetchAnalytics().catch(err => { console.error(err); process.exit(1); });
}
