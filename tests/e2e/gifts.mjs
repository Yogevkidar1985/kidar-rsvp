// Gifts: added through the form, counted, filtered, exported as a real .xlsx that opens in Hebrew with the same totals,
// and shared: a WhatsApp summary, the full list, and the file itself through the device's share sheet.
// usage: node tests/e2e/gifts.mjs <out dir>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright'); const ExcelJS = require('exceljs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.'; const APP = 'http://127.0.0.1:3133', MOCK = 54399;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m, x = '') => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? '  — ' + x : '')); } };
const mock = await startMock(MOCK, root); const sql = mock.sql;
const [{ id }] = await sql(`select id from events where slug = 'kidar-brit'`);
await sql(`insert into guests (event_id, family_name, status, adults) values ($1, 'משפחת כהן', 'attending', 2)`, [id]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3133', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const browser = await chromium.launch();
const readXlsx = async (file) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file); return wb; };
try {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'he-IL', acceptDownloads: true }); const p = await c.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login'));
  await p.goto(`${APP}/admin/events/${id}/gifts`, { waitUntil: 'networkidle' }); await sleep(800);
  ok(await p.locator('nav a[href$="/gifts"], aside a[href$="/gifts"]').count() > 0, 'the side menu has a "מתנות" tab');

  // four gifts through the form: one from the guest list (marked as came by itself), one pending, one PayBox, one cheque
  const add = async (name, amount, method, side, status = 'התקבלה') => {
    await p.click('[data-testid=gift-add]'); await sleep(250);
    const f = p.locator('[data-testid=gift-form]');
    await f.locator('input[name=giver]').fill(name); await f.locator('input[name=amount]').fill(String(amount));
    await f.locator('.gseg[aria-label="אמצעי תשלום"] button', { hasText: method }).click();
    await f.locator('.gseg[aria-label="צד במשפחה"] button', { hasText: side }).click();
    if (status !== 'התקבלה') await f.locator('select').first().selectOption({ label: status });
    await p.click('[data-testid=gift-save]'); await sleep(700);
  };
  await add('משפחת כהן', 500, 'מזומן', 'משפחת האם');
  await add('דני לוי', 300, 'PayBox', 'משפחת האב');
  await add('רות ישראלי', 1000, 'צ׳ק', 'משפחת האם');
  await add('אבי מזרחי', 250, 'Bit', 'משפחת האב', 'ממתינה לקבלה');
  const rows = await sql(`select giver_name, amount::float8 a, method, side, status, attended from gifts where event_id = $1 order by amount`, [id]);
  ok(rows.length === 4 && rows.find((r) => r.giver_name === 'דני לוי')?.method === 'paybox' && rows.find((r) => r.giver_name === 'משפחת כהן')?.attended === true, 'four gifts saved, PayBox stored as paybox, a guest from the list marked as came', JSON.stringify(rows));
  const kpi = await p.locator('[data-testid=gifts-kpis]').innerText();
  ok(kpi.includes('₪1,800') && kpi.includes('₪600') && kpi.includes('₪250'), 'received ₪1,800 from 3 givers, average ₪600, ₪250 pending', kpi.replace(/\n/g, ' | '));
  await p.screenshot({ path: path.join(out, 'gifts-desktop.png'), fullPage: true });

  // the file: all of it
  let [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid=gifts-export]')]);
  const full = path.join(out, 'gifts-all.xlsx'); await dl.saveAs(full);
  let wb = await readXlsx(full); let ws = wb.getWorksheet('מתנות');
  const header = ws.getRow(3).values.slice(1);
  ok(JSON.stringify(header) === JSON.stringify(['#', 'שם', 'צד משפחה', 'סכום', 'אמצעי תשלום', 'סטטוס תשלום', 'הגעה', 'הערות']) && ws.views[0].rightToLeft, 'the file opens with Hebrew headers, right to left', JSON.stringify(header));
  const cells = []; ws.eachRow((r) => cells.push(r.values.slice(1)));
  const total = cells.find((r) => r[1] === 'סך המתנות שהתקבלו')?.[3], mom = cells.find((r) => r[1] === 'משפחת האם')?.[3], dad = cells.find((r) => r[1] === 'משפחת האב')?.[3], avg = cells.find((r) => r[1] === 'ממוצע מתנה')?.[3], n = cells.find((r) => r[1] === 'מספר נותני מתנות')?.[3];
  ok(total === 1800 && mom === 1500 && dad === 300 && avg === 600 && n === 3, `the totals in the file match the screen (total ${total}, mother ${mom}, father ${dad}, average ${avg}, givers ${n})`);
  ok(ws.getRow(4).getCell(4).numFmt.includes('₪') && cells.some((r) => r[4] === 'PayBox'), 'amounts are formatted in shekels, PayBox appears by name');
  ok(!!wb.getWorksheet('סיכום'), 'a second sheet holds the summary');

  // filtered: only the mother's side
  await p.selectOption('[data-testid=gf-side]', 'mother'); await sleep(300);
  ok((await p.locator('[data-testid=gifts-list] > li').count()) === 2, 'the filter leaves the two gifts of the mother\'s side');
  [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid=gifts-export]')]);
  const part = path.join(out, 'gifts-filtered.xlsx'); await dl.saveAs(part);
  wb = await readXlsx(part); ws = wb.getWorksheet('מתנות'); const names = []; ws.eachRow((r, i) => { if (i > 3 && typeof r.getCell(1).value === 'number') names.push(r.getCell(2).value); });
  ok(names.length === 2 && names.includes('משפחת כהן') && names.includes('רות ישראלי') && /filtered/.test(dl.suggestedFilename()), 'exporting after a filter writes only the filtered gifts', JSON.stringify(names));

  // sharing: nothing goes anywhere before a tap; the summary and the full list open WhatsApp with the text
  await p.selectOption('[data-testid=gf-side]', ''); await sleep(200);
  await p.click('[data-testid=gifts-share]'); await sleep(300);
  const sum = decodeURIComponent((await p.getAttribute('[data-testid=share-summary]', 'href')).split('text=')[1]);
  ok(sum.includes('סך המתנות שהתקבלו: ₪1,800') && sum.includes('ממוצע מתנה: ₪600') && sum.includes('משפחת האם: ₪1,500') && sum.includes('ממתינות לקבלה: ₪250') && !sum.includes('דני לוי'), 'the summary message carries the numbers only');
  const fl = decodeURIComponent((await p.getAttribute('[data-testid=share-full]', 'href')).split('text=')[1]);
  ok(fl.includes('דני לוי · ₪300 · PayBox · משפחת האב'), 'the full message lists every gift');
  // a desktop that cannot share a file gets the file downloaded instead
  [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid=share-file]')]);
  ok(/\.xlsx$/.test(dl.suggestedFilename()), 'where sharing a file is not possible, the file is downloaded');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await c.close();

  // a phone: the share sheet receives the .xlsx itself
  const m = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL' }); const q = await m.newPage();
  await q.addInitScript(() => { window.__shared = null; navigator.canShare = (d) => !!d?.files?.length; navigator.share = async (d) => { window.__shared = { files: d.files.map((f) => ({ name: f.name, type: f.type, size: f.size })), text: d.text }; }; });
  await q.goto(APP + '/admin/login'); await q.fill('input', '1007'); await q.click('button[aria-label="כניסה"]'); await q.waitForURL((u) => !u.pathname.includes('login'));
  await q.goto(`${APP}/admin/events/${id}/gifts`, { waitUntil: 'networkidle' }); await sleep(800);
  await q.screenshot({ path: path.join(out, 'gifts-phone.png'), fullPage: true });
  await q.click('[data-testid=gifts-share]'); await sleep(300); await q.click('[data-testid=share-file]'); await sleep(1500);
  const shared = await q.evaluate(() => window.__shared);
  ok(shared?.files?.[0]?.name?.endsWith('.xlsx') && shared.files[0].type.includes('spreadsheetml') && shared.files[0].size > 4000, 'on a phone the share sheet gets the Excel file itself', JSON.stringify(shared));
  ok(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), 'no sideways scroll on a phone');
  await m.close();
} catch (e) { fail++; console.log('FAIL run stopped ' + String(e).slice(0, 400)); }
finally { await browser.close(); app.kill(); await new Promise((r) => mock.server.close(r)); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
