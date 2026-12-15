// The link's dashboard: real browsers open the invitation (the general link on an iPhone, a personal link on a computer),
// one opens the form and answers; the dashboard counts the clicks, the people, the funnel and who opened without answering.
// usage: node tests/e2e/clicks.mjs <out dir>
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.'; const APP = 'http://127.0.0.1:3134', MOCK = 54399;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m, x = '') => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? '  — ' + x : '')); } };
const mock = await startMock(MOCK, root); const sql = mock.sql;
await sql(`update events set published = true where slug = 'kidar-brit'`);
const [{ id }] = await sql(`select id from events where slug = 'kidar-brit'`);
const [{ invite_token: tok }] = await sql(`insert into guests (event_id, family_name, phone, status) values ($1, 'משפחת פותחים', '0501112233', 'pending') returning invite_token`, [id]);
// a click two days ago, to see the chart reach back
await sql(`insert into invitation_events (event_id, kind, visitor, created_at) values ($1, 'visit', 'old-visitor', now() - interval '2 days')`, [id]);
// a host's browser opened the invitation many times before: those opens must not be counted
const HOST = 'host-browser-1', hostHash = createHash('sha256').update(`test:v:${HOST}`).digest('hex').slice(0, 24);
for (let i = 0; i < 6; i++) await sql(`insert into invitation_events (event_id, kind, visitor, created_at) values ($1, 'visit', $2, now() - interval '1 day')`, [id, hostHash]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3134', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const browser = await chromium.launch();
try {
  // 1. the general link on an iPhone: opened twice (a reload), the form opened, an answer sent
  const a = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL' }); const pa = await a.newPage();
  await pa.goto(`${APP}/kidar-brit`, { waitUntil: 'networkidle' }); await sleep(1200);
  await pa.reload({ waitUntil: 'networkidle' }); await sleep(1200);
  await pa.locator('button.inv-pick', { hasText: 'מגיעים' }).first().click(); await pa.waitForSelector('.sheet form'); await sleep(300);
  await pa.fill('input[name=name]', 'משפחת עונים'); await pa.click('[data-testid=rsvp-send]'); await pa.waitForSelector('[data-testid=rsvp-success]', { timeout: 10000 }); await sleep(1200);
  await a.close();
  // 2. a personal link on a computer: opened, no answer
  const b = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'he-IL' }); const pb = await b.newPage();
  await pb.goto(`${APP}/e/kidar-brit?g=${tok}`, { waitUntil: 'networkidle' }); await sleep(1500);
  // 3. test mode is never counted
  await pb.goto(`${APP}/kidar-brit?test=1`, { waitUntil: 'networkidle' }); await sleep(1200);
  await b.close();

  const rows = await sql(`select kind, device, guest_id is not null personal from invitation_events where event_id = $1 and visitor is distinct from $2 order by id`, [id, hostHash]);
  ok(rows.filter((r) => r.kind === 'visit').length === 4, 'four clicks recorded (two on the iPhone, one personal, one old), test mode not counted', JSON.stringify(rows));
  ok(rows.some((r) => r.kind === 'visit' && r.device === 'iphone') && rows.some((r) => r.kind === 'visit' && r.device === 'desktop' && r.personal), 'the device is recorded: iPhone, and a computer for the personal link');
  ok(rows.some((r) => r.kind === 'rsvp_start') && rows.some((r) => r.kind === 'rsvp_done'), 'opening the form and sending the answer are recorded');

  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'he-IL' }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await c.addInitScript((v) => { try { if (!localStorage.getItem('kidar:visitor')) localStorage.setItem('kidar:visitor', v); } catch {} }, HOST);
  await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login'));
  // the host opens the invitation from the signed-in browser: not a guest's click
  const before = (await sql(`select count(*)::int n from invitation_events where event_id = $1`, [id]))[0].n;
  await p.goto(`${APP}/kidar-brit`, { waitUntil: 'networkidle' }); await sleep(1500);
  ok((await sql(`select count(*)::int n from invitation_events where event_id = $1`, [id]))[0].n === before, "the host's own opens from a signed-in browser are not recorded");
  await p.goto(`${APP}/admin/events/${id}/clicks`, { waitUntil: 'networkidle' }); await sleep(1500);
  const k = (await p.locator('[data-testid=ck-kpis]').innerText()).replace(/\n/g, ' | ');
  ok(/אנשים שפתחו את ההזמנה \| 3 /.test(k) && /קליקים בסך הכול \| 4 /.test(k) && /ענו דרך ההזמנה \| 1 /.test(k) && /אחוז המרה \| 33%/.test(k) && /פתחו ולא ענו \| 2 /.test(k), 'people 3 (the host\'s 6 past opens left out), clicks 4, answered 1, conversion 33%, gap 2', k);
  ok((await p.locator('[data-testid=ck-clean]').innerText()).includes('6 פתיחות'), 'the page says the host\'s 6 opens were left out');
  const f = (await p.locator('[data-testid=ck-funnel]').innerText()).replace(/\n/g, ' | ');
  ok(/פתחו את ההזמנה \| [^|]+ \| 3 /.test(f) && /פתחו את טופס האישור \| [^|]+ \| 1 /.test(f) && /שלחו תשובה \| נספר מתוך הקליקים \| 1/.test(f), 'the funnel shows the form opened and the answer sent, counted from the clicks', f);
  ok((await p.locator('[data-testid=ck-opened]').innerText()).includes('משפחת פותחים') && await p.locator('[data-testid=ck-opened] a[href^="https://wa.me/972501112233"]').count() === 1, 'the family that opened its personal link and did not answer is listed, with a WhatsApp reminder');
  const feed = await p.locator('[data-testid=ck-recent]').innerText();
  ok(feed.includes('iPhone') && feed.includes('מחשב') && feed.includes('משפחת פותחים'), 'the recent clicks show the device and the family');
  await p.click('.seg-mini button:has-text("14 ימים")'); await sleep(300);
  ok((await p.locator('.ck-bars__col').count()) === 14 && (await p.locator('.ck-bars__n').allInnerTexts()).filter(Boolean).length === 2, 'the chart shows 14 days, with clicks on two of them');
  ok(await p.locator('nav a[href$="/clicks"], aside a[href$="/clicks"]').count() > 0 && !errs.length, 'the menu has the tab, no page errors ' + errs.join(' | '));
  await p.screenshot({ path: path.join(out, 'clicks-desktop.png'), fullPage: true });
  await c.close();
  const m = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL' }); const q = await m.newPage();
  await q.goto(APP + '/admin/login'); await q.fill('input', '1007'); await q.click('button[aria-label="כניסה"]'); await q.waitForURL((u) => !u.pathname.includes('login'));
  await q.goto(`${APP}/admin/events/${id}/clicks`, { waitUntil: 'networkidle' }); await sleep(1500);
  ok(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), 'no sideways scroll on a phone');
  await q.screenshot({ path: path.join(out, 'clicks-phone.png'), fullPage: true });
  await m.close();
} catch (e) { fail++; console.log('FAIL run stopped ' + String(e).slice(0, 400)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
