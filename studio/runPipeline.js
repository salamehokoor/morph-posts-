'use strict';
const minimist           = require('minimist');
const fs                 = require('fs');
const path               = require('path');
const { randomUUID }     = require('crypto');

const { fetchAnalytics }          = require('./scripts/fetchAnalytics');
const { updateMemory }            = require('./scripts/updateMemory');
const { thompsonSample, generateId, FEATURE_UNIVERSE } = require('./scripts/logic');

const BRAIN_PATH    = path.resolve(__dirname, 'memory', 'brain_state.json');
const DECISION_PATH = path.resolve(__dirname, 'output', 'decision.json');

// ── Mutation (RESEARCH mode only) ─────────────────────────────────────────
// Picks one feature to evolve, draws a different value from FEATURE_UNIVERSE,
// appends the new strategy to brain_state.json, and returns the mutation record.
function mutate(brain, selectedStrategy, dryRun) {
  const featureKeys  = ['hook_formula', 'tone', 'visual_theme', 'language_mode'];
  const feature      = featureKeys[Math.floor(Math.random() * featureKeys.length)];
  const universe     = FEATURE_UNIVERSE[feature];
  const current      = selectedStrategy[feature] || (feature === 'language_mode' ? 'Arabic' : null);
  const alternatives = universe.filter(v => v !== current);

  if (alternatives.length === 0) return null; // No room to mutate this feature

  const mutatedValue  = alternatives[Math.floor(Math.random() * alternatives.length)];
  const newStrategyId = `strat-${randomUUID()}`;

  const newStrategy = {
    id:            newStrategyId,
    hook_formula:  selectedStrategy.hook_formula,
    tone:          selectedStrategy.tone,
    visual_theme:  selectedStrategy.visual_theme,
    language_mode: selectedStrategy.language_mode || 'Arabic',
    [feature]:     mutatedValue,
    alpha:         2,
    beta:          2,
    is_experiment: true,
    created_at:    new Date().toISOString(),
    run_count:     0,
    last_used:     null,
  };
  newStrategy.name = generateId(newStrategy.hook_formula, newStrategy.tone, newStrategy.visual_theme, newStrategy.language_mode);

  if (!dryRun) {
    brain.strategy_pool.push(newStrategy);
    // brain_state.json is written by main() after all mutations
  }

  return { feature, original: current, mutated: mutatedValue, new_strategy_id: newStrategyId };
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  const args    = minimist(process.argv.slice(2));
  const subject = args.subject || args.s;
  const dryRun  = !!(args['dry-run'] || args.d);

  if (!subject) {
    console.error('[pipeline] --subject is required.\nUsage: node runPipeline.js --subject "POS Systems" [--dry-run]');
    process.exit(1);
  }

  console.log(`[pipeline] Starting MAIS v10 | subject: "${subject}" | dry-run: ${dryRun}`);

  // Step 1: Fetch analytics → truth.json
  await fetchAnalytics({ dryRun });

  // Step 2: Update memory → brain_state.json
  const brain = await updateMemory({ dryRun });

  // Step 3: Read latest brain state (updateMemory returns it directly)
  const pool     = brain.strategy_pool;
  const mode     = brain.mode;
  const entropy  = brain.system_entropy;

  console.log(`[pipeline] Mode: ${mode} | Entropy: ${entropy} | Pool size: ${pool.length}`);

  // Step 4: Thompson sample
  const selected = thompsonSample(pool);
  console.log(`[pipeline] Selected: "${selected.name}" (sampled_value: ${selected.sampled_value})`);

  // Update usage tracking on the selected strategy (in-place mutation of brain.strategy_pool)
  const trackedStrategy = brain.strategy_pool.find(s => s.id === selected.id);
  if (trackedStrategy) {
    trackedStrategy.run_count = (trackedStrategy.run_count || 0) + 1;
    trackedStrategy.last_used = new Date().toISOString();
  }

  // Step 5: Mutate if RESEARCH mode
  let mutation = null;
  if (mode === 'RESEARCH') {
    mutation = mutate(brain, selected, dryRun);
    if (mutation) {
      console.log(`[pipeline] Mutation: ${mutation.feature} "${mutation.original}" → "${mutation.mutated}"`);
    }
  }

  // Single brain write — covers RESEARCH (new strategy + run_count), EXPLOIT (run_count only),
  // and the RESEARCH-no-alternatives edge case (run_count only, no new strategy)
  if (!dryRun) {
    fs.writeFileSync(BRAIN_PATH, JSON.stringify(brain, null, 2));
  }

  // Step 6: Write decision.json
  const topPosts = (() => {
    try {
      const truth = JSON.parse(fs.readFileSync(
        path.resolve(__dirname, 'raw_analytics', 'truth.json'), 'utf8'
      ));
      return truth.topPosts || [];
    } catch (err) {
      console.warn('[pipeline] Could not read truth.json, top_posts will be empty:', err.message);
      return [];
    }
  })();

  const langMode = selected.language_mode || 'Arabic';
  const LANG_CONFIG = {
    Arabic:    {
      language:       'Elite Jordanian Tech-Levantine',
      dialect_nuance: 'Elite Jordanian Tech-Levantine — Never Fusha, never formal MSA. Professional Amman creative-tech tone.',
    },
    English:   {
      language:       'Sharp Visionary Global English',
      dialect_nuance: 'Sharp, Visionary Global English — Bold and cinematic. Speaks to visual transformation. No filler words.',
    },
    Bilingual: {
      language:       'Bilingual — Jordanian Tech-Levantine + Global English',
      dialect_nuance: 'Clean 50/50 split — Arabic slides use Elite Jordanian Tech-Levantine, English slides use Sharp Visionary tone. No language mixing within a single slide.',
    },
  };
  const langConfig = LANG_CONFIG[langMode] || LANG_CONFIG.Arabic;

  const decision = {
    runId:            new Date().toISOString().replace(/[:.]/g, '-'),
    subject,
    dry_run:          dryRun,
    division:         process.env.DIVISION,
    mode,
    language_mode:    langMode,
    system_entropy:   entropy,
    selected_strategy: {
      id:            selected.id,
      name:          selected.name,
      hook_formula:  selected.hook_formula,
      tone:          selected.tone,
      visual_theme:  selected.visual_theme,
      language_mode: langMode,
      alpha:         selected.alpha,
      beta:          selected.beta,
      win_rate:      Math.round((selected.alpha / (selected.alpha + selected.beta)) * 1000) / 1000,
      is_experiment: selected.is_experiment || false,
      sampled_value: selected.sampled_value,
    },
    mutation,
    top_posts: topPosts.map(p => ({
      rank:          p.rank,
      score:         p.score,
      hook:          p.hook,
      visual_theme:  p.visual_theme,
      slideImagePath: p.slideImagePath,
    })),
    generation_instructions: {
      dimensions:     '1080x1350',
      language_mode:  langMode,
      language:       langConfig.language,
      dialect_nuance: langConfig.dialect_nuance,
      copywriting_rules: {
        slide1_max_words:            10,
        body_max_lines:              3,
        body_max_words_per_sentence: 8,
        final_slide:                 'CTA + Morph Solutions branding, action-first',
      },
    },
  };

  fs.mkdirSync(path.dirname(DECISION_PATH), { recursive: true });
  fs.writeFileSync(DECISION_PATH, JSON.stringify(decision, null, 2));
  console.log(`[pipeline] decision.json written → ${DECISION_PATH}`);
  if (dryRun) console.log('[pipeline] [DRY-RUN] No Firebase writes. Inspect output/decision.json to verify.');
}

main().catch(err => { console.error('[pipeline] Fatal:', err.message); process.exit(1); });
