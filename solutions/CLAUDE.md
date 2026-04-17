# MAIS v10 — Solutions Workspace

This file governs Claude's behavior in the **solutions/** workspace.
Every time the user says **"generate a post for Solutions"**, execute the full loop below without skipping steps.

---

## Solutions Pillars
- Custom App Dev
- Digital Transformation
- POS/Enterprise Systems
- AI & Automation

## Characters
| Name  | Archetype            | Assets    | Use When                                    |
|-------|----------------------|-----------|---------------------------------------------|
| Wael  | The Legacy Burden    | `wael/`   | Pain slides, "before" scenarios             |
| Yazan | The Manual Grind     | `yazan/`  | Problem slides, relatable struggle          |
| Xion  | The Autonomous Ideal | `xion/`   | Solution reveals, CTA, transformation       |

**Data rule:** Only use characters if `design_system.md` Current Standards section confirms they drive engagement.

---

## Visual Standards

### Asset Manifest (Mandatory — no text-based branding permitted)
| Asset | Path | Notes |
|-------|------|-------|
| **Primary Logo** | `assets/logo.png` (or `.svg`) | Used on first and last slides of every carousel |
| **Brand Mark** | `assets/earth.png` | The Earth element — used as a subtle background watermark or corner accent on value slides |
| **Character — Wael** | `assets/wael/` | Absolute-positioned over UI overlays |
| **Character — Yazan** | `assets/yazan/` | Absolute-positioned over UI overlays |
| **Character — Xion** | `assets/xion/` | Absolute-positioned over UI overlays |

### Carousel Asset Rules — BRANDING IS MANDATORY
> **PROTOCOL VIOLATION:** Generating any carousel slide without the primary logo on the opening and closing slides is an immediate protocol failure. The Xion Observer will reject the submission.

- **First slide (header position) & last slide (footer position):** MUST include `<img src="assets/logo.png" ... />` with `object-fit:contain` — logo must never be stretched or omitted.
- **Value slides:** Include the Earth mark (`assets/earth.png`) as a geometric background element or glowing watermark: `<img src="assets/earth.png" style="position:absolute;opacity:0.12;..." />` (or similar low-opacity treatment).

### HTML/CSS Injection Rules (enforced on every `carousel.html` generation)
- Reference all assets using **relative paths**: `<img src="assets/logo.png" />`, `<img src="assets/earth.png" />`, `<img src="assets/wael/pose.png" />`, etc. — never inline base64 or absolute system paths.
- **Character positioning:** Use CSS `position:absolute` with explicit `top`/`left`/`right`/`bottom` and `width`/`height` to align characters precisely with the high-tech UI overlays. Example:
  ```html
  <img src="assets/wael/pose.png" style="position:absolute;bottom:0;right:80px;width:420px;object-fit:contain;" />
  ```
- **Logo sizing:** Always render with `object-fit:contain` and a fixed `width`/`height` so it is sharp and never distorted. Example:
  ```html
  <img src="assets/logo.png" style="position:absolute;top:40px;left:40px;width:180px;height:auto;object-fit:contain;" />
  ```

---

## The Execution Loop

### STEP 1 — RUN PIPELINE
```
node runPipeline.js --subject "<topic>"
```
Fetches analytics, updates the Bayesian brain, selects a strategy, and writes `output/decision.json`.

---

### STEP 2 — READ INTELLIGENCE
Read both files before writing a single line of HTML:
- `output/decision.json` — your creative brief: strategy, hook formula, tone, visual theme, top-performing posts with slide images
- `design_system.md` — the **Current Standards section at the top is always law**. If it has been auto-updated, those rules override all defaults below.

---

### STEP 3 — GENERATE `carousel.html`
Write `carousel.html` to the workspace root.

**Non-negotiable standards (Xion Observer enforces all of these):**
- Each slide: `<div class="slide" style="width:1080px;height:1350px;position:relative;overflow:hidden;">`
- `<html dir="rtl">` — mandatory. Omitting this is an immediate quality violation.
- Cyberpunk loading bar on **every** slide:
  ```html
  <div style="position:absolute;bottom:0;left:0;width:100%;height:4px;background:linear-gradient(90deg,#00AEEF,#8A2BE2,#00AEEF);background-size:200%;animation:loadbar 2s linear infinite;"></div>
  <style>@keyframes loadbar{0%{background-position:0%}100%{background-position:200%}}</style>
  ```
- Glassmorphism on all text panels: `backdrop-filter:blur(12px);background:rgba(5,5,5,0.55);border:1px solid rgba(0,174,239,0.15);`
- Typography: 72px+ headlines, 36px+ body, Inter/Helvetica sans-serif
- Colors: Morph-Cyan `#00AEEF`, Morph-Purple `#8A2BE2`, Void-Black `#050505`
- **Language:** Governed by `decision.json → language_mode`. You MUST follow it exactly — no overrides:
  - `Arabic` → **Classical Arabic (Al-Fusha) ONLY.** High-Tech Institutional tone — eloquent, powerful, futuristic. Use sophisticated vocabulary: 'الذكاء الاصطناعي الفائق', 'بنية تحتية رقمية', 'تحويل جذري'. Punctuation must follow standard Arabic rules (Arabic question mark `؟`). Do NOT use colloquial Jordanian, Levantine, or any regional dialect.
  - `English` → Sharp, Visionary Global English. Bold and concise. Speaks to transformation and innovation. No filler words.
  - `Bilingual` → Clean 50/50 split. Arabic slides in Classical Al-Fusha (High-Tech Institutional), English slides in Sharp Visionary tone. No language mixing within a single slide.
  - Maintain high-tech, elite tone regardless of the chosen language.
- Slide 1 hook: ≤10 words, derived from `decision.json → selected_strategy.hook_formula`
- Body slides: one idea per slide, max 3 lines, 8 words per sentence
- Final slide: CTA + Morph Solutions branding, action-first phrasing

**When `decision.json → mode` is `RESEARCH`:** The selected strategy is an experiment (`is_experiment: true`). Execute it faithfully — the system is testing a new combination.

**Top posts reference:** `decision.json → top_posts` contains the hook, visual theme, and local slide image paths of the top 5 performers. Use them as visual and copywriting references.

---

### STEP 3B — CAPTION PROTOCOL (Bilingual Copywriting Module)

Immediately after writing `carousel.html`, you MUST generate the following three items and write them to `post_manifest.json` at the workspace root.

1. **Arabic Caption (`caption_ar`):** A high-converting caption in **Classical Arabic (Al-Fusha)**. High-Tech Institutional tone — eloquent, powerful, futuristic. Use sophisticated vocabulary and standard Arabic punctuation. Max 3 sentences.

2. **English Caption (`caption_en`):** A visionary, sharp English caption. Bold and concise. Speaks to transformation, innovation, or the problem being solved. Max 2 sentences.

3. **Hashtags (`hashtags`):** Exactly **5** relevant hashtags as an array. Mix brand (`#MorphSolutions`), industry, and reach tags.

**MANIFEST PROTOCOL — write `post_manifest.json` before Step 5:**

```json
{
  "caption_ar": "...",
  "caption_en": "...",
  "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4", "#tag5"]
}
```

The push script reads `caption_ar`, `caption_en`, and `hashtags` directly from this file and will hard-fail if it is missing.

---

### STEP 4 — RENDER
```
node scripts/render.js
```
Reads `carousel.html`, screenshots each `.slide` div at 1080×1350, saves `output/01.png`, `output/02.png`, etc.

---

### STEP 5 — PUSH & GATE
```
node scripts/pushToFirebase.js
```
The Xion Observer will score your HTML. If score < 0.8:
1. Read the printed failure report carefully — it lists exactly which checks failed
2. Fix `carousel.html` to address the failures
3. Re-run `node scripts/render.js`
4. Re-run `node scripts/pushToFirebase.js`

The post enters Firestore with `status: "pending"` and becomes `status: "reviewed"` only after human approval.

---

## The Law
1. Never skip steps
2. Never push without passing the Xion Observer (score ≥ 0.8)
3. The `design_system.md` **Current Standards section** is always authoritative — it auto-updates based on what wins
4. `decision.json` is the single source of truth for every generation decision
5. `dir="rtl"` on the HTML element is non-negotiable
6. `post_manifest.json` MUST be written after every carousel generation — `caption_ar`, `caption_en`, and `hashtags` are mandatory fields before pushing
7. **Division Isolation (non-negotiable):** You are strictly locked to the **Solutions** division. You are forbidden from referencing or querying data that does not carry `division: "solutions"`. All Bayesian updates and Thompson Samples must be performed on the local `brain_state.json`, which is filtered exclusively by the Solutions division tag. Cross-division contamination is a critical failure.
