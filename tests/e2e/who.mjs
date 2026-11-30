// The overview's numbers open the families behind them: who comes with children, who with a baby; and the list opens filtered.
// usage: node tests/e2e/who.mjs <out dir>
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.'; const APP = 'http://127.0.0.1:3131', MOCK = 54399;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } };
const mock = await startMock(MOCK, root); const sql = mock.sql;
const [{ id }] = await sql(`select id from events where slug = 'kidar-brit'`);
for (const [n, st, a, c, b, pr] of [['משפחת כהן', 'attending', 2, 2, 1, 'צמחוני ×1, כשרות (מחפוד)'], ['משפחת לוי', 'attending', 2, 0, 1, 'רק אני צמחונית'], ['משפחת מזרחי', 'attending', 3, 0, 0, 'בע"ה'], ['משפחת פרץ', 'maybe', 2, 3, 0, null], ['משפחת אבן', 'declined', 0, 0, 0, 'צמחוני']])
  await sql(`insert into guests (event_id, family_name, status, adults, children, babies, preferences) values ($1,$2,$3,$4,$5,$6,$7)`, [id, n, st, a, c, b, pr]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3131', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const browser = await chromium.launch();
try {
  for (const [name, opt] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', devices['iPhone 13']]]) {
    const c = await browser.newContext({ ...opt, locale: 'he-IL' }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login'));
    await p.goto(`${APP}/admin/events/${id}`, { waitUntil: 'networkidle' }); await sleep(800);
    await p.click('[data-testid=who-children]'); await sleep(500);
    const rows = await p.locator('[data-testid=who-list] li').allInnerTexts();
    ok(rows.length === 2 && rows[0].includes('משפחת כהן') && rows[0].includes('2 ילדים') && rows[0].includes('תינוק אחד') && rows[1].includes('משפחת לוי'), `${name}: "ילדים" lists the families that come with children or babies ${JSON.stringify(rows)}`);
    await p.screenshot({ path: path.join(out, `who-${name}.png`) });
    await p.click('[data-testid=who-open]'); await p.waitForURL(/guests\?quick=kids/); await sleep(1200);
    const shown = await p.locator('[data-testid=guests-cards] > li, [data-testid=guests-table-wrap] tbody tr').count();
    ok(shown === 2, `${name}: the guest list opens on those two families (${shown})`);
    await p.goto(`${APP}/admin/events/${id}`, { waitUntil: 'networkidle' }); await sleep(600);
    await p.click('[data-testid=who-babies]'); await sleep(400);
    ok((await p.locator('[data-testid=who-list] li').count()) === 2, `${name}: "תינוקות" lists the two families with a baby`);
    await p.keyboard.press('Escape'); await sleep(200);
    await p.locator('[data-testid=pref-chip]', { hasText: 'צמחוני' }).click(); await sleep(400);
    const asked = await p.locator('[data-testid=pref-list] li').allInnerTexts();
    ok(asked.length === 2 && asked.some((x) => x.includes('משפחת כהן')) && asked.some((x) => x.includes('משפחת לוי')) && !asked.some((x) => x.includes('אבן')), `${name}: "צמחוני" lists who asked for it ${JSON.stringify(asked)}`);
    await p.click('[data-testid=pref-open]'); await p.waitForURL(/guests\?pref=/); await sleep(1200);
    const nP = await p.locator('[data-testid=guests-cards] > li, [data-testid=guests-table-wrap] tbody tr').count(); const vis = await p.locator('[data-testid=f-pref]').isVisible(); ok(nP === 2 && vis, `${name}: the guest list opens on them, the filter shown (${nP}, ${vis}, ${p.url()})`);
    ok(!errs.length, `${name}: no page errors ${errs.join(' | ')}`);
    await c.close();
  }
} catch (e) { fail++; console.log('FAIL run stopped ' + String(e).slice(0, 300)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
