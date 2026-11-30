// The guest page on older iPhones: the newer browser features are taken away before the page loads, and a guest
// must still see the invitation, its photo, its confetti, and be able to answer. Runs in Chromium with an iPhone's size and touch.
// usage: node tests/e2e/oldphones.mjs <out dir>   (after `npm run build` with the mock's URL and key)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.';
const APP = 'http://127.0.0.1:3143', MOCK = 54399;
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = await startMock(MOCK, root); const sql = mock.sql;
await sql(`update events set published = true where slug = 'kidar-brit'`);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3143', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
// what each iOS version is missing, compared with today's Safari
const ERAS = [
  ['iOS 16.0 (no requestSubmit, no :has before 15.4 is not relevant here)', ['requestSubmit']],
  ['iOS 15.0–15.3 (no randomUUID, no structuredClone, no Array.at)', ['requestSubmit', 'randomUUID', 'structuredClone', 'at']],
  ['iOS 13.0–13.3 (no ResizeObserver, old media-query listeners)', ['requestSubmit', 'randomUUID', 'structuredClone', 'at', 'ResizeObserver', 'mqListener']],
  ['iOS 12.0–12.1 (no IntersectionObserver either)', ['requestSubmit', 'randomUUID', 'structuredClone', 'at', 'ResizeObserver', 'mqListener', 'IntersectionObserver']],
];
const strip = (gone) => {
  for (const g of gone) {
    if (g === 'requestSubmit') delete HTMLFormElement.prototype.requestSubmit;
    if (g === 'randomUUID' && self.crypto) Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true });
    if (g === 'structuredClone') delete self.structuredClone;
    if (g === 'at') { delete Array.prototype.at; delete String.prototype.at; }
    if (g === 'ResizeObserver') delete self.ResizeObserver;
    if (g === 'IntersectionObserver') { delete self.IntersectionObserver; delete self.IntersectionObserverEntry; }
    if (g === 'mqListener') { Object.defineProperty(MediaQueryList.prototype, 'addEventListener', { value: undefined, configurable: true }); Object.defineProperty(MediaQueryList.prototype, 'removeEventListener', { value: undefined, configurable: true }); }
  }
};
const browser = await chromium.launch();
try {
  let n = 0;
  for (const [era, gone] of ERAS) {
    for (const dev of ['iPhone SE', 'iPhone 13']) {
      const ctx = await browser.newContext({ ...devices[dev], locale: 'he-IL' }); const p = await ctx.newPage();
      await p.addInitScript(strip, gone);
      const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      const really = await p.evaluate(() => 0).catch(() => 0);
      await p.goto(APP + '/kidar-brit', { waitUntil: 'networkidle' }); await sleep(1200);
      const gonePage = await p.evaluate(() => [typeof matchMedia('(min-width:1px)').addEventListener, typeof ResizeObserver, typeof IntersectionObserver, typeof crypto.randomUUID].join(','));
      const m = await p.evaluate(() => { const h = document.querySelector('.inv-hero'); const t = document.querySelector('.inv-first h1'); return { hero: h ? Math.round(h.getBoundingClientRect().height) : -1, title: !!t && t.getBoundingClientRect().height > 0 && getComputedStyle(t).opacity !== '0', fits: document.documentElement.scrollWidth <= innerWidth + 1 }; });
      await p.locator('button.inv-pick', { hasText: 'מגיעים' }).first().evaluate((b) => { b.scrollIntoView({ block: 'center' }); b.click(); });
      await p.waitForSelector('.sheet form', { timeout: 8000 });
      const name = `משפחת אייפון ${++n}`;
      await p.fill('input[name=name]', name); await p.fill('input[name=phone]', `05099900${10 + n}`);
      await p.locator('[data-testid=rsvp-send]').evaluate((b) => b.click());
      await p.waitForSelector('[data-testid=rsvp-success]', { timeout: 8000 }).catch(() => {});
      const saved = (await sql(`select count(*)::int n from guests where family_name = $1`, [name]))[0].n;
      check(`${era} · ${dev}: the invitation shows, its photo has height, and an answer is saved`, m.hero > 100 && m.title && m.fits && saved === 1 && !errs.length, `${gonePage} ${JSON.stringify(m)} saved ${saved} ${errs.join('|').slice(0, 160)}`);
      if (gone.includes('IntersectionObserver') && dev === 'iPhone SE') await p.screenshot({ path: path.join(out, 'oldphone.png') });
      await ctx.close();
    }
  }
} catch (e) { check('the suite ran to the end', false, String(e).slice(0, 400)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
