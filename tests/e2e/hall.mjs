// The size of the hall on a phone: fewer tables, more tables, another size, and undo.
// usage: node tests/e2e/hall.mjs <out dir>   (after `npm run build` with the mock's URL and key)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.';
const APP = 'http://127.0.0.1:3139', MOCK = 54399;
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = await startMock(MOCK, root); const sql = mock.sql;
const [{ id }] = await sql(`select id from events where slug = 'kidar-brit'`);
await sql(`delete from tables where event_id = $1`, [id]);
await sql(`insert into tables (event_id, name, capacity, pos_x, pos_y) select $1, 'שולחן ' || g, 10, (g % 5) * 100, (g / 5) * 100 from generate_series(1, 25) g`, [id]);
const [t3] = await sql(`select id from tables where event_id = $1 and name = 'שולחן 3'`, [id]); const [t20] = await sql(`select id from tables where event_id = $1 and name = 'שולחן 20'`, [id]);
await sql(`insert into guests (event_id, family_name, phone, status, adults, table_id) values ($1,'משפחת נשארת','0501230001','attending',4,$2), ($1,'משפחת זזה','0501230002','attending',2,$3)`, [id, t3.id, t20.id]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0', GREEN_API_INSTANCE_ID: '', GREEN_API_TOKEN: '' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3139', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login')) /* the board of all events is the first page now */;
  await p.goto(`${APP}/admin/events/${id}/tables`, { waitUntil: 'networkidle' }); await sleep(800);
  const state = async () => { const r = await sql(`select name, capacity from tables where event_id = $1`, [id]); return { n: r.length, seats: r.reduce((a, t) => a + t.capacity, 0), names: r.map((t) => +t.name.replace(/\D/g, '')).sort((a, b) => a - b) }; };
  const set = async (k, v) => { await p.fill(`[data-testid=hall-${k}]`, String(v)); await sleep(200); };
  const go = async () => { await p.locator('[data-testid=hall-save]').evaluate((b) => { b.scrollIntoView({ block: 'center' }); b.click(); }); await sleep(2500); };
  check('the hall card shows what there is now', (await p.inputValue('[data-testid=hall-count]')) === '25' && (await p.inputValue('[data-testid=hall-capacity]')) === '10' && (await p.locator('[data-testid=hall-size]').innerText()).includes('250') && (await p.locator('[data-testid=hall-save]').count()) === 0);
  await set('count', 10);
  check('the total follows the numbers before anything is saved', (await p.locator('[data-testid=hall-size]').innerText()).includes('100') && (await state()).n === 25);
  await p.screenshot({ path: path.join(out, 'hall.png') });
  await go();
  let s = await state();
  check('10 tables of 10: the highest numbers are removed, 100 seats remain', s.n === 10 && s.seats === 100 && s.names.join() === '1,2,3,4,5,6,7,8,9,10', JSON.stringify(s));
  const g = await sql(`select family_name, table_id is not null seated from guests where family_name like 'משפחת %ת' or family_name like 'משפחת זזה' order by family_name`);
  check('a family at a table that stayed keeps its seat, one at a removed table waits to be seated', g.find((x) => x.family_name === 'משפחת נשארת')?.seated === true && g.find((x) => x.family_name === 'משפחת זזה')?.seated === false, JSON.stringify(g));
  await set('count', 12); await set('capacity', 8); await go(); s = await state();
  const cap3 = (await sql(`select capacity from tables where event_id = $1 and name = 'שולחן 3'`, [id]))[0].capacity;
  check('12 tables of 8: two are added with the next numbers and every table takes the new size', s.n === 12 && s.names.join() === '1,2,3,4,5,6,7,8,9,10,11,12' && s.seats === 96 && cap3 === 8, JSON.stringify(s));
  await set('capacity', 3); await go();
  const caps = await sql(`select name, capacity from tables where event_id = $1 and name in ('שולחן 3','שולחן 4')`, [id]);
  check('a table that seats more people than the new size keeps its size', caps.find((t) => t.name === 'שולחן 3').capacity === 8 && caps.find((t) => t.name === 'שולחן 4').capacity === 3, JSON.stringify(caps));
  await p.locator('[data-testid=seat-undo]').evaluate((b) => b.click()); await sleep(3000);
  check('undo takes the last change back', (await sql(`select capacity from tables where event_id = $1 and name = 'שולחן 4'`, [id]))[0].capacity === 8);
  const distinct = await sql(`select count(distinct (pos_x, pos_y))::int d, count(*)::int n from tables where event_id = $1`, [id]);
  check('no two tables share a place on the map', distinct[0].d === distinct[0].n, JSON.stringify(distinct[0]));
  check('the page fits the phone, no errors', (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)) && !errs.length, errs.join('|'));
  await ctx.close();
} catch (e) { check('the suite ran to the end', false, String(e).slice(0, 400)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
