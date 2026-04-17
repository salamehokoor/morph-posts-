'use strict';
const { adminDb, adminStorage } = require('./firebaseInit');
const { evaluateQuality } = require('./logic');
const fs = require('fs');
const path = require('path');

const OUTPUT_DIR = path.resolve(__dirname, '..', 'output');
const CAROUSEL_HTML = path.resolve(__dirname, '..', 'carousel.html');
const DECISION_PATH = path.resolve(__dirname, '..', 'output', 'decision.json');
const ARCHIVE_DIR = path.resolve(__dirname, '..', 'archive');
const BRAIN_PATH = path.resolve(__dirname, '..', 'memory', 'brain_state.json');
const MANIFEST_PATH = path.resolve(__dirname, '..', 'post_manifest.json');
const DESIGN_SYSTEM = path.resolve(__dirname, '..', 'design_system.md');
const STANDARDS_START = '<!-- CURRENT_STANDARDS_START -->';
const STANDARDS_END = '<!-- CURRENT_STANDARDS_END -->';

// ── Gate 1: Xion Observer ──────────────────────────────────────────────────
function runObserverGate(html, decision) {
  const result = evaluateQuality(html, decision.selected_strategy);
  console.log(`[push] Xion Observer score: ${result.score}`);

  if (!result.passed) {
    console.error('\n[push] ✗ QUALITY GATE FAILED — score below 0.8. Fix these checks:\n');
    for (const [cat, checks] of Object.entries(result.checks)) {
      const failed = checks.filter(c => !c.passed);
      if (failed.length > 0) {
        console.error(`  [push] [${cat}]`);
        failed.forEach(c => console.error(`    [push] ✗ ${c.name}`));
      }
    }
    process.exit(1);
  }
  console.log('[push] ✓ Quality gate passed.');
  return result;
}

// ── Gate 2: Autonomous Rewriter ────────────────────────────────────────────
function runRewriterGate(dryRun) {
  const brain = JSON.parse(fs.readFileSync(BRAIN_PATH, 'utf8'));
  const trail = brain.audit_trail;
  if (trail.length === 0) return;

  const allScores = trail.map(e => e.score).sort((a, b) => a - b);
  const median = allScores[Math.floor(allScores.length / 2)] ?? 0;

  // Collect all winning standards before touching the file
  const winners = [];
  for (const feature of ['hook_formula', 'tone', 'visual_theme']) {
    const stats = {};
    for (const entry of trail) {
      const strategy = brain.strategy_pool.find(s => s.id === entry.strategyId);
      if (!strategy) continue;
      const value = strategy[feature];
      if (!stats[value]) stats[value] = { wins: 0, total: 0 };
      stats[value].total++;
      if (entry.score > median) stats[value].wins++;
    }

    for (const [value, s] of Object.entries(stats)) {
      if (s.total < 10) continue;
      const winRate = s.wins / s.total;
      if (winRate <= 0.85) continue;
      winners.push({ feature, value, winRate, total: s.total });
    }
  }

  if (winners.length === 0) return;

  const date = new Date().toISOString().split('T')[0];

  if (!dryRun) {
    let content = fs.readFileSync(DESIGN_SYSTEM, 'utf8');

    // Build a single standards block covering all winners
    const standardsLines = winners.map(w =>
      `- **${w.feature}:** \`${w.value}\` — ${Math.round(w.winRate * 100)}% win rate across ${w.total} posts`
    ).join('\n');
    const newStandardsBlock = `${STANDARDS_START}\n## Current Standards (Auto-Updated ${date})\n${standardsLines}\n${STANDARDS_END}`;

    if (content.includes(STANDARDS_START)) {
      content = content.replace(
        new RegExp(`${STANDARDS_START}[\\s\\S]*?${STANDARDS_END}`),
        newStandardsBlock
      );
    } else {
      content = content.replace(/^(# .+\n)/, `$1\n${newStandardsBlock}\n`);
    }

    // Append one log entry covering all winners
    const summary = winners.map(w => `"${w.value}" (${w.feature}, ${Math.round(w.winRate * 100)}%)`).join(', ');
    const logEntry = `\n## [${date}] — Standards updated: ${summary}\n- Signal: Above-median win rates across 10+ posts\n- Action: Overwrote Current Standards section in design_system.md\n`;
    content = content.replace('*Entries appended automatically during each EVOLVE step.*', `*Entries appended automatically during each EVOLVE step.*${logEntry}`);

    fs.writeFileSync(DESIGN_SYSTEM, content);
    console.log(`[push] ✓ design_system.md updated: ${winners.length} standard(s) promoted.`);
  } else {
    for (const w of winners) {
      console.log(`[push] [DRY-RUN] Would overwrite Current Standards with: ${w.feature}="${w.value}" (${Math.round(w.winRate * 100)}% win rate).`);
    }
  }
}

// ── Gate 3: Push to Firebase ───────────────────────────────────────────────
async function uploadSlide(filePath, destination) {
  await adminStorage.upload(filePath, { destination, metadata: { contentType: 'image/png' } });
  const [url] = await adminStorage.file(destination).getSignedUrl({ action: 'read', expires: '03-01-2035' });
  return url;
}

async function runPushGate(files, decision, observerScore, dryRun) {
  if (dryRun) {
    console.log(`[push] [DRY-RUN] Would upload ${files.length} slides and create Firestore doc with division: "${process.env.DIVISION}".`);
    return { id: 'DRY_RUN_DOC_ID' };
  }

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error('post_manifest.json not found. Complete the Caption Protocol (Step 3B) before pushing.');
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  const runId = decision.runId;
  const slides = [];

  for (const file of files) {
    const dest = `social_posts/${runId}/${file}`;
    const url = await uploadSlide(path.join(OUTPUT_DIR, file), dest);
    const slideNumber = parseInt(file, 10);
    if (isNaN(slideNumber)) throw new Error(`[push] Unexpected slide filename: "${file}" — expected NN.png format`);
    slides.push({ slideNumber, storageUrl: url, fileName: file });
    console.log(`[push] ${file} → uploaded`);
  }

  const docRef = await adminDb.collection('social_posts').add({
    type: 'carousel',
    platform: 'instagram',
    division: process.env.DIVISION,
    createdAt: new Date().toISOString(),
    status: 'pending',
    runId,
    slides,
    caption_ar: manifest.caption_ar,
    caption_en: manifest.caption_en,
    hashtags: manifest.hashtags,
    ai_metadata: {
      strategy_id: decision.selected_strategy.id,
      hook_formula: decision.selected_strategy.hook_formula,
      tone: decision.selected_strategy.tone,
      visual_theme: decision.selected_strategy.visual_theme,
      is_experiment: decision.selected_strategy.is_experiment,
      subject: decision.subject,
      observer_score: observerScore,
      system_entropy: decision.system_entropy,
      mode: decision.mode,
    },
    metaPostId: null,
  });

  console.log(`[push] Firestore doc created: social_posts/${docRef.id}`);
  return docRef;
}

// ── Forensic Cleanup ───────────────────────────────────────────────────────
function archiveRun(files, decision, observerScore, dryRun) {
  const runId = decision.runId;
  const runArchive = path.join(ARCHIVE_DIR, runId);
  const indexPath = path.join(ARCHIVE_DIR, 'index.json');

  if (!dryRun) {
    // Parse index BEFORE moving files — corrupt JSON should fail before we touch anything
    const index = fs.existsSync(indexPath)
      ? JSON.parse(fs.readFileSync(indexPath, 'utf8'))
      : [];

    fs.mkdirSync(runArchive, { recursive: true });

    // Move carousel.html
    if (fs.existsSync(CAROUSEL_HTML)) {
      fs.renameSync(CAROUSEL_HTML, path.join(runArchive, 'carousel.html'));
    }
    // Move output PNGs
    for (const file of files) {
      fs.renameSync(path.join(OUTPUT_DIR, file), path.join(runArchive, file));
    }

    // Update archive/index.json
    index.push({
      runId,
      date: new Date().toISOString().split('T')[0],
      subject: decision.subject,
      strategy_id: decision.selected_strategy.id,
      strategy_name: decision.selected_strategy.name,
      sampled_value: decision.selected_strategy.sampled_value,
      observer_score: observerScore,
      is_experiment: decision.selected_strategy.is_experiment,
      mode: decision.mode,
      archived_path: `archive/${runId}/`,
    });
    fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
    console.log(`[push] Archived run → archive/${runId}/`);
  } else {
    console.log(`[push] [DRY-RUN] Would archive to archive/${runId}/`);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(CAROUSEL_HTML)) {
    throw new Error('carousel.html not found. Run: node runPipeline.js → generate HTML → then push.');
  }
  if (!fs.existsSync(DECISION_PATH)) {
    throw new Error('output/decision.json not found. Run runPipeline.js first.');
  }

  const html = fs.readFileSync(CAROUSEL_HTML, 'utf8');
  const decision = JSON.parse(fs.readFileSync(DECISION_PATH, 'utf8'));
  const dryRun = decision.dry_run === true;

  // Gate 1
  const observerResult = runObserverGate(html, decision);

  // Gate 2
  runRewriterGate(dryRun);

  // Gate 3
  const files = fs.existsSync(OUTPUT_DIR)
    ? fs.readdirSync(OUTPUT_DIR).filter(f => /^\d{2}\.png$/.test(f)).sort()
    : [];

  if (files.length === 0 && !dryRun) {
    throw new Error('No PNG slides in output/. Run node scripts/render.js first.');
  }

  await runPushGate(files, decision, observerResult.score, dryRun);

  // Cleanup (only on successful push — degrade gracefully if archive fails)
  try {
    archiveRun(files, decision, observerResult.score, dryRun);
  } catch (err) {
    console.error('[push] WARNING: archive step failed — push succeeded but cleanup is incomplete:', err.message);
    console.error(`[push] Manual cleanup: move remaining files from output/ to archive/${decision.runId}/`);
  }
}

main().catch(err => { console.error('[push] Fatal:', err.message); process.exit(1); });
