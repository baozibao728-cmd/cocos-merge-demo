#!/usr/bin/env node
// 用无头 Chrome 自动跑网页版：截图、点击、拖拽、读 JS 变量。测试和性能测试都用它。
// 用法：node tools/cdp.mjs <url> <steps.json> [outDir]
// steps: [{ "wait": 2000 }, { "shot": "a.png" }, { "tap": [x, y] }, { "drag": [x1, y1, x2, y2] },
//         { "eval": "expr", "as": "name" }, { "waitFor": "expr", "timeout": 20000 }, { "reload": true }]
// 坐标是页面 CSS 像素（视口 430×860）。
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, stepsFile, outDir = '.'] = process.argv.slice(2);
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
const W = Number(process.env.VW || 430);
const H = Number(process.env.VH || 860);
const PORT = 9333 + Math.floor(Math.random() * 500);
const profile = join(process.env.CDP_PROFILE_ROOT || tmpdir(), 'cdp-profile-' + PORT);
mkdirSync(outDir, { recursive: true });

const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
let id = 0;
const pending = new Map();
const logs = [];
function send(method, params = {}) {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method, params }));
  return new Promise((res, rej) => pending.set(i, { res, rej }));
}

async function connect() {
  for (let k = 0; k < 50; k++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    await sleep(200);
  }
  throw new Error('chrome did not start');
}

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
}

async function mouse(type, x, y) {
  await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1 });
}

const results = {};
try {
  ws = new WebSocket(await connect());
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id);
      pending.delete(d.id);
      d.error ? p.rej(new Error(d.error.message)) : p.res(d.result);
    } else if (d.method === 'Runtime.consoleAPICalled') {
      logs.push(d.params.type + ': ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (d.method === 'Runtime.exceptionThrown') {
      logs.push('EXCEPTION: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url });
  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    if (s.reload) await send('Page.reload', {});
    if (s.navigate) await send('Page.navigate', { url: s.navigate });
    if (s.waitFor) {
      const t0 = Date.now();
      let v;
      while (Date.now() - t0 < (s.timeout || 20000)) {
        v = await evaluate(s.waitFor);
        if (v && !v.error) break;
        await sleep(250);
      }
      results[s.as || 'waitFor'] = v;
    }
    if (s.eval) results[s.as || 'eval'] = await evaluate(s.eval);
    if (s.tap) {
      await mouse('mousePressed', ...s.tap);
      await sleep(60);
      await mouse('mouseReleased', ...s.tap);
    }
    if (s.drag) {
      const [x1, y1, x2, y2] = s.drag;
      await mouse('mousePressed', x1, y1);
      for (let k = 1; k <= 12; k++) {
        await sleep(16);
        await mouse('mouseMoved', x1 + ((x2 - x1) * k) / 12, y1 + ((y2 - y1) * k) / 12);
      }
      await sleep(30);
      await mouse('mouseReleased', x2, y2);
    }
    if (s.shot) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(outDir, s.shot), Buffer.from(r.data, 'base64'));
    }
  }
} catch (e) {
  results.error = String(e);
} finally {
  results.logs = logs.slice(-40);
  console.log(JSON.stringify(results, null, 1));
  try { await send('Browser.close'); } catch { /* ignore */ }
  chrome.kill();
}
