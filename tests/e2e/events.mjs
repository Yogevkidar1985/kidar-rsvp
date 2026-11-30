// Many events: the board, the wizard, a copy that takes configuration only, the switcher, archive, the bin, and that nothing crosses between events.
// usage: node tests/e2e/events.mjs <out dir>   (after `npm run build` with the mock's URL and key)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON, PASSWORD } from './mock-supabase.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.';
const APP = 'http://127.0.0.1:3140', MOCK = 54399, REST = `http://127.0.0.1:${MOCK}`;
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = await startMock(MOCK, root); const sql = mock.sql;
await sql(`update events set published = true where slug = 'kidar-brit'`);
const [{ id: A }] = await sql(`select id from events where slug = 'kidar-brit'`);
for (const [i, n] of ['כהן', 'לוי', 'מזרחי'].entries()) await sql(`insert into guests (event_id, family_name, phone, status, adults) values ($1,$2,$3,$4,2)`, [A, 'משפחת ' + n, '05077700' + (10 + i), i ? 'pending' : 'attending']);
await sql(`insert into tables (event_id, name, capacity) select $1, 'שולחן ' || g, 10 from generate_series(1, 4) g`, [A]);
await sql(`insert into message_templates (event_id, kind, name, body) values ($1, 'invite', 'שלנו', 'היי {{guest_name}} {{invitation_url}}')`, [A]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: REST, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0', GREEN_API_INSTANCE_ID: '', GREEN_API_TOKEN: '' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3140', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const csv = path.join(out, 'guests-import.csv');
writeFileSync(csv, '﻿שם,טלפון,מבוגרים,קבוצה\nמשפחת אהרון,050-1112233,2,חברים\nמשפחת ברק,abc,1,עבודה\nמשפחת גל,0501112233,3,חברים\n');
const browser = await chromium.launch();
try {
  for (const [label, dev] of [['phone', devices['iPhone 13']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
    if (label === 'desktop') break; // the full flow runs once on a phone; the desktop pass below only looks
  }
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL', acceptDownloads: true }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const js = (loc) => loc.evaluate((b) => { b.scrollIntoView({ block: 'center' }); b.click(); });
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login')); await sleep(500);
  await p.goto(APP + '/admin', { waitUntil: 'networkidle' }); await sleep(500);
  const card = (id) => p.locator(`[data-testid=event-card][data-event="${id}"]`);
  check('1. "My events" is the starting page, with each event as a card', (await card(A).count()) === 1 && (await p.locator('[data-testid=new-event]').count()) === 1 && await fits());
  const cA = await card(A).innerText();
  check('2. the card counts its own guests: 2 people coming, 3 families, 33% answered', /2\s*אישרו הגעה/.test(cA) && /3\s*משפחות/.test(cA) && /33%/.test(cA), cA.replace(/\s+/g, ' ').slice(0, 160));
  await p.screenshot({ path: path.join(out, 'events-board.png'), fullPage: true });

  // ---- the wizard, starting from the existing event ----
  await js(p.locator('[data-testid=new-event]')); await p.waitForURL(/admin\/new/); await sleep(500);
  await p.fill('[data-testid=w-name]', 'החתונה של נועה ואורי');
  await js(p.locator('.wiz__chips button', { hasText: 'חתונה' }));
  await p.fill('[data-testid=w-date]', '2027-03-10'); await p.fill('[data-testid=w-time]', '19:30'); await p.fill('[data-testid=w-venue]', 'גן אירועים');
  await p.fill('[data-testid=w-slug]', 'kidar-brit');
  await js(p.locator('[data-testid=w-next]')); await sleep(300); // a taken address is caught at the end; go on
  await p.screenshot({ path: path.join(out, 'wizard-design.png') });
  check('3. step 2 shows a live preview of the invitation', (await p.locator('.wiz__stage .inv-first').count()) === 1 && (await p.locator('.wiz__stage').innerText()).includes('החתונה של נועה ואורי'));
  await js(p.locator('[data-testid=w-next]')); await sleep(300);
  await js(p.locator('[data-testid=w-import]')); await p.setInputFiles('[data-testid=w-file]', csv); await sleep(800);
  const chk = (await p.locator('[data-testid=w-check]').innerText()).replace(/\s+/g, ' ');
  check('4. an imported list is checked before anything is saved: 2 rows, 1 bad phone, 1 repeat', chk.includes('2 ייובאו') && chk.includes('1 בעיות') && chk.includes('1 כפילויות'), chk);
  await p.screenshot({ path: path.join(out, 'wizard-import.png'), fullPage: true });
  await js(p.locator('[data-testid=w-next]')); await sleep(300);
  await js(p.locator('[data-testid=w-copy]')); await sleep(200);
  await p.selectOption('[data-testid=w-src]', A); await sleep(200);
  await js(p.locator('[data-testid=w-next]')); await sleep(300);
  check('5. the review shows everything before it is created', (await p.locator('[data-testid=w-summary]').innerText()).includes('נועה ואורי'));
  await js(p.locator('[data-testid=w-create]')); await sleep(1500);
  check('6. a taken web address is refused, and nothing is created', (await p.locator('[data-testid=w-error]').innerText()).includes('תפוסה') && (await sql(`select count(*)::int n from events`))[0].n === 1);
  await p.fill('[data-testid=w-slug]', 'noa-ori-wedding');
  for (let i = 0; i < 4; i++) { await js(p.locator('[data-testid=w-next]')); await sleep(250); }
  await js(p.locator('[data-testid=w-create]')); await p.waitForURL(/admin\/events\/[0-9a-f-]{36}$/, { timeout: 20000 }); await sleep(800);
  const [B] = await sql(`select id, slug, published, design from events where slug = 'noa-ori-wedding'`);
  check('7. the new event opens in its own workspace, as a draft, with its own id and address', !!B && p.url().endsWith(B.id) && B.id !== A && B.published === false && B.design.eventType === 'חתונה');
  const gB = await sql(`select family_name, phone, adults, group_name from guests where event_id = $1 order by family_name`, [B.id]);
  check('8. its guests are only the imported ones', gB.length === 2 && gB.map((g) => g.family_name).join() === 'משפחת אהרון,משפחת ברק' && !gB[1].phone, JSON.stringify(gB));
  const tB = (await sql(`select count(*)::int n from tables where event_id = $1`, [B.id]))[0].n, mB = (await sql(`select count(*)::int n from message_templates where event_id = $1`, [B.id]))[0].n;
  const rB = (await sql(`select count(*)::int n from rsvp_responses where event_id = $1`, [B.id]))[0].n;
  check('9. the copy took the hall and the templates, and none of the answers', tB === 4 && mB === 1 && rB === 0 && (await sql(`select count(*)::int n from guests where event_id = $1 and table_id is not null`, [B.id]))[0].n === 0, `${tB} ${mB} ${rB}`);
  check('10. the original event is untouched', (await sql(`select count(*)::int n from guests where event_id = $1`, [A]))[0].n === 3);
  const head = await p.locator('main').innerText();
  check('11. the header names the current event, and opens the way to all events', (await p.locator('[data-testid=event-switcher]').first().innerText()).includes('החתונה של נועה ואורי') && await fits());

  // ---- answers land in their own event ----
  await sql(`update events set published = true where id = $1`, [B.id]);
  const post = (slug, name, phone) => fetch(`${APP}/api/rsvp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200)}` }, body: JSON.stringify({ slug, name, phone, status: 'attending', adults: 2, children: 0, babies: 0 }) }).then((r) => r.json());
  await post('noa-ori-wedding', 'אורח של החתונה', '0529998811');
  const onB = (await sql(`select count(*)::int n from guests where event_id = $1 and family_name = 'אורח של החתונה'`, [B.id]))[0].n, onA = (await sql(`select count(*)::int n from guests where event_id = $1 and family_name = 'אורח של החתונה'`, [A]))[0].n;
  check('12. an answer through one event\'s link is saved to that event only', onB === 1 && onA === 0);
  await post('noa-ori-wedding', 'משפחת כהן', '0507770010');
  check('13. the same phone answering another event makes a separate record there; the first event\'s family is not touched', (await sql(`select count(*)::int n from guests where phone_norm = '0507770010'`))[0].n === 2 && (await sql(`select family_name from guests where event_id = $1 and phone_norm = '0507770010'`, [A]))[0].family_name === 'משפחת כהן');

  // ---- switching ----
  await p.goto(`${APP}/admin/events/${B.id}/guests`, { waitUntil: 'networkidle' }); await sleep(700);
  const namesB = await p.locator('[data-testid=guests-cards] > li').allInnerTexts();
  await js(p.locator('[data-testid=event-switcher]').first()); await sleep(800);
  await js(p.locator('[data-testid=switch-to]', { hasText: 'מסיבת הברית' }).first()); await p.waitForURL(new RegExp(`${A}/guests`)); await sleep(1200);
  const namesA = (await p.locator('[data-testid=guests-cards] > li').allInnerTexts()).join('|');
  check('14. the switcher moves to the same page of the other event, showing only its guests', namesA.includes('משפחת לוי') && !namesA.includes('אהרון') && !namesA.includes('אורח של החתונה') && namesB.join('|').includes('אהרון'), namesA.slice(0, 120));
  await p.screenshot({ path: path.join(out, 'events-switcher.png') });

  // ---- search and filters ----
  await p.goto(APP + '/admin', { waitUntil: 'networkidle' }); await sleep(500);
  await p.fill('[data-testid=event-search]', 'נועה'); await sleep(300);
  check('15. search finds an event by name', (await p.locator('[data-testid=event-card]').count()) === 1 && (await card(B.id).count()) === 1);
  await p.fill('[data-testid=event-search]', ''); await p.selectOption('[data-testid=f-type]', 'חתונה'); await sleep(300);
  check('16. filtering by type', (await p.locator('[data-testid=event-card]').count()) === 1);
  await p.selectOption('[data-testid=f-type]', ''); await sleep(200);

  // ---- archive and restore ----
  await js(card(B.id).locator('[data-testid=event-menu]')); await js(card(B.id).locator('[data-testid=act-archive]')); await sleep(1200);
  check('17. archiving keeps everything and marks the card', (await card(B.id).innerText()).includes('בארכיון') && (await sql(`select count(*)::int n from guests where event_id = $1`, [B.id]))[0].n === 4, (await card(B.id).innerText().catch(() => 'no card')).replace(/\s+/g, ' ').slice(0, 120) + ' | ' + (await p.locator('[role=status], .toast').allInnerTexts()).join(' '));
  const closed = await post('noa-ori-wedding', 'מאוחר מדי', '0521110000');
  let blocked = ''; try { await sql(`update guests set adults = 9 where event_id = $1`, [B.id]); } catch (e) { blocked = String(e.message); }
  check('18b. the database itself refuses changes to an archived event', blocked.includes('EVENT_ARCHIVED') && (await sql(`select count(*)::int n from guests where event_id = $1 and adults = 9`, [B.id]))[0].n === 0, blocked.slice(0, 60));
  check('18. an archived event takes no new answers, refused on the server', closed.code === 'RSVP_CLOSED' && (await sql(`select count(*)::int n from guests where family_name = 'מאוחר מדי'`))[0].n === 0);
  await p.goto(`${APP}/admin/events/${B.id}/guests`, { waitUntil: 'networkidle' }); await sleep(800);
  check('19. inside, an archived event is read-only', (await p.locator('[data-testid=read-only]').count()) === 1 && (await p.locator('[data-testid=card-delete]').count()) === 0);
  await js(p.locator('[data-testid=ro-restore]')); await sleep(1200);
  check('20. and comes back with one tap', (await p.locator('[data-testid=read-only]').count()) === 0 && !(await sql(`select design from events where id = $1`, [B.id]))[0].design.archivedAt);

  // ---- the bin, and deleting for good ----
  await p.goto(APP + '/admin', { waitUntil: 'networkidle' }); await sleep(500);
  await js(card(B.id).locator('[data-testid=event-menu]')); await js(card(B.id).locator('[data-testid=act-delete]')); await sleep(300);
  await js(p.locator('[data-testid=delete-yes]')); await sleep(1200);
  check('21. "delete" first moves the event to the bin: hidden, nothing removed', (await card(B.id).count()) === 0 && (await sql(`select count(*)::int n from guests where event_id = $1`, [B.id]))[0].n === 4);
  check('22. an event in the bin cannot be opened by guests', (await fetch(`${APP}/noa-ori-wedding`)).status === 404);
  await js(p.locator('[data-testid=f-deleted]')); await sleep(300);
  await js(card(B.id).locator('[data-testid=event-menu]')); await js(card(B.id).locator('[data-testid=act-delete]')); await sleep(300);
  check('23. deleting for good asks for the event\'s name', await p.locator('[data-testid=delete-yes]').isDisabled());
  await p.fill('[data-testid=delete-name]', 'החתונה של נועה ואורי');
  const dl = p.waitForEvent('download', { timeout: 15000 });
  await js(p.locator('[data-testid=delete-yes]'));
  const file = await dl; await sleep(1500);
  check('24. a full backup is downloaded first, then the event is gone; the other event stays whole', /backup-noa-ori-wedding/.test(file.suggestedFilename()) && (await sql(`select count(*)::int n from events where id = $1`, [B.id]))[0].n === 0 && (await sql(`select count(*)::int n from guests where event_id = $1`, [A]))[0].n === 3);
  check('25. the existing invitation and its answers still work', (await fetch(`${APP}/kidar-brit`)).status === 200 && (await post('kidar-brit', 'אורח מאוחר', '0523334455')).ok === true);
  check('26. no page errors', !errs.length, errs.join('|'));
  await ctx.close();

  // ---- a signed-in stranger sees and changes nothing (enforced by the database, not the screens) ----
  // a real account of this system, a member of another event only
  const [{ id: C }] = await sql(`insert into events (slug, name) values ('other-family', 'אירוע של מישהו אחר') returning id`);
  await sql(`insert into admin_invites (email, event_id, role) values ('stranger@example.com', $1, 'owner')`, [C]);
  await sql(`insert into auth.users (email) values ('stranger@example.com')`);
  const tok = await fetch(`${REST}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON }, body: JSON.stringify({ email: 'stranger@example.com', password: PASSWORD }) }).then((r) => r.json());
  const h = { apikey: ANON, Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json' };
  const seen = await Promise.all(['events', 'guests', 'tables', 'rsvp_responses', 'message_templates'].map((t) => fetch(`${REST}/rest/v1/${t}?select=*&event_id=eq.${A}`.replace('events?select=*&event_id', 'events?select=*&id'), { headers: h }).then((r) => r.json())));
  check('27. a user who is not a member reads nothing of the event', seen.every((r) => Array.isArray(r) && r.length === 0), seen.map((r) => (Array.isArray(r) ? r.length : JSON.stringify(r).slice(0, 40))).join(','));
  const ins = await fetch(`${REST}/rest/v1/guests`, { method: 'POST', headers: h, body: JSON.stringify({ event_id: A, family_name: 'פולש' }) });
  check('28. and cannot add a guest to it', ins.status >= 400 && (await sql(`select count(*)::int n from guests where family_name = 'פולש'`))[0].n === 0, String(ins.status));
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'he-IL' }); const d = await desk.newPage();
  await d.goto(APP + '/admin/login'); await d.fill('input', '1007'); await d.click('button[aria-label="כניסה"]'); await d.waitForURL((u) => !u.pathname.includes('login')); await d.goto(APP + '/admin', { waitUntil: 'networkidle' }); await sleep(500);
  const dn = await d.locator('[data-testid=event-card]').count(), dw = await d.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check('29. the board works on a desktop too, and lists only this account\'s events', dn === 1 && dw[0] <= dw[1] + 1, `${dn} ${dw}`);
  await d.screenshot({ path: path.join(out, 'events-board-desktop.png') });
  await desk.close();
} catch (e) { check('the suite ran to the end', false, String(e).slice(0, 500)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
const bad = results.filter((r) => !r).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
