'use strict';
const fs = require('fs');
const path = require('path');
const { scorePost, updateBelief } = require('./logic');

const BRAIN_PATH = path.resolve(__dirname, '..', 'memory', 'brain_state.json');
const TRUTH_PATH = path.resolve(__dirname, '..', 'raw_analytics', 'truth.json');

// ── Pure logic (exported for testing) ─────────────────────────────────────
function updateBrainState(brain, truth) {
  const strategyMap = Object.fromEntries(brain.strategy_pool.map(s => [s.id, s]));
  let updatedCount = 0;

  for (const post of truth.posts) {
    const strategy = strategyMap[post.strategyId];
    if (!strategy) continue;

    const hasMetaData = post.reach != null && (post.shares != null || post.comments != null);
    let score;

    if (hasMetaData) {
      // Normalize raw scorePost output to [0,1] via tanh before belief update
      const rawScore = scorePost(post.reach || 0, post.shares || 0, post.comments || 0, post.likes || 0);
      score = Math.tanh(rawScore / 10);
    } else if (post.observer_score != null) {
      score = post.observer_score; // Already [0,1] — no normalization needed
    } else {
      continue;
    }

    updateBelief(strategy, score);
    updatedCount++;

    brain.audit_trail.push({
      postId: post.postId,
      strategyId: post.strategyId,
      score,
      is_experiment: post.is_experiment || false,
      updatedAt: new Date().toISOString(),
      source: hasMetaData ? 'meta' : 'observer',
    });
  }

  // ── Entropy recalculation ──────────────────────────────────────────────
  const pool = brain.strategy_pool;

  if (pool.length <= 1) {
    // Zero-division fix: single strategy is stagnant by definition → force RESEARCH
    brain.system_entropy = 1.0;
  } else if (updatedCount < 3) {
    brain.lowSignalWarning = true;
    // Leave system_entropy unchanged — not enough signal to recompute
  } else {
    brain.lowSignalWarning = false;
    const winRates = pool.map(s => s.alpha / (s.alpha + s.beta));
    const sum = winRates.reduce((a, b) => a + b, 0);
    const ps = winRates.map(w => w / sum);
    const H = -ps.reduce((acc, p) => acc + (p > 0 ? p * Math.log(p) : 0), 0);
    brain.system_entropy = Math.round((H / Math.log(pool.length)) * 100) / 100;
  }

  brain.mode = brain.system_entropy > 0.7 ? 'RESEARCH' : 'EXPLOIT';
  return brain;
}

// ── IO wrapper ─────────────────────────────────────────────────────────────
async function updateMemory({ dryRun = false } = {}) {
  const brain = JSON.parse(fs.readFileSync(BRAIN_PATH, 'utf8'));
  let truth;
  try {
    truth = JSON.parse(fs.readFileSync(TRUTH_PATH, 'utf8'));
  } catch {
    truth = { posts: [] };
  }

  updateBrainState(brain, truth);

  if (!dryRun) {
    fs.writeFileSync(BRAIN_PATH, JSON.stringify(brain, null, 2));
    console.log(`[memory] Entropy: ${brain.system_entropy} | Mode: ${brain.mode}`);
  } else {
    console.log(`[memory] [DRY-RUN] Would write brain_state. Entropy: ${brain.system_entropy} | Mode: ${brain.mode}`);
  }
  return brain;
}

module.exports = { updateBrainState, updateMemory };

if (require.main === module) {
  updateMemory().catch(err => { console.error(err); process.exit(1); });
}
