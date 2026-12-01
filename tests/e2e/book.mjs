// A book launch: the gala design, the 3D book, the journey, the wizard's new type and the preview mockups.
// usage: node tests/e2e/book.mjs <out dir> <event.json>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.'; const ev = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
if (process.argv[4]) ev.hero_url = process.argv[4]; // a portrait, to see the photo version
const APP = 'http://127.0.0.1:3129', MOCK = 54399;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } };
const mock = await startMock(MOCK, root); const sql = mock.sql;
const cols = Object.keys(ev).filter((k) => k !== 'design' && k !== 'hero_pos');
await sql(`insert into events (${cols.join(',')}, design, hero_pos, published) values (${cols.map((_, i) => '$' + (i + 1)).join(',')}, $${cols.length + 1}::jsonb, $${cols.length + 2}::jsonb, true)`, [...cols.map((k) => ev[k]), JSON.stringify(ev.design), JSON.stringify(ev.hero_pos)]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test', INVITATION_CACHE_SECONDS: '0' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3129', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${APP}/${ev.slug}`, { waitUntil: 'networkidle' }); await sleep(1800);
  ok(await p.locator('.inv.inv--gala.inv--dark').count() === 1, 'the gala design is on');
  ok(await p.locator(ev.hero_url ? '.inv-book .bk' : '.inv-stage .bk').count() === 1, ev.hero_url ? 'with a portrait the book stands in its own section' : 'without a photo the hero is the 3D book');
  ok(await p.locator('canvas.inv-embers').count() === 1, 'gold sparks over the hero');
  await p.screenshot({ path: path.join(out, 'book-top.png') });
  await p.locator('[data-testid=book]').scrollIntoViewIfNeeded(); await sleep(2400);
  if (ev.hero_url) {
    const bk = p.locator('.inv-book .bk');
    await bk.evaluate((el) => el.scrollIntoView({ block: 'center' })); await sleep(2200);
    ok(await bk.evaluate((el) => el.classList.contains('is-open')), 'the book opens by itself the first time it is seen');
    await p.screenshot({ path: path.join(out, 'book-open-auto.png') });
    await sleep(3800);
    ok(!(await bk.evaluate((el) => el.classList.contains('is-open'))), 'and closes again');
    const box = await bk.boundingBox();
    const r0 = await bk.evaluate((el) => getComputedStyle(el.querySelector('.bk__vol')).getPropertyValue('--ry'));
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await sleep(2600);
    ok(await bk.evaluate((el) => el.classList.contains('is-open')), 'a tap opens the book');
    await p.screenshot({ path: path.join(out, 'book-open-tap.png') });
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await sleep(1400);
    // a drag turns it (mouse events stand in for a finger here)
    await p.dispatchEvent('.inv-book .bk', 'pointerdown', { clientX: box.x + 40, clientY: box.y + 100, pointerId: 1, isPrimary: true });
    for (let i = 1; i <= 8; i++) { await p.dispatchEvent('.inv-book .bk', 'pointermove', { clientX: box.x + 40 + i * 25, clientY: box.y + 100, pointerId: 1, isPrimary: true }); await sleep(16); }
    const r1 = await bk.evaluate((el) => getComputedStyle(el.querySelector('.bk__vol')).getPropertyValue('--ry'));
    await p.screenshot({ path: path.join(out, 'book-turned.png') });
    await p.dispatchEvent('.inv-book .bk', 'pointerup', { clientX: box.x + 240, clientY: box.y + 100, pointerId: 1, isPrimary: true });
    ok(Math.abs(parseFloat(r1) - parseFloat(r0)) > 60, `a drag turns the book (${r0} → ${r1})`);
  }
  for (const li of await p.locator('[data-testid=journey] > li').all()) { await li.scrollIntoViewIfNeeded(); await sleep(500); }
  await p.locator('[data-testid=journey]').evaluate((el) => el.scrollIntoView({ block: 'center' })); await sleep(1600);
  ok(await p.locator('[data-testid=journey] > li.in').count() === 5, 'the journey opens all five chapters as they are reached');
  await p.locator('[data-testid=journey]').screenshot({ path: path.join(out, 'book-chapters.png') });
  await p.screenshot({ path: path.join(out, 'book-journey.png') });
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); } }); await sleep(800);
  await p.screenshot({ path: path.join(out, 'book-full.png'), fullPage: true });
  await p.locator('[data-testid=way-card]').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, 150)); await sleep(4000);
  await p.locator('[data-testid=way-card]').screenshot({ path: path.join(out, 'book-map.png') });
  await p.locator('.inv-notes').screenshot({ path: path.join(out, 'book-notes.png') });
  ok(await p.locator('.pm-pin__label').isVisible(), 'the map shows the pin with the place name');
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(wide <= 1, 'no sideways scroll');
  await p.locator('button.inv-pick').first().click(); await p.waitForSelector('.sheet form'); await sleep(400);
  await p.screenshot({ path: path.join(out, 'book-sheet.png') });
  ok(await p.locator('[data-testid=rsvp-prefs]').count() === 0, 'a book launch does not ask about preferences');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await ctx.close();
  // a wide screen: the portrait on one side, the invitation beside it, nothing wider than the window
  for (const [w, h] of [[1440, 900], [1280, 720]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'he-IL' }); const q = await c.newPage();
    await q.goto(`${APP}/${ev.slug}`, { waitUntil: 'networkidle' }); await sleep(1800);
    const lay = await q.evaluate(() => { const hero = document.querySelector('.inv-hero').getBoundingClientRect(), body = document.querySelector('.inv-body').getBoundingClientRect(); return { heroW: hero.width, heroH: hero.height, bodyL: body.left, bodyW: body.width, wide: document.documentElement.scrollWidth - innerWidth }; });
    ok(lay.wide <= 1 && lay.heroH >= h - 2 && lay.heroW > w * 0.4 && lay.bodyW > 500, `${w}x${h}: two columns, the portrait the full height (${JSON.stringify(lay)})`);
    await q.screenshot({ path: path.join(out, `book-desk-${w}.png`) });
    await q.evaluate(() => scrollTo(0, 1400)); await sleep(1500); await q.screenshot({ path: path.join(out, `book-desk-${w}-b.png`) });
    await q.evaluate(() => scrollTo(0, 3400)); await sleep(1500); await q.screenshot({ path: path.join(out, `book-desk-${w}-c.png`) });
    await c.close();
  }
  // the wizard, signed in
  for (const [name, opt] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', devices['iPhone 13']]]) {
    const c = await browser.newContext({ ...opt, locale: 'he-IL' }); const q = await c.newPage();
    await q.goto(APP + '/admin/login'); await q.fill('input', '1007'); await q.click('button[aria-label="כניסה"]'); await q.waitForURL((u) => !u.pathname.includes('login'));
    await q.goto(APP + '/admin/new', { waitUntil: 'networkidle' }); await sleep(800);
    await q.locator('.wiz__types button', { hasText: 'הוצאת ספר' }).click(); await q.fill('[data-testid=w-name]', 'השקת הספר'); await q.fill('[data-testid=w-book-title]', 'ממלכת ישראל ויהודה'); await sleep(900);
    ok(await q.locator('.wiz__types button svg').count() === 9, `${name}: nine drawn icons, no emoji`);
    if (name === 'phone') { await q.screenshot({ path: path.join(out, `wiz-${name}.png`) }); await q.click('[data-testid=w-peek]'); await sleep(900); ok(await q.locator('.wiz__preview.is-open [data-testid=preview-phone]').isVisible(), 'phone: the preview opens full screen'); }
    await q.screenshot({ path: path.join(out, `wiz-${name}-preview.png`) });
    if (name === 'desktop') {
      // the WhatsApp texts speak of a book launch, in the author's voice; nothing about a brit or a son
      const [{ id: bookId }] = await sql(`select id from events where slug = $1`, [ev.slug]);
      await sql(`insert into event_members (event_id, user_id, role) select $1, id, 'owner' from auth.users on conflict do nothing`, [bookId]); // the event was put in directly: its admin joins it
      await q.goto(`${APP}/admin/events/${bookId}/whatsapp`, { waitUntil: 'networkidle' }); await sleep(1500);
      const page = await q.evaluate(() => document.body.innerText);
      const brit = page.match(/.{0,40}(מסיבת הברית|בננו|נולד לנו בן).{0,40}/); ok(!brit && /השקת הספר|ספרי החדש/.test(page), `the WhatsApp texts of a book launch speak of the book, never of a brit ${brit ? brit[0] : ''} ${/השקת הספר|ספרי החדש/.test(page) ? '' : '(no book text) ' + page.slice(0, 300).replace(/\n/g, ' ')}`);
      await q.goto(APP + '/admin/new', { waitUntil: 'networkidle' }); await sleep(600);
      await q.click('.wiz__dev button[aria-label="מחשב"]'); await sleep(900); await q.screenshot({ path: path.join(out, 'wiz-desktop-browser.png') }); }
    await c.close();
  }
} catch (e) { fail++; console.log('FAIL run stopped ' + String(e).slice(0, 300)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
