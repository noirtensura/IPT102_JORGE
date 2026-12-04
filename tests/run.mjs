import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const verifyRecognition = args.includes("--recognition");
const cameraFixture = args.find(arg => arg.startsWith("--camera-fixture="))?.slice("--camera-fixture=".length);
const base = new URL(args.find(arg => !arg.startsWith("--")) ?? "http://localhost/IPT_JORGE/");
if (!base.pathname.endsWith("/")) base.pathname += "/";
assert(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Run these checks against a local PHP server.");

const browser = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(existsSync);
assert(browser, "Install Chrome or Edge to run the browser checks.");

const pages = {
  "landingpage.php": "Welcome",
  "scan.php": "Scan Waste",
  "scan-result.php": "Scan Result",
  "overview.php": "Overview",
  "history.php": "History",
  "waste-guide.php": "Waste Guide",
};
for (const [page, title] of Object.entries(pages)) {
  const response = await fetch(new URL(page, base));
  assert.equal(response.status, 200, `PHP page did not load: ${page}`);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  assert((await response.text()).includes(`<title>${title} · EcoSort</title>`), `Incorrect page title: ${page}`);
}
for (const [page, location] of [["", "landingpage.php"], ["index.html", "landingpage.php"], ["analytics.php", "history.php"]]) {
  const response = await fetch(new URL(page, base), { redirect: "manual" });
  assert.equal(response.status, 302, `Redirect failed: ${page || "/"}`);
  assert.equal(response.headers.get("location"), location);
}
assert.equal((await fetch(new URL("includes/layout.php", base))).status, 404);
const wasm = await fetch(new URL("assets/vendor/onnxruntime/ort-wasm-simd-threaded.wasm", base), { method: "HEAD" });
assert.match(wasm.headers.get("content-type") ?? "", /application\/wasm/);
console.log("PASS PHP routes, legacy redirects, and model asset delivery");

async function waitFor(probe, message, timeout = 10000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await probe();
    if (result) return result;
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error(message);
}

const profile = mkdtempSync(join(tmpdir(), "ecosort-check-"));
const chrome = spawn(browser, [
  "--headless=new", "--no-first-run", "--disable-extensions", "--disable-background-networking",
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  ...(cameraFixture ? [`--use-file-for-fake-video-capture=${resolve(cameraFixture)}`] : []),
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
], { stdio: "ignore", windowsHide: true });
const exited = new Promise(resolve => {
  chrome.once("exit", resolve);
  chrome.once("error", resolve);
});
let socket;
let send;

async function connect() {
  const portFile = join(profile, "DevToolsActivePort");
  const port = await waitFor(() => {
    try {
      return readFileSync(portFile, "utf8").split(/\r?\n/)[0];
    } catch (error) {
      if (!["ENOENT", "EBUSY"].includes(error.code)) throw error;
      return false;
    }
  }, "Chrome devtools did not start.");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await once(socket, "open", { signal: AbortSignal.timeout(10000) });
  const pending = new Map();
  let nextID = 0;
  socket.addEventListener("message", event => {
    const response = JSON.parse(event.data);
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    if (response.error) request.reject(new Error(response.error.message));
    else request.resolve(response.result);
  });
  socket.addEventListener("close", () => {
    pending.forEach(request => request.reject(new Error("Chrome closed")));
    pending.clear();
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextID;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(fn, ...parameters) {
  const expression = `(${fn})(${parameters.map(value => JSON.stringify(value)).join(",")})`;
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

const exists = selector => evaluate(selector => Boolean(document.querySelector(selector)), selector);
const content = selector => evaluate(selector => document.querySelector(selector)?.textContent.trim(), selector);
const click = selector => evaluate(selector => document.querySelector(selector).click(), selector);
const currentRoute = expected => waitFor(() => evaluate(route => document.body?.dataset.route === route, expected), `Expected ${expected} screen`);
const action = name => `[data-action="${name}"]`;
const viewport = (width, height = 900) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

async function assertFitsViewport(label) {
  const overflow = await evaluate(() => {
    const regions = [document.documentElement, ...document.querySelectorAll("main, #history-list, dialog[open]")];
    return regions.filter(region => region.scrollHeight > region.clientHeight + 1 || region.scrollWidth > region.clientWidth + 1)
      .map(region => `${region.id || region.tagName} ${region.scrollWidth}×${region.scrollHeight} exceeds ${region.clientWidth}×${region.clientHeight}`);
  });
  assert.deepEqual(overflow, [], label);
  assert(await evaluate(() => Math.abs(document.querySelector(".app-shell").getBoundingClientRect().height - innerHeight) <= 1), `${label} should fill the viewport`);
}

async function open(page, expected) {
  const oldOrigin = await evaluate(() => performance.timeOrigin);
  const { errorText } = await send("Page.navigate", { url: new URL(page, base).href });
  assert(!errorText, errorText);
  await waitFor(async () => {
    try {
      return await evaluate((route, origin) => document.body?.dataset.route === route && performance.timeOrigin !== origin, expected, oldOrigin);
    } catch (error) {
      if (!/context|navigat/i.test(error.message)) throw error;
      return false;
    }
  }, `Couldn’t open ${page}`);
}

async function setField(selector, value, event = "change") {
  await evaluate((selector, value, event) => {
    const field = document.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new Event(event, { bubbles: true }));
  }, selector, value, event);
}

async function uploadFixture(name, input = "#image-file", preview = ".preview-image") {
  const { root: document } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", { nodeId: document.nodeId, selector: input });
  await send("DOM.setFileInputFiles", { nodeId, files: [join(root, "tests", "fixtures", `${name}.jpg`)] });
  await waitFor(() => exists(preview), `Photo preview failed: ${name}`);
}

async function analyzeFixture(name, material = name) {
  await uploadFixture(name);
  await click(action("classify"));
  await waitFor(() => evaluate(() => document.body.dataset.route === "result" || !!document.querySelector("#upload-error:not([hidden])")), "Photo analysis did not finish", 35000);
  assert.equal(await evaluate(() => document.body.dataset.route), "result", await content("#upload-error"));
  assert.equal(await evaluate(() => document.querySelector("#result-material").value), material);
}

async function saveResult() {
  await click(action("save-result"));
  await waitFor(() => exists(".result-saved"), "Scan was not saved");
  assert(!(await exists(action("save-result"))));
}

async function screenshot(name) {
  if (!args.includes("--screenshots")) return;
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const folder = join(root, "artifacts");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.png`), Buffer.from(data, "base64"));
}

try {
  await connect();
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await viewport(1440);
  await open("", "landing");
  assert(await exists("#bottom-nav[hidden]"));
  assert(await exists('.walkthrough-step[data-tour-active] img[src$="sheet-4.png"]'));
  await click("[data-tour-toggle]");
  assert.equal(await content("[data-tour-toggle]"), "Play");
  await screenshot("landing-desktop");
  await click("[data-tour-next]");
  await waitFor(() => exists('.walkthrough-step[data-tour-step="1"][data-tour-active]'), "Next did not show the photo instructions");
  await waitFor(() => evaluate(() => document.querySelectorAll(".walkthrough-step:not([hidden])").length === 1), "The outgoing card remained visible");
  await screenshot("walkthrough-card-2-desktop");
  await click("[data-tour-prev]");
  await click("#proceed");
  await currentRoute("scan");
  assert(await exists('.nav-link[href="scan.php"][aria-current="page"]'));
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector("main")).backgroundColor), "rgb(147, 197, 114)");
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector(".scan-panel")).backgroundColor), "rgb(255, 255, 255)");
  assert.equal(await evaluate(() => getComputedStyle(document.querySelector('[data-action="choose-file"]')).backgroundColor), "rgb(36, 74, 115)");
  await screenshot("scan-desktop");
  await click(action("about"));
  assert(await exists("#about-dialog[open]"));
  await click(`#about-dialog ${action("close-dialog")}`);
  console.log("PASS landing controls, scanner navigation, and About");

  await open("history.php", "history");
  assert.equal(await content('[data-stat="total"]'), "0");
  assert(await exists("#history-list .empty-state"));
  await open("scan.php", "scan");
  await evaluate(() => {
    const input = document.querySelector("#image-file");
    const files = new DataTransfer();
    files.items.add(new File(["text"], "invalid.jpg", { type: "image/jpeg" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await waitFor(() => exists("#upload-error:not([hidden])"), "Invalid image wasn’t rejected");
  assert.match(await content("#upload-error"), /JPEG, PNG, or WebP/);
  assert(!(await exists(action("classify"))));

  await evaluate(() => {
    const files = new DataTransfer();
    files.items.add(new File(["a"], "a.jpg"));
    files.items.add(new File(["b"], "b.jpg"));
    document.querySelector("#dropzone").dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true }));
  });
  assert.match(await content("#upload-error"), /one photo at a time/);

  const fileName = '<item> & "photo".png';
  await evaluate(async name => {
    const canvas = document.createElement("canvas");
    const photo = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const files = new DataTransfer();
    files.items.add(new File([photo], name, { type: "image/png" }));
    document.querySelector("#dropzone").dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true }));
  }, fileName);
  await waitFor(() => exists(".preview-image"), "The dropped photo wasn’t previewed");
  assert.equal(await content(".file-info span"), fileName);
  await click(action("manual-result"));
  await currentRoute("result");
  assert.equal(await content(".result-file"), fileName);
  assert(!(await exists(".result-file item")));
  await click(action("scan-another"));
  await currentRoute("scan");

  await uploadFixture("plastic");
  await click(action("classify"));
  await click(`.scan-actions ${action("reset")}`);
  await currentRoute("scan");
  assert(!(await exists(".preview-image")));

  for (const material of ["plastic", "paper", "metal", "glass"]) {
    if (material === "glass") await viewport(320, 568);
    await analyzeFixture(material);
    assert(Number(await evaluate(() => document.querySelector('[role="meter"]').getAttribute("aria-valuenow"))) >= 65);
    if (material === "glass") {
      await assertFitsViewport("Unsaved scan result at 320×568");
      await viewport(1440);
    }
    await saveResult();
    if (material === "glass") await screenshot("result-desktop");
    await click(action("scan-another"));
    await currentRoute("scan");
  }

  await analyzeFixture("unknown", "uncertain");
  assert(!(await exists('[role="meter"]')));
  await setField("#result-material", "paper");
  assert.equal(await content("#result-title"), "Paper");
  assert(!(await exists('[role="meter"]')));
  await saveResult();
  await open("scan-result.php", "result");
  assert.equal(await content("#result-title"), "Paper");
  assert(await exists(".result-image img"));
  assert(await exists(".result-saved"));
  console.log("PASS upload validation, canceled inference, four real material predictions, uncertain result, and manual correction");

  await click('main a[href="overview.php"]');
  await currentRoute("overview");
  assert.equal(await content('[data-stat="total"]'), "5");
  assert(await exists('.overview-summary a[href="scan-result.php"]'));
  await screenshot("overview-desktop");
  await click('.overview-links a[href="history.php"]');
  await currentRoute("history");
  assert.equal(await content('[data-stat="total"]'), "5");
  assert.equal(await evaluate(() => document.querySelector(".material-ranking li").dataset.material), "paper");
  assert.equal(await content(".material-ranking strong"), "2");
  assert.equal(await evaluate(() => document.querySelectorAll("tbody tr").length), 5);
  await screenshot("history-desktop");
  await setField("#history-search", "glass", "input");
  assert.equal(await content("#history-count"), "(1)");
  await setField("#history-filter", "metal");
  assert.equal(await content("#history-count"), "(0)");
  await click(action("reset-history-filters"));
  assert.equal(await content("#history-count"), "(5)");
  await click(action("record"));
  assert(await exists("#record-dialog[open] .record-detail-image img"));
  await click('#record-dialog a[href="waste-guide.php?material=paper"]');
  await currentRoute("guide");
  assert(await exists("#guide-dialog[open]"));
  assert.equal(await content("#guide-dialog-title"), "Paper");
  await click(`#guide-dialog ${action("close-dialog")}`);
  await setField("#guide-filter", "all");
  await setField("#guide-search", "bottles", "input");
  assert(await exists(".guide-card.material-plastic"));
  assert(await exists(".guide-card.material-glass"));
  await setField("#guide-search", "", "input");
  await screenshot("guide-desktop");
  await evaluate(() => { history.back(); });
  await currentRoute("history");
  console.log("PASS persistent history, rankings, search, details, and guide links");

  await viewport(320, 568);
  await click('.nav-link[href="scan.php"]');
  await currentRoute("scan");
  await evaluate(() => {
    const tab = document.querySelector("#upload-tab");
    tab.focus();
    tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert(await exists('#camera-tab[aria-selected="true"]'));
  await click(action("start-camera"));
  await waitFor(() => exists(`${action("capture")}:enabled`), "Live camera did not start");
  await assertFitsViewport("Live camera at 320×568");
  await evaluate(() => { window.cameraTrack = document.querySelector("#camera-preview").srcObject.getVideoTracks()[0]; });
  await click(action("capture"));
  await waitFor(() => exists(".preview-image"), "Camera capture did not create a photo");
  await assertFitsViewport("Captured photo at 320×568");
  assert.equal(await evaluate(() => window.cameraTrack.readyState), "ended");
  await click(action("start-camera"));
  await waitFor(() => exists(`${action("capture")}:enabled`), "Camera could not retake");
  await evaluate(() => { window.cameraTrack = document.querySelector("#camera-preview").srcObject.getVideoTracks()[0]; });
  await click('.nav-link[href="history.php"]');
  await currentRoute("history");
  assert.equal(await evaluate(() => window.cameraTrack.readyState), "ended");
  console.log("PASS camera capture, retake, and release on navigation using Chromium’s test camera");

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const sizes = [[320, 568], [375, 667], [390, 844], [768, 600], [1024, 600], [1366, 640], [1440, 900]];
  for (const [width, height] of sizes) {
    await viewport(width, height);
    for (const [page, route] of [
      ["landingpage.php", "landing"], ["scan.php", "scan"], ["scan-result.php", "result"],
      ["overview.php", "overview"], ["history.php", "history"], ["waste-guide.php", "guide"],
    ]) {
      await open(page, route);
      await assertFitsViewport(`${page} at ${width}×${height}`);
      if (width === 375) await screenshot(`${route}-mobile`);
      if (route === "landing") {
        for (const step of [1, 2, 3]) {
          await click("[data-tour-next]");
          assert(await exists(`.walkthrough-step[data-tour-step="${step}"][data-tour-active]`));
          assert(await evaluate(() => document.querySelectorAll(".walkthrough-step:not([hidden])").length === 1));
          await assertFitsViewport(`Landing card ${step + 1} at ${width}×${height}`);
          if (width === 375 && step === 1) await screenshot("walkthrough-card-2-mobile");
        }
      }
      if (width === 320 && route === "history") {
        const seen = new Set();
        assert(await exists(`${action("history-next")}:enabled`), "Compact history should paginate");
        while (true) {
          for (const id of await evaluate(() => [...document.querySelectorAll('tbody [data-action="record"]')].map(button => button.dataset.id))) seen.add(id);
          await assertFitsViewport("Paginated history at 320×568");
          if (!(await exists(`${action("history-next")}:enabled`))) break;
          await click(action("history-next"));
        }
        assert.equal(seen.size, 5, "History pagination must show every saved scan");
        assert(await exists(`${action("history-prev")}:enabled`));
        await setField("#history-search", "no matching scan", "input");
        assert.equal(await content("#history-count"), "(0)");
        await assertFitsViewport("Empty history search at 320×568");
        await click(action("reset-history-filters"));
      }
      if (width === 320 && route === "guide") {
        await click('.guide-card.material-glass');
        assert.equal(await content("#guide-dialog-title"), "Glass");
        await assertFitsViewport("Glass instructions at 320×568");
        await click(`#guide-dialog ${action("close-dialog")}`);
        await click('[data-material="special"]');
        assert.equal(await content("#guide-dialog-title"), "Special handling");
        await assertFitsViewport("Special handling at 320×568");
        await click(`#guide-dialog ${action("close-dialog")}`);
      }
    }
  }
  console.log("PASS all six screens fit at 100% across seven mobile and desktop viewport sizes");

  await open("history.php", "history");
  await click(action("clear-history"));
  assert(await exists("#clear-dialog[open]"));
  await click("#clear-dialog .button.secondary");
  assert.equal(await content('[data-stat="total"]'), "5");
  await click(action("clear-history"));
  await click(action("confirm-clear"));
  await waitFor(() => exists("#history-list .empty-state"), "History did not clear");
  await open("history.php", "history");
  assert.equal(await content('[data-stat="total"]'), "0");
  await open("overview.php", "overview");
  assert.equal(await content(".overview-summary h2"), "No recent result");
  console.log("PASS confirmed history deletion survives reload");

  if (verifyRecognition) {
    const recognition = "#recognition-root";
    const cameraButton = name => evaluate(name => {
      const button = [...document.querySelectorAll("#recognition-root button")].find(candidate => candidate.textContent === name);
      if (!button || button.disabled) throw new Error(`Camera control unavailable: ${name}`);
      button.click();
    }, name);
    const openChoices = title => click(`button.recognition-choice[aria-label="${title}"]`);
    const selectChoice = value => click(`dialog.recognition-choice-dialog[open] button[data-value="${value}"]`);
    await viewport(1280, 850);
    await open("scan.php", "scan");
    await click('a[href="recognition.php"]');
    await currentRoute("recognition");
    await waitFor(() => exists('.recognition-status [data-available="true"]'), "Detection service did not become ready", 35000);
    await uploadFixture("metal", `${recognition} input[type="file"]`, ".recognition-media img");
    await click(".recognition-controls .primary");
    await waitFor(() => exists(".recognition-results"), "The recognition result did not arrive", 35000);
    assert.match(await content(".recognition-suggestion"), /aluminum can/i);
    assert(!(await exists(".recognition-guide")), "A model suggestion must not show disposal advice before confirmation");
    assert(await exists(".recognition-box"), "The real prediction should produce a box");
    assert(await evaluate(() => {
      const image = document.querySelector(".recognition-media img").getBoundingClientRect();
      const box = document.querySelector(".recognition-box").getBoundingClientRect();
      return box.left > image.left && box.right < image.right && box.top > image.top && box.bottom < image.bottom;
    }), "The detection box should align with the visible image");
    await click(".recognition-result .button-row button");
    await waitFor(async () => (await content(".recognition-category")) === "Recyclable where accepted", "Confirming the model suggestion did not open guidance");
    assert.equal(await content(".recognition-box[data-confirmed=true] span"), "1. Aluminum can");
    await click('.recognition-guide-actions button:nth-child(3)');
    assert.match(await content(".recognition-guide"), /sharp edges/i);
    await openChoices("More guidance");
    await selectChoice("Preparation");
    assert.match(await content(".recognition-guide"), /rinse, and dry/i);
    await screenshot("recognition-desktop");
    await click(".recognition-result-heading .text-button");
    await openChoices("Choose an item or material");
    await evaluate(() => {
      const search = document.querySelector('dialog[open] input[type="search"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(search, "residual");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await waitFor(() => evaluate(() => document.querySelectorAll('dialog[open] button[data-value]').length === 1), "Item search did not filter the choices");
    await assertFitsViewport("Searchable item picker");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await waitFor(async () => (await content(".recognition-category")) === "Residual", "Manual correction did not change guidance");
    assert.equal(await content(".recognition-box[data-confirmed=true] span"), "1. Residual waste");
    for (const [width, height] of [...sizes, [1280, 850]]) {
      await viewport(width, height);
      await assertFitsViewport(`Recognition guidance at ${width}×${height}`);
      if (width < 720) {
        await click(".recognition-pane-switch");
        await assertFitsViewport(`Recognition preview and controls at ${width}×${height}`);
        await click(".recognition-pane-switch");
      }
      if (width === 390) await screenshot("recognition-mobile");
    }
    await click(".recognition-controls .primary");
    await waitFor(async () => (await content(".recognition-result h3")) === "1. Confirm the item", "Rescanning did not start a new review");
    assert(!(await exists(".recognition-guide")), "A prior confirmation carried over to a new scan");
    await evaluate(async () => {
      const response = await fetch("tests/fixtures/unknown.jpg");
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([await response.blob()], "unknown.jpg", { type: "image/jpeg" }));
      document.querySelector(".recognition-viewport").dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
    });
    await waitFor(async () => (await content(".recognition-controls .file-info")) === "unknown.jpg", "Dropped image did not open");
    await click(".recognition-controls .primary");
    await waitFor(async () => (await content(".recognition-result .fine-print"))?.includes("Tentative match"), "The low-confidence result did not show as tentative", 35000);
    assert(!(await exists(".recognition-guide")), "A tentative match showed disposal advice without confirmation");
    await viewport(320, 568);
    await assertFitsViewport("Recognition tentative result at 320×568");
    await openChoices("Result item");
    await assertFitsViewport("Result item picker at 320×568");
    await selectChoice("1");
    assert.match(await content(".recognition-result h3"), /^2\./);
    await assertFitsViewport("Recognition second result at 320×568");
    await click(".recognition-pane-switch");
    await click("#recognition-tab-camera");
    await cameraButton("Start camera");
    await waitFor(async () => (await content(".recognition-controls [role=status]")) === "Live detection active", "Camera frames did not reach the detector", 35000);
    if (cameraFixture) await waitFor(() => exists('.recognition-box[data-tentative="false"]'), "Replayed waste frame did not stabilize");
    await assertFitsViewport("Recognition live camera at 320×568");
    await cameraButton("Pause scanning");
    await waitFor(() => exists(".recognition-results"), "Paused frame is missing results");
    assert(!(await exists(".recognition-guide")), "A live suggestion showed disposal advice without confirmation");
    await assertFitsViewport("Recognition paused results at 320×568");
    await click(".recognition-pane-switch");
    await cameraButton("Rescan");
    await waitFor(() => exists(".recognition-media img"), "Rescan did not receive another frame", 35000);
    await evaluate(() => { window.ecosortTestTrack = document.querySelector("video").srcObject.getVideoTracks()[0]; });
    await cameraButton("Capture photo");
    await waitFor(() => evaluate(() => window.ecosortTestTrack.readyState === "ended"), "Capturing did not release the camera");
    assert(await exists(".recognition-results"));
    await click(".recognition-pane-switch");
    await cameraButton("Rescan");
    await waitFor(() => exists(".recognition-media img"), "Capture rescan did not receive another frame", 35000);
    await evaluate(() => { window.ecosortTestTrack = document.querySelector("video").srcObject.getVideoTracks()[0]; });
    await click('.nav-link[href="scan.php"]');
    await currentRoute("scan");
    await waitFor(() => evaluate(() => window.ecosortTestTrack.readyState === "ended"), "Navigation did not release the camera");
    console.log("PASS AI upload and drag-and-drop, box alignment, searchable correction, guidance choices, paged results, viewport fit, and camera controls");
  }
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    await Promise.race([send("Browser.close").catch(() => {}), delay(500)]);
    socket.close();
  }
  if (chrome.exitCode === null) chrome.kill();
  await Promise.race([exited, delay(2000)]);
  assert.equal(dirname(resolve(profile)), resolve(tmpdir()));
  assert(basename(profile).startsWith("ecosort-check-"));
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    console.warn(`Temporary browser profile still in use: ${profile}`);
  }
}
