'use strict';

// ── FEATURE_UNIVERSE ───────────────────────────────────────────────────────
// Defines the full brand-safe vocabulary for Thompson Sampling mutation.
// Cold start: even with 1 strategy, mutation has alternatives to explore.
const FEATURE_UNIVERSE = {
  hook_formula:  ['Identity Threat', 'Market Obsolescence', 'Damning Question', 'Hard Stat', 'Contrast Setup'],
  tone:          ['Ruthless', 'Cinematic', 'Authority'],
  visual_theme:  ["Cinematic Spotlight", "Theatrical Void", "Neon Lens", "Director's Cut"],
  language_mode: ['Arabic', 'English', 'Bilingual'],
};

// ── Strategy ID Generator ──────────────────────────────────────────────────
// Produces a readable slug: hook_tone_theme_Language
// e.g. hard_stat_cinematic_cinematic_spotlight_Arabic
function generateId(hook_formula, tone, visual_theme, language_mode) {
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `${slug(hook_formula)}_${slug(tone)}_${slug(visual_theme)}_${language_mode}`;
}

// ── Gaussian (Box-Muller) ──────────────────────────────────────────────────
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// ── Gamma sampler (Marsaglia-Tsang) ────────────────────────────────────────
function sampleGamma(shape) {
  if (shape < 1) {
    return sampleGamma(1 + shape) * Math.pow(Math.random(), 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (; ;) {
    let x, v;
    do { x = randn(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

// ── Beta sampler ───────────────────────────────────────────────────────────
function sampleBeta(alpha, beta) {
  const x = sampleGamma(alpha);
  const y = sampleGamma(beta);
  return x / (x + y);
}

// ── Thompson Sampler ───────────────────────────────────────────────────────
// Returns a shallow copy of the winning strategy with sampled_value attached.
function thompsonSample(strategyPool) {
  if (!strategyPool || strategyPool.length === 0) {
    throw new Error('thompsonSample: strategyPool is empty');
  }
  let best = null;
  let bestSample = -Infinity;
  for (const strategy of strategyPool) {
    const sample = sampleBeta(strategy.alpha, strategy.beta);
    if (sample > bestSample) {
      bestSample = sample;
      best = strategy;
    }
  }
  return { ...best, sampled_value: Math.round(bestSample * 1e6) / 1e6 };
}

// ── Scorer ─────────────────────────────────────────────────────────────────
// Unbounded. A viral post (reach=10k, shares=500) scores ~17+.
// This is intentional: viral posts rapidly dominate the pool.
function scorePost(reach, shares, comments, likes) {
  return (Math.log1p(reach) * 0.4) + (shares * 0.3) + (comments * 0.2) + (likes * 0.1);
}

// ── Belief Update (with Bayesian Safety Floor) ─────────────────────────────
// Mutates strategy in place. Safety Floor prevents Beta(< 1) U-shaped instability.
//
// CONTRACT: score must be normalized to [0,1] before calling.
// When passing raw scorePost() output, normalize first:
//   updateBelief(strategy, Math.tanh(rawScore / 10))
// Passing raw unbounded scores directly will cause alpha to accumulate into the
// thousands after repeated viral posts, producing degenerate sampling distributions.
function updateBelief(strategy, score) {
  strategy.alpha += score * 0.8;
  strategy.beta += (1 - score) * 0.2;
  strategy.alpha = Math.max(1, strategy.alpha);
  strategy.beta = Math.max(1, strategy.beta);
}

// ── Xion Observer ─────────────────────────────────────────────────────────
// Pure heuristic HTML scanner. No network calls.
// Returns { score: 0-1, checks: { mobile, brand, dialect }, passed: boolean }
// strategy param is reserved for future per-strategy check rules (currently unused).
function evaluateQuality(html, strategy) {
  // Category 1: Mobile-Friendly CSS (weight 0.33)
  const mobile = [
    { name: 'slide-dimensions', passed: /1080px/.test(html) && /1350px/.test(html) },
    { name: 'font-size-min-36px', passed: /font-size:\s*(?:3[6-9]|[4-9]\d|\d{3,})px/.test(html) },
    { name: 'cyberpunk-loading-bar', passed: /loadbar/.test(html) && /00F0FF/.test(html) },
    { name: 'no-x-scroll', passed: !/overflow-x:\s*scroll/.test(html) },
  ];

  // Category 2: Xion Brand Alignment (weight 0.33)
  const brand = [
    { name: 'morph-cyan', passed: /#00F0FF/i.test(html) },
    { name: 'glassmorphism', passed: /backdrop-filter/.test(html) },
    { name: 'dark-background', passed: /#050505/i.test(html) },
    { name: 'gradient', passed: /linear-gradient|radial-gradient/.test(html) },
  ];

  // Category 3: Language & Content (weight 0.34) — adapts to strategy.language_mode
  const langMode  = strategy?.language_mode || 'Arabic';
  const hasArabic = /[\u0600-\u06FF]/.test(html);
  const hasLatin  = /[a-zA-Z]{4,}/.test(html); // 4+ consecutive Latin chars = real content, not just tag attrs

  let dialect;
  if (langMode === 'English') {
    dialect = [
      { name: 'english-text',   passed: hasLatin },
      { name: 'rtl-direction',  passed: /dir=["']rtl["']/.test(html) },
      { name: 'hook-challenge', passed: hasLatin && /\?|%|\b(stop|still|vs\.?|beat|fail|losing)\b/i.test(html) },
      { name: 'visual-copy',    passed: hasLatin },
    ];
  } else if (langMode === 'Bilingual') {
    dialect = [
      { name: 'arabic-text',    passed: hasArabic },
      { name: 'bilingual',      passed: hasArabic && hasLatin },
      { name: 'rtl-direction',  passed: /dir=["']rtl["']/.test(html) },
      { name: 'hook-challenge', passed: (hasArabic || hasLatin) && /\?/.test(html) },
    ];
  } else { // Arabic (default — preserves legacy behavior)
    dialect = [
      { name: 'arabic-text',    passed: hasArabic },
      { name: 'bilingual',      passed: hasArabic && hasLatin },
      { name: 'rtl-direction',  passed: /dir=["']rtl["']/.test(html) },
      { name: 'hook-challenge', passed: hasArabic && (/\?/.test(html) || /still|percent|منافس|لا تزال/.test(html)) },
    ];
  }

  const mobileScore = mobile.filter(c => c.passed).length / mobile.length;
  const brandScore = brand.filter(c => c.passed).length / brand.length;
  const dialectScore = dialect.filter(c => c.passed).length / dialect.length;

  const score = Math.round(((mobileScore * 0.33) + (brandScore * 0.33) + (dialectScore * 0.34)) * 100) / 100;

  return { score, checks: { mobile, brand, dialect }, passed: score >= 0.8 };
}

module.exports = { FEATURE_UNIVERSE, generateId, thompsonSample, scorePost, updateBelief, evaluateQuality };
