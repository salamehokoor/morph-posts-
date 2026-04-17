const { updateBrainState } = require('../scripts/updateMemory');

// Minimal fixtures
const makeBrain = (pool) => ({
  version: '10.0',
  system_entropy: 0.8,
  mode: 'RESEARCH',
  lowSignalWarning: false,
  contexts: { active: { alpha_sum: 10, beta_sum: 10 } },
  strategy_pool: pool,
  audit_trail: [],
});

const makeTruth = (posts) => ({ generatedAt: new Date().toISOString(), posts, topPosts: [] });

describe('updateBrainState', () => {
  test('updates alpha/beta for a matched post with Meta data', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 2, beta: 2, hook_formula: 'Identity Threat', tone: 'Ruthless', visual_theme: 'Neon Glitch' },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-001', reach: 1000, shares: 10, comments: 5, is_experiment: false, observer_score: 0.9 },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.strategy_pool[0].alpha).toBeGreaterThan(2);
    expect(result.audit_trail.length).toBe(1);
    expect(result.audit_trail[0].source).toBe('meta');
  });

  test('uses observer_score when Meta data is absent', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 2, beta: 2, hook_formula: 'Identity Threat', tone: 'Ruthless', visual_theme: 'Neon Glitch' },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-001', reach: null, shares: null, comments: null, observer_score: 0.91, is_experiment: false },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.strategy_pool[0].alpha).toBeGreaterThan(2);
    expect(result.audit_trail[0].source).toBe('observer');
  });

  test('skips posts with no strategyId match', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 2, beta: 2 },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-999', reach: 1000, shares: 10, comments: 5 },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.strategy_pool[0].alpha).toBe(2); // unchanged
    expect(result.audit_trail.length).toBe(0);
  });

  test('sets system_entropy=1.0 when pool has 1 strategy (zero-division fix)', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 5, beta: 2 },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-001', reach: 100, shares: 5, comments: 2, is_experiment: false },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.system_entropy).toBe(1.0);
    expect(result.mode).toBe('RESEARCH');
  });

  test('sets lowSignalWarning when fewer than 3 posts updated', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 2, beta: 2 },
      { id: 'strat-002', alpha: 2, beta: 2 },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-001', reach: 100, shares: 5, comments: 2, is_experiment: false },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.lowSignalWarning).toBe(true);
  });

  test('entropy near 1 when all strategies have equal win rates', () => {
    const pool = [1, 2, 3, 4, 5].map(i => ({
      id: `strat-00${i}`, alpha: 2, beta: 2,
    }));
    const brain = makeBrain(pool);
    const posts = pool.map((s, i) => ({
      postId: `p${i}`, strategyId: s.id,
      reach: 100, shares: 5, comments: 2, is_experiment: false,
    }));
    const truth = makeTruth(posts);
    const result = updateBrainState(brain, truth);
    expect(result.system_entropy).toBeGreaterThan(0.7);
    expect(result.mode).toBe('RESEARCH');
  });

  test('appends to audit_trail with correct fields', () => {
    const brain = makeBrain([
      { id: 'strat-001', alpha: 2, beta: 2 },
    ]);
    const truth = makeTruth([
      { postId: 'p1', strategyId: 'strat-001', reach: 500, shares: 20, comments: 10, is_experiment: true, observer_score: 0.85 },
      { postId: 'p2', strategyId: 'strat-001', reach: 200, shares: 5,  comments: 3,  is_experiment: false, observer_score: 0.9 },
      { postId: 'p3', strategyId: 'strat-001', reach: 800, shares: 30, comments: 15, is_experiment: false, observer_score: 0.88 },
    ]);
    const result = updateBrainState(brain, truth);
    expect(result.audit_trail[0].postId).toBe('p1');
    expect(result.audit_trail[0].is_experiment).toBe(true);
    expect(result.audit_trail[0]).toHaveProperty('score');
    expect(result.audit_trail[0]).toHaveProperty('updatedAt');
    expect(result.audit_trail[0]).toHaveProperty('source');
  });
});
