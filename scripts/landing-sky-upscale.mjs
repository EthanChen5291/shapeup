// The landing's sky (public/landing_grounds/sky.webp), made sharp enough for a screen of two
// pixels to one: the original (scripts/landing-grounds/sky-1600.webp, 1600x1587 and heavily
// compressed) is drawn again at twice the size by an upscaling model, and then given back its own
// colours, so that the picture is the same picture: same clouds in the same places, same blues.
//
//   node scripts/landing-sky-upscale.mjs            (needs FAL_KEY in .env.local; a few cents)
//
// The model (fal-ai/clarity-upscaler, kept close to its input: creativity 0.22, resemblance 1)
// returns cleaner edges and no compression blocks, but a touch bluer. So only its fine detail is
// kept: what it adds over its own blur is laid on the original's blur (26 px at the new size).

import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'scripts/landing-grounds/sky-1600.webp');
const key = /^FAL_KEY=(.*)$/m.exec(readFileSync(join(ROOT, '.env.local'), 'utf8'))?.[1]?.trim().replace(/^["']|["']$/g, '');
if (!key) throw new Error('FAL_KEY is not set in .env.local');

const { width, height } = await sharp(SOURCE).metadata();
const W = width * 2, H = height * 2;
const png = await sharp(SOURCE).png().toBuffer();
const answer = await fetch('https://fal.run/fal-ai/clarity-upscaler', {
  method: 'POST',
  headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    image_url: `data:image/png;base64,${png.toString('base64')}`,
    prompt: 'soft hand-painted watercolour sky, pale blue clouds, visible watercolour paper grain and brush texture, high detail',
    negative_prompt: 'photo, objects, birds, text, hard edges, noise blobs',
    upscale_factor: 2, creativity: 0.22, resemblance: 1, guidance_scale: 4, num_inference_steps: 20, enable_safety_checker: false,
  }),
});
if (!answer.ok) throw new Error(`upscale failed: ${answer.status} ${(await answer.text()).slice(0, 200)}`);
const drawn = Buffer.from(await (await fetch((await answer.json()).image.url)).arrayBuffer());

const raw = (input, soft) => { const at = sharp(input).resize(W, H, { fit: 'fill' }); return (soft ? at.blur(26) : at).removeAlpha().raw().toBuffer(); };
const [fine, fineSoft, ownSoft] = await Promise.all([raw(drawn, false), raw(drawn, true), raw(SOURCE, true)]);
const out = Buffer.alloc(fine.length);
for (let i = 0; i < fine.length; i++) out[i] = Math.min(255, Math.max(0, fine[i] + ownSoft[i] - fineSoft[i]));
const file = join(ROOT, 'public/landing_grounds/sky.webp');
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88, effort: 6 }).toFile(file);
console.log(`sky: ${W}x${H} → ${file}`);
