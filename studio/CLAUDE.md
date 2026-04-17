# MAIS v10 — Studio Workspace

This file governs Claude's behavior in the **studio/** workspace.
Every time the user says **"generate a post for Studio"**, execute the full loop below without skipping steps.

---

## Studio Pillars
- AI Videos
- Branding
- Logo Design

---

## Visual Standards

### Asset Manifest (Mandatory — no text-based branding permitted)
| Asset | Path | Notes |
|-------|------|-------|
| **Primary Logo** | `assets/logo.png` | Used on first and last slides of every carousel |
| **Brand Mark** | `assets/lense.png` | The Lens element — used as a framing element or glowing focal point |

### Carousel Asset Rules — BRANDING IS MANDATORY
> **PROTOCOL VIOLATION:** Generating any carousel slide without the primary logo on the opening and closing slides is an immediate protocol failure. The Xion Observer will reject the submission.

- **First slide (header position) & last slide (footer position):** MUST include `<img src="assets/logo.png" ... />` with `object-fit:contain` — logo must never be stretched or omitted.
- **"Theatrical Void" & "Cinematic Spotlight" themes:** Use the Lens mark (`assets/lense.png`) as a geometric framing element or glowing focal point. Example treatment: centered behind the main headline with a radial glow, or overlaid at the corner as a cinematic accent. `<img src="assets/lense.png" style="position:absolute;opacity:0.35;..." />`.

### HTML/CSS Injection Rules (enforced on every `carousel.html` generation)
- Reference all assets using **relative paths**: `<img src="assets/logo.png" />`, `<img src="assets/lense.png" />` — never inline base64 or absolute system paths.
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
- `output/decision.json` — your creative brief: strategy, hook formula, tone, visual theme, top-performing posts
- `design_system.md` — the **Current Standards section at the top is always law**

---

### STEP 3 — GENERATE `carousel.html`
Write `carousel.html` to the workspace root.

**Non-negotiable standards (Xion Observer enforces all of these):**
- Each slide: `<div class="slide" style="width:1080px;height:1350px;position:relative;overflow:hidden;">`
- `<html dir="rtl">` — mandatory. Non-negotiable.
- Cyberpunk loading bar on **every** slide:
  ```html
  <div style="position:absolute;bottom:0;left:0;width:100%;height:4px;background:linear-gradient(90deg,#00F0FF,#8A2BE2,#00F0FF);background-size:200%;animation:loadbar 2s linear infinite;"></div>
  <style>@keyframes loadbar{0%{background-position:0%}100%{background-position:200%}}</style>
  ```
- Glassmorphism on all text panels: `backdrop-filter:blur(12px);background:rgba(5,5,5,0.55);border:1px solid rgba(0,240,255,0.1);`
- Typography: 84px+ headlines, 32px+ body, Inter/Helvetica sans-serif
- Colors: Studio-Cyan `#00F0FF`, Cinematic Black `#050505`, Stark White `#FFFFFF`
- **No characters** — no Wael, Yazan, or Xion. Use abstract visuals, mockups, cinematography elements
- **Visual tone:** Cinematic authority. Theatrical lighting. Scale domination. Analog-meets-digital. No soft UI, no pastels.
- **Language:** Governed by `decision.json → language_mode`. You MUST follow it exactly — no overrides:
  - `Arabic` → **Classical Arabic (Al-Fusha) ONLY.** High-Tech Institutional tone — eloquent, powerful, futuristic. Use sophisticated vocabulary: 'الذكاء الاصطناعي الفائق', 'بنية تحتية رقمية', 'تحويل جذري'. Punctuation must follow standard Arabic rules (Arabic question mark `؟`). Do NOT use colloquial Jordanian, Levantine, or any regional dialect.
  - `English` → Sharp, Visionary Global English. Bold and cinematic. Speaks to visual transformation. No filler words.
  - `Bilingual` → Clean 50/50 split. Arabic slides in Classical Al-Fusha (High-Tech Institutional), English slides in Sharp Visionary tone. No language mixing within a single slide.
  - Maintain cinematic authority and high-tech tone regardless of the chosen language.
- Slide 1 hook: ≤10 words, derived from `decision.json → selected_strategy.hook_formula`
- Body slides: one idea per slide, max 3 lines, 8 words per sentence
- Final slide: CTA + Morph Studio branding, action-first phrasing

**When `decision.json → mode` is `RESEARCH`:** The selected strategy is an experiment. Execute it faithfully.

---

### STEP 3B — CAPTION PROTOCOL (Bilingual Copywriting Module)

Immediately after writing `carousel.html`, you MUST generate the following three items and write them to `post_manifest.json` at the workspace root.

1. **Arabic Caption (`caption_ar`):** A high-converting caption in **Classical Arabic (Al-Fusha)**. High-Tech Institutional tone — eloquent, powerful, futuristic. Use sophisticated vocabulary and standard Arabic punctuation. Max 3 sentences.

2. **English Caption (`caption_en`):** A visionary, sharp English caption. Bold and concise. Speaks to transformation, creativity, or the cinematic work being showcased. Max 2 sentences.

3. **Hashtags (`hashtags`):** Exactly **5** relevant hashtags as an array. Mix brand (`#MorphStudio`), industry, and reach tags.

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

---

### STEP 5 — PUSH & GATE
```
node scripts/pushToFirebase.js
```
If Xion Observer score < 0.8: read the failure report, fix `carousel.html`, re-run render, re-push.

---

## The Law
1. Never skip steps
2. Never push without passing the Xion Observer (score ≥ 0.8)
3. The `design_system.md` **Current Standards section** is always authoritative
4. `decision.json` is the single source of truth for every generation decision
5. `dir="rtl"` on the HTML element is non-negotiable
6. `post_manifest.json` MUST be written after every carousel generation — `caption_ar`, `caption_en`, and `hashtags` are mandatory fields before pushing
7. **Division Isolation (non-negotiable):** You are strictly locked to the **Studio** division. You are forbidden from referencing or querying data that does not carry `division: "studio"`. All Bayesian updates and Thompson Samples must be performed on the local `brain_state.json`, which is filtered exclusively by the Studio division tag. Cross-division contamination is a critical failure.
