// Minimal headless-browser driver over the Chrome DevTools Protocol (Node's global WebSocket).
// No test dependency to install: it starts a local Chrome/Edge/Chromium in headless mode.
// Set CHROME_PATH if the browser is not in a default location.
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const CANDIDATES = {
  win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'],
};

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const BASE = (process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const API = (process.env.E2E_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');

function browserPath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const found = (CANDIDATES[process.platform] ?? []).find(p => existsSync(p));
  if (!found) throw new Error('No Chrome/Edge/Chromium found. Set CHROME_PATH to the browser executable.');
  return found;
}

export async function launch(port = 9333) {
  const profile = mkdtempSync(join(tmpdir(), 'mudrik-e2e-'));
  const proc = spawn(browserPath(), ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', 'about:blank'], {stdio: 'ignore'});
  let target;
  for (let i = 0; i < 75 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {}
  }
  if (!target) { proc.kill(); throw new Error('browser did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({id: i, method, params})); });
  await send('Runtime.enable');
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  const q = JSON.stringify;
  const b = {
    send, evaluate,
    /** PNG of the viewport (base64), for checking a page by eye while developing. */
    screenshot: async (w = 1400, h = 1000) => {
      await send('Emulation.setDeviceMetricsOverride', {width: w, height: h, deviceScaleFactor: 1, mobile: w < 600});
      return (await send('Page.captureScreenshot', {format: 'png'})).result?.data;
    },
    goto: async url => { await send('Page.enable'); await send('Page.navigate', {url}); await sleep(1500); },
    waitFor: async (expression, timeout = 8000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) { const v = await evaluate(`!!(${expression})`).catch(() => null); if (v) return v; await sleep(150); }
      throw new Error('timeout waiting for: ' + expression);
    },
    click: async (sel, root = 'document') => {
      await evaluate(`(() => { const el = ${root}.querySelector(${q(sel)}); if (!el) throw new Error('missing ' + ${q(sel)}); el.click(); })()`);
      await sleep(150);
    },
    clickText: async (sel, text) => {
      await evaluate(`(() => { const el = [...document.querySelectorAll(${q(sel)})].find(e => e.textContent.trim() === ${q(text)});
        if (!el) throw new Error('no ' + ${q(sel)} + ' with text ' + ${q(text)}); el.click(); })()`);
      await sleep(150);
    },
    /** Set an input/textarea/select value the way React sees a user edit. */
    fill: async (sel, value, root = 'document') => {
      await evaluate(`(() => { const el = ${root}.querySelector(${q(sel)}); if (!el) throw new Error('missing ' + ${q(sel)});
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype
          : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${q(value)});
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', {bubbles: true})); })()`);
      await sleep(300); // let React re-render (enables buttons that depend on the value)
    },
    close: () => { try { ws.close(); } catch {} proc.kill(); setTimeout(() => rmSync(profile, {recursive: true, force: true}), 500); },
  };
  return b;
}

/** Run one scenario: prints each check, exits non-zero on the first failure. */
export async function scenario(name, port, body) {
  const b = await launch(port);
  const expect = (cond, msg) => { if (!cond) throw new Error(msg); console.log('  ok:', msg); };
  console.log(`# ${name} (${BASE})`);
  try { await body(b, expect); console.log(`PASS ${name}`); }
  catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
  finally { b.close(); }
}

// ---- accounts (real sign-in: the API refuses project data without a client token) ----------------
// The API for these tests runs with MUDRIK_ENABLE_FIXTURE=1 on its own database, with one studio made by
// scripts/create_studio.py (see README.md). Defaults match the README commands.
export const STUDIO = process.env.E2E_STUDIO ?? 'e2e-studio';
export const STUDIO_EMAIL = process.env.E2E_STUDIO_EMAIL ?? 'admin@e2e-studio.test';
export const STUDIO_PASSWORD = process.env.E2E_STUDIO_PASSWORD ?? 'e2e-studio-pass';

export async function api(path, {token, method = 'GET', body} = {}) {
  const r = await fetch(API + path, {method, headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)});
  return {status: r.status, body: await r.json().catch(() => null)};
}

/** A fresh client account: {token, user}. */
export async function newClient() {
  const r = await api('/auth/signup', {method: 'POST', body: {email: `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@client.test`, password: 'e2e-client-pass', name: 'E2E client'}});
  if (r.status !== 201) throw new Error('sign-up failed: ' + JSON.stringify(r));
  return r.body;
}

/** Store an account in the browser the way the sign-in page does, optionally with an open project. */
export async function signInBrowser(b, account, projectId) {
  await b.goto(BASE + '/');
  await b.evaluate(`localStorage.clear(); localStorage.setItem('mudrik.auth', ${JSON.stringify(JSON.stringify(account))});
    ${projectId ? `localStorage.setItem('mudrik.currentProject', ${JSON.stringify(projectId)});` : ''}`);
}

/** The hand-written coffee spec as a project of this client (test-only fixture endpoint). */
export async function fixtureProject(token) {
  const r = await api('/sessions', {token, method: 'POST', body: {studio: STUDIO}});
  if (r.status !== 201) throw new Error('fixture project failed (is MUDRIK_ENABLE_FIXTURE=1 set on the API?): ' + JSON.stringify(r));
  return r.body;
}
