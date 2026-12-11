/**
 * Checks that Gemini works with the key in .env: reads three sample requests and the
 * made-up sample CNIC in /samples. Run from the project root: npm run check:gemini
 * (on the server: docker exec kaarigar node server/src/scripts/check-gemini.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.ts';
import { geminiEnabled, geminiStatus } from '../services/gemini.ts';
import { parseJobText } from '../services/ai.ts';
import { readCardFront, readIdentity } from '../services/cardReader.ts';

if (!geminiEnabled()) {
  console.log('GEMINI_API_KEY is not set. Put it in the .env file at the project root (never in the code).');
  process.exit(1);
}

let failed = false;
const t0 = Date.now();
console.log('Reading requests:');
for (const text of ['kitchen ka nalka leak ho raha hai abhi', 'AC thanda nahi kar raha', 'پنکھا نہیں چل رہا', 'darwaza band nahi hota']) {
  const r = await parseJobText(text);
  if (r.source !== 'gemini') failed = true;
  console.log(`  ${r.source === 'gemini' ? 'OK  ' : 'FAIL'} "${text}" -> ${r.category}/${r.taskKey ?? '-'}, ${r.urgency}, "${r.title.en}" (${r.source})`);
}

const dir = path.join(ROOT, 'samples');
if (fs.existsSync(path.join(dir, 'cnic-front.png'))) {
  const img = (n: string) => ({ data: fs.readFileSync(path.join(dir, n)), mime: 'image/png' });
  try {
    const card = await readCardFront(img('cnic-front.png'));
    console.log('\nCard front (sample):', JSON.stringify(card));
    const id = await readIdentity(img('cnic-front.png'), img('cnic-back.png'), img('selfie.png'));
    console.log('Identity check (sample):', JSON.stringify({ selfie: id.selfie, concerns: id.concerns, isCnicFront: id.front.isCnicFront }));
  } catch (e) {
    failed = true;
    console.log('\nFAIL card reading:', (e as Error).message);
  }
} else {
  console.log('\n(no /samples folder here, card reading skipped)');
}

const s = geminiStatus();
console.log(`\nModel: ${s.model ?? 'none answered'} · ${Date.now() - t0} ms${s.lastError ? ` · last error: ${s.lastError}` : ''}`);
console.log(failed ? 'Gemini is NOT working; the app will use its non-AI fallbacks.' : 'Gemini works.');
process.exit(failed ? 1 : 0);
