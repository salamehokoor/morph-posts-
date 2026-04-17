const {
  scorePost,
  updateBelief,
  thompsonSample,
  evaluateQuality,
  FEATURE_UNIVERSE,
} = require('../scripts/logic');

// ── scorePost ──────────────────────────────────────────────────────────────
describe('scorePost', () => {
  test('returns 0 for all-zero inputs', () => {
    expect(scorePost(0, 0, 0, 0)).toBe(0);
  });

  test('weights reach via log1p * 0.4', () => {
    expect(scorePost(0, 10, 0, 0)).toBeCloseTo(3, 5);
  });

  test('computes composite correctly', () => {
    expect(scorePost(999, 0, 0, 0)).toBeCloseTo(Math.log1p(999) * 0.4, 5);
  });
});

// ── updateBelief ───────────────────────────────────────────────────────────
describe('updateBelief', () => {
  test('increments alpha and beta correctly for score=0.5', () => {
    const s = { alpha: 2, beta: 2 };
    updateBelief(s, 0.5);
    expect(s.alpha).toBeCloseTo(2 + 0.5 * 0.8, 5); // 2.4
    expect(s.beta).toBeCloseTo(2 + 0.5 * 0.2, 5);  // 2.1
  });

  test('Safety Floor: beta never drops below 1 when score > 1', () => {
    const s = { alpha: 2, beta: 2 };
    updateBelief(s, 20); // beta would be 2 + (1-20)*0.2 = -1.8 → clamped to 1
    expect(s.beta).toBe(1);
    expect(s.alpha).toBeGreaterThan(2);
  });

  test('Safety Floor: alpha clamped when seeded with sub-floor value', () => {
    // Defends against malformed brain_state.json seeds with alpha < 1
    const s = { alpha: 0.3, beta: 2 };
    updateBelief(s, 0); // alpha += 0 → still 0.3 pre-floor → clamped to 1
    expect(s.alpha).toBe(1);
  });
});

// ── thompsonSample ─────────────────────────────────────────────────────────
describe('thompsonSample', () => {
  test('throws on empty pool', () => {
    expect(() => thompsonSample([])).toThrow('strategyPool is empty');
  });

  test('returns a strategy object with sampled_value', () => {
    const pool = [{ id: 'a', alpha: 2, beta: 2 }];
    const result = thompsonSample(pool);
    expect(result.id).toBe('a');
    expect(typeof result.sampled_value).toBe('number');
    expect(result.sampled_value).toBeGreaterThanOrEqual(0);
    expect(result.sampled_value).toBeLessThanOrEqual(1);
  });

  test('dominant strategy wins most of the time', () => {
    const pool = [
      { id: 'dominant', alpha: 200, beta: 1 },
      { id: 'weak',     alpha: 2,   beta: 50 },
    ];
    const counts = { dominant: 0, weak: 0 };
    for (let i = 0; i < 500; i++) {
      counts[thompsonSample(pool).id]++;
    }
    expect(counts.dominant).toBeGreaterThan(counts.weak);
  });
});

// ── evaluateQuality ────────────────────────────────────────────────────────
describe('evaluateQuality', () => {
  const validHtml = `
    <html dir="rtl">
    <head></head>
    <body>
      <div class="slide" style="width:1080px;height:1350px;position:relative;overflow:hidden;">
        <div style="backdrop-filter:blur(12px);background:rgba(5,5,5,0.55);">
          <h1 style="font-size:72px;color:#F0F0F0;">لماذا لا تزال تدفع؟</h1>
          <p style="font-size:36px;">Still paying for manual work?</p>
        </div>
        <div style="position:absolute;bottom:0;left:0;width:100%;height:4px;
          background:linear-gradient(90deg,#00AEEF,#8A2BE2,#00AEEF);
          background-size:200%;animation:loadbar 2s linear infinite;">
        </div>
        <style>@keyframes loadbar{0%{background-position:0%}100%{background-position:200%}}</style>
      </div>
      <div style="background:#050505;">content</div>
    </body>
    </html>
  `;
  const strategy = { hook_formula: 'Identity Threat', tone: 'Ruthless', visual_theme: 'Neon Glitch' };

  test('valid HTML passes with score >= 0.8', () => {
    const result = evaluateQuality(validHtml, strategy);
    expect(result.score).toBeGreaterThanOrEqual(0.8);
    expect(result.passed).toBe(true);
  });

  test('score is between 0 and 1', () => {
    const result = evaluateQuality(validHtml, strategy);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
  });

  test('missing dir="rtl" fails RTL check and drops score', () => {
    const noRtl = validHtml.replace('dir="rtl"', '');
    const result = evaluateQuality(noRtl, strategy);
    const rtlCheck = result.checks.dialect.find(c => c.name === 'rtl-direction');
    expect(rtlCheck.passed).toBe(false);
    expect(result.score).toBeLessThan(evaluateQuality(validHtml, strategy).score);
  });

  test('missing Arabic text fails dialect checks', () => {
    const noArabic = validHtml.replace(/[\u0600-\u06FF]+/g, '');
    const result = evaluateQuality(noArabic, strategy);
    const arabicCheck = result.checks.dialect.find(c => c.name === 'arabic-text');
    expect(arabicCheck.passed).toBe(false);
  });

  test('missing loadbar fails mobile check', () => {
    // Remove all occurrences of the 'loadbar' keyword to simulate a missing animation
    const noBar = validHtml.replace(/loadbar/g, 'REMOVED');
    const result = evaluateQuality(noBar, strategy);
    const barCheck = result.checks.mobile.find(c => c.name === 'cyberpunk-loading-bar');
    expect(barCheck.passed).toBe(false);
  });

  test('returns checks object with mobile, brand, dialect arrays', () => {
    const result = evaluateQuality(validHtml, strategy);
    expect(Array.isArray(result.checks.mobile)).toBe(true);
    expect(Array.isArray(result.checks.brand)).toBe(true);
    expect(Array.isArray(result.checks.dialect)).toBe(true);
  });
});

// ── FEATURE_UNIVERSE ───────────────────────────────────────────────────────
describe('FEATURE_UNIVERSE', () => {
  test('has hook_formula, tone, visual_theme arrays', () => {
    expect(Array.isArray(FEATURE_UNIVERSE.hook_formula)).toBe(true);
    expect(Array.isArray(FEATURE_UNIVERSE.tone)).toBe(true);
    expect(Array.isArray(FEATURE_UNIVERSE.visual_theme)).toBe(true);
  });

  test('each dimension has at least 2 values (mutation needs alternatives)', () => {
    expect(FEATURE_UNIVERSE.hook_formula.length).toBeGreaterThanOrEqual(2);
    expect(FEATURE_UNIVERSE.tone.length).toBeGreaterThanOrEqual(2);
    expect(FEATURE_UNIVERSE.visual_theme.length).toBeGreaterThanOrEqual(2);
  });
});
