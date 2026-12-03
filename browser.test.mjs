import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createLantern } from "./lantern-service.mjs";
import { createRelay } from "./relay.mjs";
import { exitsOf, laneLeft, sparksFor } from "./geometry.mjs";

const folder = fileURLToPath(new URL(".", import.meta.url));
const preview = process.argv.includes("--preview");
const date = preview ? new Date().toISOString().slice(0, 10) : "2026-11-28";
const values = new Map();
const ranks = new Map();
const redis = {
  get: async key => values.get(key),
  async zAdd(key, item) {
    if (!ranks.has(key)) ranks.set(key, new Map());
    ranks.get(key).set(item.member, item.score);
  },
  async zRange(key, start, stop) {
    return [...(ranks.get(key) || [])].sort((a, b) => b[1] - a[1]).slice(start, stop + 1)
      .map(([member, score]) => ({ member, score }));
  },
  mGet: async keys => keys.map(key => values.get(key)),
  async set(key, value) {
    if (values.has(key)) return undefined;
    values.set(key, value);
    return "OK";
  }
};
const host = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (["/api/relay", "/api/lantern"].includes(url.pathname)) {
    const userId = request.headers.cookie?.match(/(?:^|; )testAccount=(\w+)/)?.[1];
    const service = url.pathname === "/api/lantern" ? createLantern : createRelay;
    const relay = service({ redis, date, userId, postId: "t3_browser_test" });
    response.setHeader("Content-Type", "application/json");
    if (request.method === "POST") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const { status, ...result } = await relay.submit(JSON.parse(Buffer.concat(chunks)));
      response.statusCode = status;
      return response.end(JSON.stringify(result));
    }
    return response.end(JSON.stringify(await relay.state()));
  }
  const assets = { "/": ["index.html", "text/html"], "/sound.js": ["sound.js", "text/javascript"], "/coast-map.webp": ["coast-map.webp", "image/webp"], "/game.js": ["game.js", "text/javascript"], "/lantern.html": ["lantern.html", "text/html"], "/lantern.js": ["lantern.js", "text/javascript"], "/watcher.html": ["watcher.html", "text/html"] };
  if (!assets[url.pathname]) {
    response.statusCode = 404;
    return response.end();
  }
  if (preview && ["/", "/lantern.html"].includes(url.pathname)) {
    const account = url.searchParams.get("player");
    if (["alpha", "bravo", "charlie"].includes(account)) {
      response.setHeader("Set-Cookie", "testAccount=" + account + "; Path=/; HttpOnly; SameSite=Strict");
    }
  }
  const [file, type] = assets[url.pathname];
  response.setHeader("Content-Type", type);
  response.end(await readFile(join(folder, "dist", "client", file)));
});
await new Promise(resolve => host.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + host.address().port + "/";
if (preview) {
  console.log("Local preview: " + url);
  console.log("The Watcher: " + url + "watcher.html");
  console.log("Solo-first Lantern: " + url + "lantern.html?player=alpha");
  console.log("Add ?player=alpha, ?player=bravo or ?player=charlie to simulate each account.");
  await new Promise(resolve => host.once("close", resolve));
}
const profile = await mkdtemp(join(folder, ".edge-test-"));
const browser = spawn(process.env.GHOST_EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", [
  "--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-port=0",
  "--user-data-dir=" + profile, "about:blank"
], { stdio: "ignore", windowsHide: true });
let socket;
let sequence = 0;
const pending = new Map();
const errors = [];

async function until(check) {
  const end = Date.now() + 10000;
  do {
    if (await check()) return;
    await sleep(60);
  } while (Date.now() < end);
  throw new Error("Timed out waiting for browser state");
}

function send(method, params = {}, sessionId) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

async function newPage(user, mobile = false, entry = "") {
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, returnByValue: true });
    assert.equal(exceptionDetails, undefined, result.description);
    return result.value;
  };
  await call("Runtime.enable");
  await call("Network.enable");
  await call("Network.setCookie", { url, name: "testAccount", value: user });
  await call("Emulation.setDeviceMetricsOverride", {
    width: mobile ? 390 : 1024, height: mobile ? 844 : 760, deviceScaleFactor: mobile ? 3 : 1, mobile
  });
  if (mobile) await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await call("Page.navigate", { url: url + entry });

  const heading = text => until(() => evaluate("document.querySelector('#heading')?.textContent === " + JSON.stringify(text)));
  const click = () => evaluate("document.querySelector('#primary').click()");
  async function draw(lane, startY = 201, exitIndex = 0, save = true) {
    const left = laneLeft(lane);
    const exit = exitsOf(lane)[exitIndex];
    const points = [[left, startY], ...sparksFor(date, { points: [{ y: startY }] }).map(([x, y]) => [left + x, y]), [exit.x, exit.y]];
    for (let index = 0; index < points.length; index++) {
      const [x, y] = points[index];
      const [clientX, clientY] = await evaluate(`(() => {
        const board = document.querySelector('#board');
        const rect = board.getBoundingClientRect();
        const width = ${mobile ? 374 : 1080};
        const offset = ${mobile ? left - 25 : 0};
        return [rect.left + board.clientLeft + (${x} - offset) * board.clientWidth / width,
          rect.top + board.clientTop + ${y} * board.clientHeight / 390];
      })()`);
      if (mobile) {
        await call("Input.dispatchTouchEvent", { type: index ? "touchMove" : "touchStart", touchPoints: [{ x: clientX, y: clientY }] });
      } else {
        await call("Input.dispatchMouseEvent", {
          type: index ? "mouseMoved" : "mousePressed", x: clientX, y: clientY,
          button: index ? "none" : "left", buttons: 1, clickCount: 1
        });
      }
      await sleep(22);
    }
    if (mobile) await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.equal(await evaluate("document.querySelector('#score').textContent"), "6 / 6 sparks", JSON.stringify({ errors, heading: await evaluate("document.querySelector('#heading').textContent") }));
    if (save) await click();
  }
  async function drawLantern(points) {
    for (const [index, [x, y]] of points.entries()) {
      const [clientX, clientY] = await evaluate(`(() => {
        const canvas = document.querySelector('#board');
        const rect = canvas.getBoundingClientRect();
        return [rect.left + canvas.clientLeft + ${x} * canvas.clientWidth / 760,
          rect.top + canvas.clientTop + ${y} * canvas.clientHeight / 420];
      })()`);
      if (mobile) {
        await call("Input.dispatchTouchEvent", { type: index ? "touchMove" : "touchStart", touchPoints: [{ x: clientX, y: clientY }] });
      } else {
        await call("Input.dispatchMouseEvent", {
          type: index ? "mouseMoved" : "mousePressed", x: clientX, y: clientY,
          button: index ? "none" : "left", buttons: 1, clickCount: 1
        });
      }
      await sleep(28);
    }
    if (mobile) await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  return { heading, click, draw, drawLantern, evaluate, call, reload: () => call("Page.reload"), screenshot: () => call("Page.captureScreenshot") };
}

try {
  let port;
  await until(async () => {
    port = (await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "")).split(/\r?\n/)[0];
    return port;
  });
  const info = await (await fetch("http://127.0.0.1:" + port + "/json/version")).json();
  socket = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
    const handler = pending.get(message.id);
    if (!handler) return;
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
    else handler.resolve(message.result);
  });

  const a = await newPage("alpha");
  await a.heading("Leave the first trace");
  await a.click();
  await a.draw(0, 201, 0, false);
  await a.evaluate("Array.from(document.querySelectorAll('#signals button')).find(b => b.textContent === 'Follow the Echo').click()");
  await a.click();
  await a.heading("Your trace is on the board");
  await a.reload();
  await a.heading("Your trace is on the board");

  const b = await newPage("bravo", true);
  await b.heading("Pick up the last player’s trace");
  assert.match(await b.evaluate("document.querySelector(\x27#echo\x27).textContent"), /numbered sparks/);
  assert.match(await b.evaluate("document.querySelector('#incoming-signal').textContent"), /Follow the Echo/);
  assert.equal(await b.evaluate("document.querySelector('main').dataset.playback"), "ghost");
  assert.equal(await b.evaluate("document.querySelector('#timer').hidden"), true);
  await b.evaluate("document.querySelector('#skip-ghost').click()");
  assert.equal(await b.evaluate("document.querySelector('main').hasAttribute('data-playback')"), false);
  const [sparkX, sparkY] = sparksFor(date)[0];
  const priorColor = await b.evaluate(`Array.from(document.querySelector('#board').getContext('2d')
    .getImageData(${2 * (laneLeft(0) + sparkX)}, ${2 * sparkY}, 1, 1).data)`);
  assert.deepEqual(priorColor, [121, 235, 255, 255]);
  await b.click();
  assert.equal(await b.evaluate("document.querySelector('#board').width"), 748);
  assert.equal(await b.evaluate("document.documentElement.scrollWidth"), 390);
  assert.equal(await b.evaluate("document.querySelector(\x27#progress\x27).max"), 47);
  assert.deepEqual(await b.evaluate("Array.from(document.querySelectorAll('.station'), m => m.dataset.state)"), ["done", "current", "pending"]);
  assert.ok(await b.evaluate("document.querySelector('#primary').getBoundingClientRect().bottom < 690"), "Save stays in reach on a short phone");
  await b.draw(1, 106, 1, false);
  assert.equal(await b.evaluate("document.querySelector('#primary').textContent"), "Pass the light");
  assert.match(await b.evaluate("document.querySelector('#result').textContent"), /Surge beacon lit/);
  if (process.env.GHOST_CAPTURE === "1" || process.env.GHOST_RELAY_CAPTURE === "1") {
    const { data } = await b.screenshot();
    await writeFile(join(folder, "ghost-relay-mobile.png"), Buffer.from(data, "base64"));
  }
  await b.evaluate("document.querySelector('#rewind').click()");
  assert.equal(await b.evaluate("document.querySelector('#score').textContent"), "0 / 6 sparks");
  assert.equal(await b.evaluate("document.querySelector('#primary').disabled"), true);
  await b.draw(1, 106, 1);
  await b.heading("Your trace is on the board");
  await b.reload();
  await b.heading("Your trace is on the board");

  const c = await newPage("charlie");
  await c.heading("Pick up the last player’s trace");
  await c.click();
  assert.equal(await c.evaluate("document.querySelector(\x27#progress\x27).max"), 45);
  await c.draw(2, 296);
  await c.heading("Three traces. One trail.");
  assert.equal(await c.evaluate("document.querySelector(\x27#echo\x27).textContent"), "2 / 2 echoes matched.");
  assert.match(await c.evaluate("document.querySelector(\x27#result\x27).textContent"), /1 \/ 2 surge links/);
  assert.equal(await c.evaluate("document.querySelector('#score').textContent"), "18 / 18 sparks");
  assert.equal(await c.evaluate("document.querySelector('#replay').hidden"), false);
  assert.match(await c.evaluate("document.querySelector('#hint').textContent"), /coast is lit/i);
  assert.equal(await c.evaluate("document.querySelectorAll('.station[data-state=done]').length"), 3);
  const finalPixel = `Array.from(document.querySelector('#board').getContext('2d')
    .getImageData(${exitsOf(2)[0].x}, ${exitsOf(2)[0].y}, 1, 1).data).join(',')`;
  assert.equal(await c.evaluate("document.querySelector('main').dataset.playback"), "finale");
  await until(async () => (await c.evaluate(finalPixel)) === "238,244,255,255");
  const finished = await c.evaluate(finalPixel);
  await c.evaluate("document.querySelector('#replay').click()");
  await until(async () => (await c.evaluate(finalPixel)) !== finished);
  await until(async () => (await c.evaluate(finalPixel)) === finished);
  await a.reload();
  await a.heading("Three traces. One trail.");
  await c.evaluate("document.querySelector(\x27#practice\x27).click()");
  await c.heading("Leave the first trace");
  await c.click();
  assert.equal(await c.evaluate("document.activeElement?.id"), "board");
  for (const [key, steps] of [["ArrowUp", 8], ["ArrowRight", 27]]) {
    for (let step = 0; step < steps; step++) {
      await c.call("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key });
      await c.call("Input.dispatchKeyEvent", { type: "keyUp", key, code: key });
    }
  }
  assert.equal(await c.evaluate("document.querySelector('#primary').disabled"), false, "Keyboard path reaches a gate");
  await c.click();
  await c.heading("Pick up the last player’s trace");
  assert.equal(values.size, 3);
  await c.evaluate("document.querySelector(\x27#practice\x27).click()");
  await c.heading("Three traces. One trail.");
  const solo = await newPage("alpha", true, "lantern.html");
  const titleIs = (page, title) => until(() => page.evaluate("document.querySelector('#title')?.textContent === " + JSON.stringify(title)));
  await titleIs(solo, "The Lantern");
  assert.match(await solo.evaluate("document.querySelector('#source').textContent"), /Starter trace/);
  assert.equal(await solo.evaluate("document.documentElement.scrollWidth"), 390);
  await solo.drawLantern([[76,210], [185,180], [247,180], [425,98], [610,180], [700,210]]);
  await titleIs(solo, "The Key revealed");
  assert.match(await solo.evaluate("document.querySelector('#status').textContent"), /[1-3] \/ 3 sealed rifts/);
  assert.equal(ranks.size, 0, "Finishing does not share automatically");
  if (process.env.GHOST_CAPTURE === "1") {
    await sleep(2400);
    const { data } = await solo.screenshot();
    await writeFile(join(folder, "lantern-reveal.png"), Buffer.from(data, "base64"));
  }
  await solo.evaluate("document.querySelector('#share').click()");
  await until(() => solo.evaluate("document.querySelector('#status').textContent.startsWith('Trace saved.')"));

  const successor = await newPage("bravo", true, "lantern.html");
  await titleIs(successor, "The Lantern");
  await successor.evaluate("document.querySelector('#others').click()");
  await until(() => successor.evaluate("document.querySelector('#choices button') !== null"));
  await successor.evaluate("document.querySelector('#choices button').click()");
  assert.match(await successor.evaluate("document.querySelector('#source').textContent"), /another player/);
  assert.match(await successor.evaluate("document.querySelector('#status').textContent"), /already sealed/);
  await successor.drawLantern([[76,210], [250,237], [495,320], [630,272], [700,210]]);
  await titleIs(successor, "The Night Bird revealed");
  for (const mobile of [false, true]) {
    const watcher = await newPage("charlie", mobile, "watcher.html");
    const phaseIs = phase => until(() => watcher.evaluate("document.querySelector('#scene')?.dataset.phase === " + JSON.stringify(phase)));
    await phaseIs("waiting");
    const aim = async (x, y) => {
      const [clientX, clientY] = await watcher.evaluate(`(() => {
        const box = document.querySelector('#scene').getBoundingClientRect();
        return [box.left + ${x} * box.width / 900, box.top + ${y} * box.height / 570];
      })()`);
      if (mobile) {
        await watcher.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: clientX, y: clientY }] });
        await watcher.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await watcher.call("Input.dispatchMouseEvent", { type: "mousePressed", x: clientX, y: clientY, button: "left", buttons: 1, clickCount: 1 });
        await watcher.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: clientX, y: clientY, button: "left", buttons: 0, clickCount: 1 });
      }
    };
    await aim(600, 463);
    await phaseIs("playing");
    await until(() => watcher.evaluate("document.querySelector('#alert').value > .12"));
    await aim(455, 400);
    await phaseIs("won");
    assert.match(await watcher.evaluate("document.querySelector('#status').textContent"), /door opens/i);
    assert.equal(await watcher.evaluate("document.querySelector('#eyeState').textContent"), "Eye in shadow");
    if (process.env.GHOST_CAPTURE === "1" && !mobile) {
      await watcher.evaluate("document.querySelector('#reset').click()");
      await phaseIs("waiting");
      await aim(480, 411);
      await phaseIs("playing");
      const { data } = await watcher.screenshot();
      await writeFile(join(folder, "watcher-preview.png"), Buffer.from(data, "base64"));
    }
    await watcher.evaluate("document.querySelector('#reset').click()");
    await phaseIs("waiting");
    assert.equal(await watcher.evaluate("document.querySelector('#alert').value"), 0);
  }
  console.log("Watcher: live exposure, simultaneous goal, mouse and 390px touch, reset: OK");
  assert.deepEqual(errors, []);
  console.log("Lantern touch, independent reveal, opt-in save and cross-account fuel/rift inheritance: OK");
  console.log("Three isolated browser sessions, 390px touch handoff, keyboard play, and reload persistence: OK");
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    await Promise.race([send("Browser.close").catch(() => {}), sleep(500)]);
    socket.close();
  }
  if (browser.exitCode === null) browser.kill();
  host.close();
  if (dirname(resolve(profile)) !== resolve(folder) || !basename(profile).startsWith(".edge-test-")) {
    throw new Error("Refusing to remove a browser profile outside the test directory");
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
}
