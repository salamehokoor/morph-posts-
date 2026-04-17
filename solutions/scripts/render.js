const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

async function main() {
  const htmlPath = path.resolve(process.cwd(), 'carousel.html');

  if (!fs.existsSync(htmlPath)) {
    throw new Error(`carousel.html not found at ${htmlPath} — generate it first.`);
  }

  const outDir = path.resolve(__dirname, '..', 'output');
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--allow-file-access-from-files',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1080, height: 1350, deviceScaleFactor: 2 });

  const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/');
  await page.goto(fileUrl, { waitUntil: 'networkidle0' });

  const slideCount = await page.evaluate(() =>
    document.querySelectorAll('.slide').length
  );

  if (slideCount === 0) {
    await browser.close();
    throw new Error('No .slide elements found in carousel.html — each slide div must have class="slide".');
  }

  console.log(`[render] Found ${slideCount} slides.`);

  for (let i = 0; i < slideCount; i++) {
    const label = String(i + 1).padStart(2, '0');
    const outPath = path.join(outDir, `${label}.png`);

    const clip = await page.evaluate((idx) => {
      const el = document.querySelectorAll('.slide')[idx];
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }, i);

    await page.screenshot({ path: outPath, clip });
    console.log(`[render] Slide ${label} → ${outPath}`);
  }

  await browser.close();
  console.log(`[render] Done. ${slideCount} PNGs saved to output/`);
}

main().catch((err) => { console.error(err); process.exit(1); });
