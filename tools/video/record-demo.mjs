import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const ROOT = process.cwd();
const MANUAL_DIR = path.join(ROOT, 'public', 'manual');
const MEDIA_DIR = path.join(ROOT, 'public', 'media');
const VIDEO_OUT_DIR = path.join(ROOT, 'tools', 'video', 'out');

fs.mkdirSync(MANUAL_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(VIDEO_OUT_DIR, { recursive: true });

async function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
    recordVideo: {
      dir: VIDEO_OUT_DIR,
      size: { width: 360, height: 780 },
    },
  });

  const page = await context.newPage();

  // Scene 1: Mode Chooser
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByTestId('mode-lang-hi').click();
  await pause(1200);
  await page.screenshot({ path: path.join(MANUAL_DIR, 'step-mode.png') });
  await page.getByTestId('mode-select-simple-btn').click();
  await page.getByTestId('simple-home-view').waitFor({ state: 'visible' });
  await pause(1000);

  // Skip tour and seed demo data for clean walkthrough
  const skipTour = page.getByTestId('simple-tour-skip');
  if (await skipTour.isVisible()) {
    await skipTour.click();
  }
  await page.getByTestId('simple-demo-toggle').click();
  await pause(1200);
  await page.screenshot({ path: path.join(MANUAL_DIR, 'step-home.png') });
  await page.screenshot({ path: path.join(MEDIA_DIR, 'guide-poster.png') });

  // Scene 2: First Sale
  await page.getByTestId('simple-btn-sale').click();
  await page.getByTestId('simple-form-sale').waitFor({ state: 'visible' });
  await page.getByTestId('simple-trade-amount').fill('550');
  await pause(900);
  await page.screenshot({ path: path.join(MANUAL_DIR, 'step-sale.png') });
  await page.getByTestId('simple-trade-submit').click();
  await page.getByTestId('simple-home-view').waitFor({ state: 'visible' });
  await pause(900);

  // Scene 3 & 4: Money Received
  await page.getByTestId('simple-btn-receipt').click();
  await page.getByTestId('simple-form-receipt').waitFor({ state: 'visible' });
  await page.getByTestId('simple-money-amount').fill('200');
  await pause(800);
  await page.getByTestId('simple-money-submit').click();
  await page.getByTestId('simple-home-view').waitFor({ state: 'visible' });
  await pause(800);

  // Scene 5: Goods & Service
  await page.getByTestId('simple-btn-items').click();
  await page.getByTestId('simple-items-view').waitFor({ state: 'visible' });
  await pause(1000);
  await page.screenshot({ path: path.join(MANUAL_DIR, 'step-items.png') });
  await page.getByRole('button', { name: /होम पर वापस|Back to Home/ }).click();
  await page.getByTestId('simple-home-view').waitFor({ state: 'visible' });

  // Scene 6: Bank Statement View
  await page.getByTestId('simple-btn-bank').click();
  await page.getByTestId('simple-bank-view').waitFor({ state: 'visible' });
  await pause(1000);
  await page.screenshot({ path: path.join(MANUAL_DIR, 'step-bank.png') });
  await page.getByRole('button', { name: /होम पर वापस|Back to Home/ }).click();
  await pause(700);

  const video = page.video();
  await context.close();
  await browser.close();

  if (video) {
    const srcPath = await video.path();
    const outPath = path.join(VIDEO_OUT_DIR, 'screen-recording.webm');
    fs.copyFileSync(srcPath, outPath);
    const publicWebm = path.join(MEDIA_DIR, 'hisaabpro-aasaan-guide-hi.webm');
    fs.copyFileSync(srcPath, publicWebm);
    const sizeKb = (fs.statSync(publicWebm).size / 1024).toFixed(1);
    console.log(`Saved mobile walkthrough recording: ${publicWebm} (${sizeKb} kB)`);
  }

  fs.copyFileSync(
    path.join(ROOT, 'tools', 'video', 'subtitles.hi.vtt'),
    path.join(MEDIA_DIR, 'hisaabpro-aasaan-guide-hi.vtt')
  );
  console.log('Captured manual screenshots + poster + Hindi VTT subtitles.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
