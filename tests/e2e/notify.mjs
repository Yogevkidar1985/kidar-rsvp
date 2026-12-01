// Every answer reaches the hosts on WhatsApp, however it was recorded: through the invitation, a family added by hand with
// an answer, a status changed for one family or for several at once. A stand-in plays Green API; nothing leaves this machine.
// usage: node tests/e2e/notify.mjs <out dir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startMock, SERVICE, ANON } from './mock-supabase.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2] ?? '.'; const APP = 'http://127.0.0.1:3132', MOCK = 54399, GREEN = 54395;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m, x = '') => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? '  — ' + x : '')); } };

const sent = [];
const green = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  res.writeHead(200, { 'content-type': 'application/json' });
  if (req.url.includes('/getStateInstance/')) return res.end(JSON.stringify({ stateInstance: 'authorized' }));
  try { const b = JSON.parse(Buffer.concat(chunks).toString()); sent.push(b.message); } catch { /* ignore */ }
  res.end(JSON.stringify({ idMessage: 'm' + sent.length }));
}).listen(GREEN, '127.0.0.1');

const mock = await startMock(MOCK, root); const sql = mock.sql;
const [{ id }] = await sql(`select id from events where slug = 'kidar-brit'`);
await sql(`insert into event_secrets (event_id, green_instance, green_token, green_url) values ($1, '1101000001', 'tok0000000000000000000000000000000000000000', $2)`, [id, `http://127.0.0.1:${GREEN}`]);
await sql(`delete from integrations where event_id = $1`, [id]); // one recipient, so every message is counted once
await sql(`insert into integrations (event_id, type, name, config, enabled) values ($1, 'greenapi', 'WhatsApp', $2::jsonb, true)`, [id, JSON.stringify({ recipients: [{ name: 'יוגב', phone: '0501234567' }] })]);
for (const n of ['משפחת אחת', 'משפחת שתיים']) await sql(`insert into guests (event_id, family_name, status) values ($1, $2, 'pending')`, [id, n]);
const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RSVP_HASH_SECRET: 'test',
  GREEN_API_INSTANCE_ID: '', GREEN_API_TOKEN: '', GREEN_API_URL: '', NODE_USE_ENV_PROXY: '', HTTPS_PROXY: '', https_proxy: '', HTTP_PROXY: '', http_proxy: '' };
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3132', '-H', '127.0.0.1'], { cwd: root, env, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/admin/login'); break; } catch { await sleep(500); } }
const wait = async (n, ms = 8000) => { for (let t = 0; t < ms && sent.length < n; t += 200) await sleep(200); };
const browser = await chromium.launch();
try {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'he-IL' }); const p = await c.newPage();
  await p.goto(APP + '/admin/login'); await p.fill('input', '1007'); await p.click('button[aria-label="כניסה"]'); await p.waitForURL((u) => !u.pathname.includes('login'));
  await sql(`insert into event_members (event_id, user_id, role) select $1, id, 'owner' from auth.users on conflict do nothing`, [id]);
  await p.goto(`${APP}/admin/events/${id}/guests`, { waitUntil: 'networkidle' }); await sleep(900);

  // 1. a family added by hand, already coming (טטה's case)
  await p.click('button:has-text("הוספת משפחה")'); await sleep(300);
  const form = p.locator('form').filter({ has: p.locator('select') }).last();
  await form.locator('input').first().fill('טטה קסלסי');
  await form.locator('select').first().selectOption('attending');
  await form.locator('input[type=number]').nth(1).fill('1');
  await p.click('button:has-text("הוספת המשפחה")');
  await wait(1);
  ok(sent.length === 1 && sent[0].includes('אישור הגעה חדש') && sent[0].includes('טטה קסלסי'), 'a family added by hand as coming is told to the hosts', JSON.stringify(sent));

  // 2. a status changed for two families at once
  await p.reload({ waitUntil: 'networkidle' }); await sleep(900);
  await p.check('input[aria-label="בחירת משפחת אחת"]'); await p.check('input[aria-label="בחירת משפחת שתיים"]'); await sleep(200);
  await p.locator('select[aria-label="סטטוס לכל הנבחרים"]').selectOption('attending');
  await wait(3);
  const bulk = sent.slice(1);
  ok(bulk.length === 2 && bulk.some((m) => m.includes('משפחת אחת')) && bulk.some((m) => m.includes('משפחת שתיים')) && bulk.every((m) => m.includes('שינוי סטטוס')), 'a status changed for several families tells each of them', JSON.stringify(bulk));

  // 3. the log says what happened to each message
  await sleep(1500); const rows = await sql(`select status from notifications where event_id = $1`, [id]);
  ok(rows.length === 3 && rows.every((r) => r.status === 'sent'), 'every message is logged as sent', JSON.stringify(rows));
  await c.close();
} catch (e) { fail++; console.log('FAIL run stopped ' + String(e).slice(0, 300)); }
finally { await browser.close(); app.kill(); green.close(); await new Promise((r) => mock.server.close(r)); }
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
