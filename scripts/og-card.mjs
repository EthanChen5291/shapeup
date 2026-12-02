#!/usr/bin/env node
// Makes the link-preview card, public/og.jpg (1200x630): the landing page's headline and
// wordmark on its paper, beside the hero's head on the tan blob. It is what a shared link to
// the site shows in iMessage, Slack, X and the like (app/layout.tsx's openGraph image).
//
//   node scripts/og-card.mjs
//
// Needs the network once (Geist and Montserrat from Google Fonts). To change the words or the
// picture, edit the template below and run it again.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const PUBLIC = join(process.cwd(), 'public');
const data = (file, mime) => `data:${mime};base64,${readFileSync(join(PUBLIC, file)).toString('base64')}`;
// (Embedded, not linked: a mask image has to be same-origin, and a file: page has no origin.)
const blob = data('blob.webp', 'image/webp');
const head = data('landing_turntable/turntable_still.jpg', 'image/jpeg');
const logo = data('shapeup_logo_ui.webp', 'image/webp');
const paper = data('offwhitebg.webp', 'image/webp');

const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@700;800&family=Montserrat:wght@500;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;height:630px;overflow:hidden;font-family:'Geist',system-ui,sans-serif;color:#2a201a;background:#f6ecd8 url(${paper}) center/cover;position:relative}
.glow{position:absolute;inset:0;background:radial-gradient(60% 70% at 8% 55%, rgba(255,186,150,.42) 0%, rgba(255,186,150,0) 70%)}
.left{position:absolute;left:84px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center}
.brand{display:flex;align-items:center;gap:14px;margin-bottom:46px}
.brand img{width:66px;height:66px}
.word{font-weight:800;font-size:44px;letter-spacing:-0.045em;line-height:1}
.word em{font-style:normal;color:#d94e3a}
h1{font-weight:800;font-size:86px;line-height:1.02;letter-spacing:-0.045em}
p{margin-top:26px;font-family:'Montserrat',sans-serif;font-weight:500;font-size:29px;line-height:1.3;color:#4a3a2e}
p b{font-weight:700;color:#1d3f8f}
.art{position:absolute;right:70px;top:50%;width:470px;height:514px;transform:translateY(-50%)}
.blob{position:absolute;inset:0;background:#e8d2b4;-webkit-mask:url(${blob}) center/contain no-repeat;mask:url(${blob}) center/contain no-repeat}
.blob img{position:absolute;left:50%;top:52%;width:112%;transform:translate(-50%,-50%)}
</style></head><body>
<div class="glow"></div>
<div class="left">
  <div class="brand"><img src="${logo}" alt=""><span class="word">shape<em>up</em></span></div>
  <h1>test-drive<br>your next cut.</h1>
  <p>See any haircut on <b>your own head</b> in 3D, before the barber.</p>
</div>
<div class="art"><div class="blob"><img src="${head}" alt=""></div></div>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot();
  const out = join(PUBLIC, 'og.jpg');
  const info = await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toFile(out);
  console.log('wrote', out, `${info.width}x${info.height}`, `${info.size} bytes`);
} finally {
  await browser.close();
}
