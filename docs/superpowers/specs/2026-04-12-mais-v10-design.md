# MAIS v10 — Morph Autonomous Intelligence System
**Design Spec** | 2026-04-12 | Status: Approved

---

## Overview

MAIS v10 is a recursive, self-evolving content factory for Morph Solutions and Morph Studio. It replaces the previous graphify-based 6-step loop with a Bayesian Thompson Sampling engine that learns from real Meta analytics and an internal quality gate (the Xion Observer). The system operates across two independent workspaces (`solutions/` and `studio/`), each with its own `brain_state.json` and strategy vocabulary.

**Graphify is removed entirely.** The Bayesian brain is the single source of truth for memory and strategy selection.

---

## Architecture

### What Changes vs. What Stays

| File | Action |
|---|---|
| `scripts/fetchAnalytics.js` | Overhauled — adds visual cache, outputs `truth.json` |
| `scripts/pushToFirebase.js` | Overhauled — adds Gatekeeper, autonomous rewriter, archive cleanup |
| `scripts/firebaseInit.js` | No change |
| `scripts/render.js` | No change |
| `design_system.md` | No change at setup — overwritten at runtime by autonomous rewriter only |
| `social_media_strategy.md` | No change at setup — used as seed source only |
| `CLAUDE.md` | Overwritten in both workspaces |

### New Files (both workspaces, duplicated — no shared module)

```
<workspace>/
├── scripts/
│   ├── logic.js           Bayesian engine + Xion Observer + FEATURE_UNIVERSE
│   ├── updateMemory.js    Bayesian update: truth.json → brain_state.json
│   └── syncEnv.js         One-time setup: reads morph-website/.env.local → .env
├── memory/
│   └── brain_state.json   v10 schema, pre-seeded strategy_pool
├── archive/
│   └── index.json         Post-mortem log (auto-created on first push)
├── raw_analytics/
│   └── visual_cache/      Top-5 Slide 1 images from Meta (downloaded by fetchAnalytics)
└── runPipeline.js         Master orchestrator (--subject, --dry-run)
```

### Full Execution Flow

```
node runPipeline.js --subject "POS Systems" [--dry-run]
         │
         ├─ 1. fetchAnalytics()   → raw_analytics/truth.json
         │                          raw_analytics/visual_cache/ (top 5 slide 1 images)
         │
         ├─ 2. updateMemory()     → brain_state.json (Bayesian update + entropy recalc)
         │
         ├─ 3. Thompson Sample    → picks best strategy from strategy_pool
         │
         ├─ 4. Mutate (if entropy > 0.7) → evolves one feature: Hook | Tone | Theme
         │                                  new strategy appended to pool (alpha:2, beta:2)
         │
         └─ 5. Write output/decision.json
                    │
                    ▼
            Claude reads decision.json + design_system.md → generates carousel.html
                    │
                    ▼
            node scripts/render.js     → output/01.png, 02.png ...
                    │
                    ▼
            node scripts/pushToFirebase.js
                    ├─ Gate 1: Xion Observer scores HTML  (< 0.8 → EXIT 1)
                    ├─ Gate 2: Autonomous rewriter        (> 85% win rate over 10+ posts → update design_system.md)
                    ├─ Gate 3: Push PNGs + Firestore doc
                    └─ Forensic Cleanup: move carousel.html + output/*.png → archive/<runId>/
```

---

## Section 1 — Infrastructure

### Packages to Add (both workspaces)
```
npm install axios minimist
```
(`firebase-admin`, `puppeteer`, `dotenv` already installed)

### New Directories
```
memory/
archive/
raw_analytics/visual_cache/
```

### `.env` Setup — `scripts/syncEnv.js`
A one-time setup script. Reads `D:/workspace/morph-website/.env.local`, extracts relevant keys (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `META_GRAPH_API_KEY`, `META_IG_ACCOUNT_ID`), and writes them to the workspace `.env`. Secrets never pass through Claude — run manually:
```
node scripts/syncEnv.js
```

---

## Section 2 — Logic Engine (`scripts/logic.js`)

### Exports
- `thompsonSample(strategyPool)` — Beta distribution sampling via Marsaglia-Tsang gamma method (no external deps)
- `scorePost(reach, shares, comments, likes)` — composite scorer
- `updateBelief(strategy, score)` — Bayesian update with Safety Floor
- `evaluateQuality(html, strategy)` — Xion Observer heuristic scanner
- `FEATURE_UNIVERSE` — constant defining mutation vocabulary per workspace

### Thompson Sampler
```
Beta(α, β) ≈ Gamma(α) / (Gamma(α) + Gamma(β))
Gamma sampled via Marsaglia-Tsang + Box-Muller for normal draws
```
Selects the strategy with the highest sampled value. High-confidence strategies converge tightly; uncertain strategies (α+β near 4, i.e. fresh seeds) stay in exploration.

### Scorer
```js
score = (Math.log1p(reach) * 0.4) + (shares * 0.3) + (comments * 0.2) + (likes * 0.1)
```
Unbounded. A post with 10k reach + 500 shares scores ~17. This is intentional — viral posts rapidly dominate the pool.

### Belief Update (with Bayesian Safety Floor)
```js
strategy.alpha += score * 0.8
strategy.beta  += (1 - score) * 0.2
strategy.alpha  = Math.max(1, strategy.alpha)   // Safety Floor
strategy.beta   = Math.max(1, strategy.beta)    // Safety Floor
```
The Safety Floor prevents α or β from dropping below 1.0. A Beta(< 1, < 1) distribution is U-shaped and numerically unstable — this constraint enforces a "Stable Belief" at all times.

### Xion Observer — `evaluateQuality(html, strategy)`
Returns `{ score: 0–1, checks: [...], passed: boolean }`. Pure heuristic, no network calls.

| Category | Weight | Checks |
|---|---|---|
| **Mobile-Friendly CSS** | 33% | 1080×1350 slide dimensions present, font-size ≥ 36px, cyberpunk loading bar animation, no horizontal overflow |
| **Xion Brand Alignment** | 33% | Morph-Cyan (`#00AEEF`) or Studio-Cyan (`#00F0FF`) present, `backdrop-filter` glassmorphism, dark background (`#050505`), gradient usage |
| **Jordanian Tech-Levantine** | 34% | Arabic Unicode (`\u0600–\u06FF`) present, bilingual content (AR + EN), identity-challenge hook patterns, **`dir="rtl"` on `<html>` or `<main>` tag** |

**RTL is a Quality Violation if absent.** Arabic text without `dir="rtl"` ruins typography and punctuation flow — treated as a failed check regardless of other scores.

`passed = score >= 0.8`. If `!passed`, caller exits with code 1 and prints exactly which checks failed.

### FEATURE_UNIVERSE Constant

**Solutions:**
```js
const FEATURE_UNIVERSE = {
  hook_formula: ['Identity Threat', 'Hard Stat', 'Damning Question', 'Contrast Setup'],
  tone:         ['Ruthless', 'Analytical', 'Narrative'],
  visual_theme: ['Neon Glitch', 'Dark Minimal', 'Cyberpunk Grid', 'Void Cinematic'],
};
```

**Studio:**
```js
const FEATURE_UNIVERSE = {
  hook_formula: ['Identity Threat', 'Market Obsolescence', 'Damning Question', 'Hard Stat', 'Contrast Setup'],
  tone:         ['Ruthless', 'Cinematic', 'Authority'],
  visual_theme: ['Cinematic Spotlight', 'Theatrical Void', 'Neon Lens', "Director's Cut"],
};
```

---

## Section 3 — Analytics & Truth Pipeline

### `scripts/fetchAnalytics.js` (overhauled)

**Changes from current:**
- Firestore scope: last 50 posts ordered by `createdAt desc` (was: all posts)
- Meta fields: `reach`, `shares`, `comments` (was: reach, impressions, saved, comments, shares)
- Output: `raw_analytics/truth.json` (was: `data.json`)
- New: Visual Cache — top 5 posts by composite score, downloads `slides[0].storageUrl` via axios into `raw_analytics/visual_cache/<rank>-<postId>.png`
- New: `is_experiment` boolean extracted from Firestore and included in each post object
- New: `hook` and `visual_theme` extracted from `ai_metadata` and included in `topPosts`

**`truth.json` shape:**
```json
{
  "generatedAt": "2026-04-12T...",
  "posts": [
    {
      "postId": "...",
      "docId": "...",
      "caption": "...",
      "strategyId": "...",
      "is_experiment": false,
      "reach": 5000,
      "shares": 120,
      "comments": 45,
      "score": 7.23,
      "observer_score": 0.91,
      "slideImagePath": null
    }
  ],
  "topPosts": [
    {
      "rank": 1,
      "postId": "...",
      "score": 14.1,
      "hook": "Still paying humans to do what a script handles in 3 seconds?",
      "visual_theme": "Neon Glitch",
      "slideImagePath": "./raw_analytics/visual_cache/1-abc123.png"
    }
  ]
}
```

`slideImagePath` is `null` on all posts except the top 5 where it points to the local cached image.

### `scripts/updateMemory.js` (new)

1. Loads `truth.json` and `brain_state.json`
2. For each post with a `strategyId` matching a pool entry:
   - If Meta data (`reach`, `shares`, `comments`) is available: compute score via `scorePost()`, run `updateBelief()`
   - **If Meta data is not yet available** (post too new): use `observer_score` as internal reward — `updateBelief(strategy, observer_score)`. This is the Observer Score Feedback Loop: the system learns your quality bar before the public weighs in.
3. Recalculates `system_entropy` using normalized Shannon entropy:
   ```
   winRate_i      = alpha_i / (alpha_i + beta_i)
   p_i            = winRate_i / sum(winRates)
   H              = -sum(p_i * log(p_i))
   system_entropy = H / log(n)     // normalized to [0,1]
   ```
4. **Zero-division / Cold Start fix**: if `strategy_pool.length <= 1`, skip formula, hardcode `system_entropy = 1.0` (forces RESEARCH mode to generate strategy #2)
5. **Low signal guard**: if fewer than 3 posts have new data since last update, leave `system_entropy` unchanged and set `lowSignalWarning: true` in `brain_state.json`
6. Sets `mode: "RESEARCH"` if `system_entropy > 0.7`, else `mode: "EXPLOIT"`
7. Writes updated `brain_state.json`

---

## Section 4 — Master Orchestrator (`runPipeline.js`)

### CLI
```
node runPipeline.js --subject "POS Systems" [--dry-run]
```

`--subject` is required. `--dry-run` writes all intermediate files (`truth.json`, `brain_state.json`, `decision.json`) for inspection but `pushToFirebase.js` skips all Firebase writes and archive cleanup.

### Pipeline Steps

1. `await fetchAnalytics({ dryRun })`
2. `await updateMemory({ dryRun })`
3. Read `brain_state.json` — get `mode`, `system_entropy`, `strategy_pool`
4. `selectedStrategy = thompsonSample(strategyPool)` — log the raw `sampled_value`
5. **RESEARCH mode mutation** (if `system_entropy > 0.7`):
   - Pick one feature to mutate: `Hook | Tone | Theme` (random selection)
   - Replacement value drawn from `FEATURE_UNIVERSE` — excludes current value (no no-op mutations)
   - Clone selected strategy, replace feature, assign new `id`, set `alpha: 2, beta: 2`, mark `is_experiment: true`
   - Append to `strategy_pool` in `brain_state.json`
   - Use mutated strategy for this run
6. Write `output/decision.json`

### `decision.json` Shape
```json
{
  "runId": "2026-04-12T10-30-00-000Z",
  "subject": "POS Systems",
  "dry_run": false,
  "mode": "RESEARCH",
  "system_entropy": 0.81,
  "selected_strategy": {
    "id": "strat-003",
    "name": "Identity Threat — Ruthless — Neon Glitch",
    "hook_formula": "Identity Threat",
    "tone": "Ruthless",
    "visual_theme": "Neon Glitch",
    "alpha": 4.2,
    "beta": 2.1,
    "win_rate": 0.67,
    "is_experiment": false,
    "sampled_value": 0.724
  },
  "mutation": {
    "feature": "Hook",
    "original": "Identity Threat",
    "mutated": "Hard Stat",
    "new_strategy_id": "strat-006"
  },
  "top_posts": [
    {
      "rank": 1,
      "score": 14.1,
      "hook": "Still paying humans to do what a script handles in 3 seconds?",
      "visual_theme": "Neon Glitch",
      "slideImagePath": "./raw_analytics/visual_cache/1-abc123.png"
    }
  ],
  "generation_instructions": {
    "dimensions": "1080x1350",
    "language": "Jordanian Tech-Levantine",
    "dialect_nuance": "Elite Jordanian Tech-Levantine (Avoid formal Fusha, use professional Amman startup tone)",
    "copywriting_rules": {
      "slide1_max_words": 10,
      "body_max_lines": 3,
      "body_max_words_per_sentence": 8,
      "final_slide": "CTA + Morph branding, action-first"
    }
  }
}
```

`mutation` is `null` in EXPLOIT mode.

---

## Section 5 — Uploader & Gatekeeper (`scripts/pushToFirebase.js`)

Three sequential gates. A failure at any gate exits before the next gate runs.

### Gate 1 — Xion Observer
Reads `carousel.html` and `output/decision.json`. Calls `evaluateQuality()`.
- Score ≥ 0.8 → proceed
- Score < 0.8 → print precise failure report (which checks failed, category scores), `process.exit(1)`

In dry-run: Observer always runs. Prints full score + check breakdown. Does not skip.

### Gate 2 — Autonomous Rewriter (Golden Standard Overwrite)
Reads `brain_state.json` audit trail. For each feature dimension (`hook_formula`, `tone`, `visual_theme`):
- Counts posts using each feature value that have been scored
- Calculates win rate: wins = posts with score above all-time median
- **Trigger condition**: ≥ 10 scored posts AND win rate > 85%

**On trigger — two-part write to `design_system.md`:**
1. **Overwrite** the "Current Standards" section at the top of the file with the winning rule
2. **Append** a brief dated justification to the `## Analytics Evolution Log` section:
```markdown
## [2026-04-12] — "Neon Glitch" established as primary visual standard
- Signal: 91% win rate across 14 posts (above median threshold)
- Retired: "Dark Minimal" (43% win rate)
```

In dry-run: Prints what would be overwritten and appended. Does not write.

### Gate 3 — Push to Firebase
Uploads `output/*.png` to Firebase Storage. Creates Firestore document:
```json
{
  "type": "carousel",
  "platform": "instagram",
  "createdAt": "...",
  "status": "pending",
  "runId": "...",
  "slides": [...],
  "ai_metadata": {
    "strategy_id": "strat-003",
    "hook_formula": "Identity Threat",
    "tone": "Ruthless",
    "visual_theme": "Neon Glitch",
    "is_experiment": false,
    "subject": "POS Systems",
    "observer_score": 0.91,
    "system_entropy": 0.81,
    "mode": "RESEARCH"
  },
  "metaPostId": null
}
```

In dry-run: Prints full document, skips upload and Firestore write. Exits 0.

### Forensic Cleanup (successful push only)
```
archive/<runId>/
    carousel.html
    01.png, 02.png, ...
```
`output/` is cleared. `carousel.html` is removed from workspace root.
On failure or dry-run: nothing touched. Output files remain for inspection and retry.

### `archive/index.json` Entry
Appended on every successful push:
```json
{
  "runId": "2026-04-12T10-30-00-000Z",
  "date": "2026-04-12",
  "subject": "POS Systems",
  "strategy_id": "strat-003",
  "strategy_name": "Identity Threat — Ruthless — Neon Glitch",
  "sampled_value": 0.724,
  "observer_score": 0.91,
  "is_experiment": false,
  "mode": "RESEARCH",
  "archived_path": "archive/2026-04-12T10-30-00-000Z/"
}
```

`subject` + `sampled_value` enable Contextual Drift detection — check if the system is over-exploiting one subject while ignoring others.

---

## Section 6 — CLAUDE.md System Law

### New CLAUDE.md — Solutions

```markdown
# MAIS v10 — Solutions Workspace

## The Execution Loop

### STEP 1 — RUN PIPELINE
node runPipeline.js --subject "<topic>"
Writes output/decision.json.

### STEP 2 — READ INTELLIGENCE
Read: output/decision.json  (strategy, hook, tone, visual theme, top performers + slide images)
Read: design_system.md      (Current Standards section is always law)

### STEP 3 — GENERATE carousel.html
Mandatory standards (Xion Observer enforces — non-negotiable):
- 1080×1350px per .slide div
- <html dir="rtl"> always present
- Cyberpunk loading bar on every slide
- Glassmorphism on all text panels (backdrop-filter:blur(12px))
- 72px+ headlines, 36px+ body, Inter/Helvetica
- Language: Elite Jordanian Tech-Levantine — never Fusha, never formal MSA
- Slide 1 hook: ≤10 words, derived from decision.json → selected_strategy.hook_formula
- Body: one idea per slide, max 3 lines, 8 words/sentence
- Final slide: CTA + Morph Solutions branding, action-first
- Characters (Wael/Yazan/Xion): use only if design_system.md Current Standards confirms data-validated

### STEP 4 — RENDER
node scripts/render.js

### STEP 5 — PUSH & GATE
node scripts/pushToFirebase.js
If Xion Observer score < 0.8: read failure report, fix carousel.html, rerun Step 5.
```

### New CLAUDE.md — Studio
Identical structure. Differences:
- No characters (no Wael/Yazan/Xion)
- Pillars: AI Videos, Branding, Logo Design
- Visual tone: Cinematic authority — theatrical lighting, scale domination, analog-meets-digital

---

## Section 7 — Pre-seeded `brain_state.json`

### v10 Schema
```json
{
  "version": "10.0",
  "system_entropy": 0.8,
  "mode": "RESEARCH",
  "lowSignalWarning": false,
  "contexts": {
    "active": { "alpha_sum": 10, "beta_sum": 10 }
  },
  "strategy_pool": [ ... ],
  "audit_trail": []
}
```

### Solutions — 5 Expert Guesses (alpha:2, beta:2 each)
1. Identity Threat — Ruthless — Neon Glitch
2. Hard Stat — Analytical — Dark Minimal
3. Contrast Setup — Narrative — Cyberpunk Grid
4. Damning Question — Ruthless — Void Cinematic
5. Identity Threat — Analytical — Cyberpunk Grid

### Studio — 5 Expert Guesses (alpha:2, beta:2 each)
1. Identity Threat — Ruthless — Cinematic Spotlight
2. Market Obsolescence — Cinematic — Theatrical Void
3. Contrast Setup — Authority — Neon Lens
4. Damning Question — Ruthless — Director's Cut
5. Hard Stat — Authority — Cinematic Spotlight

---

## Decisions Log

| Decision | Choice | Reason |
|---|---|---|
| Graphify | Removed | Bayesian brain is single source of truth |
| Strategy pool init | Pre-seeded (alpha:2, beta:2) | Cold start needs a vocabulary on day one |
| Code sharing | Duplicate (Option A) | Workspaces are operated independently, may diverge |
| `.env` sync | syncEnv.js script (Option C) | Secrets never pass through Claude |
| Pipeline architecture | Async module + dry-run flag (Approach C) | Full simulation without Firebase writes on first boot |
| Entropy zero-division | Hardcode 1.0 if pool ≤ 1 strategy | log(1) = 0; single strategy is stagnant by definition |
| Belief safety floor | Math.max(1, alpha/beta) | Beta(< 1) is U-shaped and numerically unstable |
| Observer feedback | observer_score used as internal reward | System learns quality bar before public engagement |
| design_system.md rewrite | Overwrite Current Standards + append log | Prevents document bloat; top of file always authoritative |
| Archive index | Records subject + sampled_value | Enables Contextual Drift post-mortem analysis |
