// Answering from a computer: mouse, keyboard and Enter, at common screen sizes and browser zoom.
// usage: node tests/e2e/desktop.mjs <out dir>   (after `npm run build` with the mock's URL and key)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { startMock, SERVICE, ANON } = await import(root + '/tests/e2e/mock-supabase.mjs');
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2], APP = 'http://127.0.0.1:3142', MOCK = 54399; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = await startMock(MOCK, root); await mock.sql(`update events set published = true where slug = 'kidar-brit'`);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3142', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const b = await chromium.launch();
let n = 0;
for (const [w, h, how, z] of [[1366, 768, 'page', 1], [1280, 650, 'page', 1], [1920, 1080, 'float', 1], [1440, 900, 'page', 1], [1024, 700, 'float', 1], [1280, 800, 'keyboard', 1], [1366, 600, 'page', 1], [1280, 560, 'float', 1], [1536, 730, 'page', 1.25], [1280, 720, 'page', 1.5], [1366, 768, 'enter', 1]]) {
  const ctx = await b.newContext({ viewport: { width: Math.round(w / z), height: Math.round(h / z) }, deviceScaleFactor: z, locale: 'he-IL' }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
  const res = []; p.on('response', (r) => { if (r.url().includes('/api/rsvp')) res.push(r.status()); });
  try {
    await p.goto(APP + '/kidar-brit', { waitUntil: 'networkidle' }); await sleep(800);
    if (how === 'float') { await p.mouse.wheel(0, 400); await sleep(900); const vis = await p.evaluate(() => document.querySelector('.inv-sticky')?.classList.contains('show')); if (vis) await p.locator('[data-testid=rsvp-float]').click(); else { await p.locator('button.inv-pick', { hasText: 'מגיעים' }).first().click(); } }
    else { await p.locator('button.inv-pick', { hasText: 'מגיעים' }).first().scrollIntoViewIfNeeded(); await p.locator('button.inv-pick', { hasText: 'מגיעים' }).first().click(); }
    await p.waitForSelector('.sheet form', { timeout: 8000 }); await sleep(500);
    if (!(await p.locator('[data-testid=rsvp-status] button[aria-pressed=true]').count())) await p.locator('[data-testid=rsvp-status] button', { hasText: /^מגיעים$/ }).click();
    const name = `משפחת מחשב ${++n}`;
    if (how === 'keyboard') { await p.locator('input[name=name]').click(); await p.keyboard.type(name); await p.keyboard.press('Tab'); await p.keyboard.type(`05044455${10 + n}`); }
    else { await p.fill('input[name=name]', name); await p.fill('input[name=phone]', `05044455${10 + n}`); }
    const send = p.locator('[data-testid=rsvp-send]');
    const geo = await send.evaluate((el) => { const r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { inView: r.top >= 0 && r.bottom <= innerHeight, hit: el.contains(e) ? 'ok' : (e?.className || e?.tagName), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight }; });
    if (how === 'enter') { await p.locator('input[name=phone]').press('Enter'); } else await send.click({ timeout: 6000 }).catch(async (e) => { geo.clickErr = String(e).split('\n')[0].slice(0, 120); });
    await p.waitForSelector('[data-testid=rsvp-success]', { timeout: 8000 }).catch(() => {});
    const ok = await p.locator('[data-testid=rsvp-success]').count();
    const saved = (await mock.sql(`select count(*)::int n from guests where family_name = $1`, [name]))[0].n;
    console.log(`${ok && saved ? 'PASS' : 'FAIL'} ${w}x${h}${z > 1 ? ` zoom ${z * 100}%` : ''} via ${how}: success ${ok} saved ${saved} api ${res.join(',')} send ${JSON.stringify(geo)} errs ${errs.join(' | ').slice(0, 200)}`);
    if (!ok || !saved) await p.screenshot({ path: `${out}/desk-${w}x${h}.png` });
  } catch (e) { console.log(`FAIL ${w}x${h}: ${String(e).slice(0, 200)}`); await p.screenshot({ path: `${out}/desk-${w}x${h}.png` }).catch(() => {}); }
  await ctx.close();
}
await b.close(); app.kill(); mock.server.close();
