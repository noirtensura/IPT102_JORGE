import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));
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
  "scan.php": "Scan Waste",
  "waste-guide.php": "Waste Guide",
};
for (const [page, title] of Object.entries(pages)) {
  const response = await fetch(new URL(page, base));
  assert.equal(response.status, 200, `PHP page did not load: ${page}`);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  assert((await response.text()).includes(`<title>${title} · EcoSort</title>`), `Incorrect page title: ${page}`);
}
for (const page of ["", "index.html", "analytics.php", "landingpage.php", "recognition.php", "scan-result.php", "overview.php", "history.php"]) {
  const response = await fetch(new URL(page, base), { redirect: "manual" });
  assert.equal(response.status, 302, `Redirect failed: ${page || "/"}`);
  assert.equal(response.headers.get("location"), "scan.php");
}
assert.equal((await fetch(new URL("includes/layout.php", base))).status, 404);
console.log("PASS PHP Scan and Guide routes and legacy redirects");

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

async function uploadFixture(name) {
  const { root: document } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", { nodeId: document.nodeId, selector: '.recognition-viewport input[type="file"]' });
  await send("DOM.setFileInputFiles", { nodeId, files: [join(fixtures, name + ".jpg")] });
  await waitFor(() => exists(".recognition-media img"), "Photo did not load");
}

async function screenshot(name) {
  if (!args.includes("--screenshots")) return;
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  const folder = join(root, "artifacts");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name + ".png"), Buffer.from(data, "base64"));
}

const button = name => evaluate(name => {
  const target = Array.from(document.querySelectorAll("main button")).find(button => button.textContent.trim() === name);
  if (!target || target.disabled) throw new Error("Unavailable button: " + name);
  target.click();
}, name);

try {
  await connect();
  await send("Page.enable");
  let cameraReply;
  if (verifyRecognition) {
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Network.webSocketFrameReceived" && message.params.response.opcode === 1) {
        cameraReply = JSON.parse(message.params.response.payloadData);
      }
    });
    await send("Network.enable");
  }
  if (!verifyRecognition) await send("Page.addScriptToEvaluateOnNewDocument", { source: "(" + (() => {
    const metal = {
      object_name: "Aluminum can", material_type: "Metal", waste_category: "recyclable",
      disposal_method: "Bring to a materials recovery facility or junk shop.", safety_precautions: "Avoid sharp edges.",
      preparation_instructions: "Empty, rinse, and dry.", recycling_instructions: "Check how your collector accepts cans.",
      recyclability_conditions: "Keep it clean and empty.",
    };
    const unknown = {
      object_name: "Unknown item", material_type: "Material unclear", waste_category: "unknown",
      disposal_method: "Keep it separate while checking local guidance.", safety_precautions: "Set aside possible sharps.",
      preparation_instructions: "Check the item's markings.", recycling_instructions: "Look up the material once you identify it.",
      recyclability_conditions: "Disposal depends on the material.",
    };
    const plastic = {
      ...metal, label: "plastic_manual", object_name: "Rigid plastic", material_type: "Plastic",
      disposal_method: "Take accepted plastic to your collector.",
    };
    const bottle = {
      ...plastic, object_name: "Bottle", material_type: "Plastic or glass",
      disposal_method: "Take the bottle to a collector that accepts its material.",
    };
    window.scanCount = 2;
    function result(width, height) {
      const xOffset = window.boxOffset ?? 0;
      return {
        width, height, warnings: [], status: window.scanCount ? (window.scanUncertain ? "uncertain" : "detected") : "no_detection",
        detections: Array.from({ length: window.scanCount }, (_, index) => {
          const item = index ? bottle : metal;
          return {
            label: index ? "bottle" : "can", object_name: item.object_name, class_id: index,
            confidence: index ? 0.72 : window.scanConfidence ?? 0.9, uncertain: !!window.scanUncertain,
            material_type: item.material_type, recommendation: window.scanUncertain ? unknown : item,
            box: [width * (0.1 + xOffset + (window.overlapBoxes ? 0 : index * 0.4)), height * 0.1,
              width * (0.45 + xOffset + (window.overlapBoxes ? 0 : index * 0.4)), height * 0.8],
          };
        }),
      };
    }
    window.WebSocket = class {
      static OPEN = 1;
      readyState = 1;
      constructor() { setTimeout(() => this.onopen?.()); }
      close() { this.readyState = 3; }
      async send(photo) {
        const bitmap = await createImageBitmap(photo);
        const { width, height } = bitmap;
        bitmap.close();
        window.sentFrame = { width, height };
        this.onmessage?.({ data: JSON.stringify(result(width, height)) });
      }
    };
    const fetchReal = window.fetch;
    window.fetch = async (url, options) => {
      if (url.pathname === "/api/health") return Response.json({ model_loaded: true });
      if (url.pathname === "/api/classes") return Response.json({
        classes: [{ label: "can", ...metal }], manual: [plastic], unsupported: [],
      });
      if (url.pathname === "/api/detect") {
        const bitmap = await createImageBitmap(options.body);
        const { width, height } = bitmap;
        bitmap.close();
        return Response.json(result(width, height));
      }
      return fetchReal(url, options);
    };
  }).toString() + ")()" });

  await viewport(320, 568);
  await open("", "scan");
  if (!verifyRecognition) assert.equal(await evaluate(() => window.scanCount), 2, "The simulated detector was not installed");
  assert(!(await exists('#about-dialog, [data-action="about"]')));
  assert.deepEqual(await evaluate(() => Array.from(document.querySelectorAll(".nav-link"), link => link.textContent.trim())), ["Scan", "Guide"]);
  await waitFor(() => exists('#recognition-tab-camera[aria-selected="true"]'), "Camera is not the default scanner");
  const assertPrimaryButtonPosition = async () => {
    assert(await evaluate(() => {
      const view = document.querySelector(".recognition-viewport").getBoundingClientRect();
      const button = document.querySelector(".recognition-actions .primary").getBoundingClientRect();
      return button.top >= view.bottom && Math.abs((button.left + button.right) / 2 - (view.left + view.right) / 2) < 1;
    }), "The primary button should be centered below the preview");
  };
  await assertPrimaryButtonPosition();
  await button("Start camera");
  await waitFor(() => exists(".recognition-media video"), "The live camera preview did not open");
  await assertPrimaryButtonPosition();
  assert(await evaluate(() => document.querySelector(".recognition-viewport").getBoundingClientRect().width >= innerWidth * 0.89),
    "The camera viewport should use nearly the full width of a small phone");
  await assertFitsViewport("Camera preview fits a small phone");
  if (!verifyRecognition) {
    await waitFor(async () => {
      const error = await content(".upload-error");
      assert(!error, error);
      return (await content(".recognition-controls [role=status]"))?.includes("More than one item");
    }, "Camera did not report multiple detections");
    assert(await exists(".recognition-controls .primary:disabled"));
    assert(!(await exists(".recognition-results")));
    assert(!(await exists(".recognition-box")));
    assert(await evaluate(() => {
      const video = document.querySelector("video");
      const { width, height } = window.sentFrame;
      const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
      return width === Math.round(video.videoWidth * scale) && height === Math.round(video.videoHeight * scale);
    }), "Submitted image must cover the live preview");
    await evaluate(() => { window.overlapBoxes = true; });
    const checkBox = async (expectedLeft, confidence) => {
      await waitFor(async () => (await content(".recognition-box-label"))?.includes(confidence), "Live confidence did not update");
      assert.equal(await evaluate(() => document.querySelectorAll(".recognition-media .recognition-box").length), 1);
      assert(await evaluate(expectedLeft => {
        const preview = document.querySelector(".recognition-media video").getBoundingClientRect();
        const box = document.querySelector(".recognition-box").getBoundingClientRect();
        return Math.abs(box.left - preview.left - expectedLeft * preview.width) < 1 &&
          Math.abs(box.top - preview.top - 0.1 * preview.height) < 1 &&
          Math.abs(box.width - 0.35 * preview.width) < 1 &&
          Math.abs(box.height - 0.7 * preview.height) < 1;
      }, expectedLeft), "Detection box must align with the item's latest location");
    };
    await checkBox(0.1, "90%");
    await evaluate(() => { window.boxOffset = 0.18; window.scanConfidence = 0.81; });
    await checkBox(0.28, "81%");
    await evaluate(() => { window.scanCount = 0; });
    await waitFor(async () => !(await exists(".recognition-box-label")), "Box remained after the item left the camera view");
    await evaluate(() => { window.scanCount = 1; });
  }
  if (!verifyRecognition || cameraFixture) {
    await waitFor(async () => {
      const error = await content(".upload-error");
      assert(!error, error);
      return (await exists(".recognition-box-label")) && (await exists(".recognition-controls .primary:enabled"));
    }, "A single material did not stabilize", 15000).catch(error => {
      if (cameraReply) console.error("Last camera reply", cameraReply.width, cameraReply.height,
        cameraReply.detections?.map(({ label, confidence, box }) => ({ label, confidence, box })) ?? cameraReply.error);
      throw error;
    });
    await evaluate(() => { window.testTrack = document.querySelector("video").srcObject.getVideoTracks()[0]; });
    assert.match(await content(".recognition-box-label"), /Aluminum can\??\s*\d+%/);
    await screenshot("scan-camera");
    await button("View result");
    assert.equal(await evaluate(() => window.testTrack.readyState), "ended");
    assert(!(await exists(".recognition-box, .recognition-box-label")));
    const guide = ".recognition-guide";
    await waitFor(() => exists(guide), "Viewing the camera result did not display the guide directly");
    assert.equal(await content(".recognition-review > h2"), "Scan result");
    assert.equal(await content(".recognition-result > h3"), "Aluminum can");
    const resultText = await content(".recognition-result");
    assert.match(resultText, verifyRecognition ? /Model confidence \d+%/ : /Model confidence 81%/);
    if (resultText.includes("Tentative match")) {
      assert.match(await content(guide), /Where it goes.*Keep it separate.*How to recycle/s);
    } else {
      assert.match(await content(guide), /Where it goes.*junk shop.*How to recycle.*rinse, and dry/s);
    }
    assert(!(await exists("dialog[open]")));
    assert.doesNotMatch(resultText, /Confirm Aluminum can/);
    await assertFitsViewport("Disposal guide fits a small phone");
    await screenshot("scan-result");
    await click(".recognition-pane-switch");
    await button("Scan another item");
    await waitFor(() => exists(".recognition-media video"), "Could not start a new scan");
  } else {
    await waitFor(() => Array.isArray(cameraReply?.detections), "Camera received no detection response", 35000);
  }
  await evaluate(() => { window.testTrack = document.querySelector("video").srcObject.getVideoTracks()[0]; });
  await click('.nav-link[href="waste-guide.php"]');
  await currentRoute("guide");
  assert.equal(await evaluate(() => window.testTrack.readyState), "ended");
  await setField("#guide-search", "bottles", "input");
  await click(".guide-card.material-glass");
  assert.equal(await content("#guide-dialog-title"), "Glass");
  assert.match(await content("#guide-dialog"), /Where it goes.*glass collection point/s);
  assert.match(await content("#guide-dialog"), /How to recycle.*Empty intact bottles/s);
  await click('#guide-dialog [data-action="close-dialog"]');

  await viewport(1440);
  await open("waste-guide.php?material=paper", "guide");
  assert.equal(await content("#guide-dialog-title"), "Paper");
  await click('#guide-dialog [data-action="close-dialog"]');
  await click('.nav-link[href="scan.php"]');
  await currentRoute("scan");
  await waitFor(() => exists("#recognition-tab-upload"), "Scanner did not load");
  await click("#recognition-tab-upload");
  await uploadFixture("metal");
  await viewport(320, 568);
  await assertPrimaryButtonPosition();
  await assertFitsViewport("Photo controls fit a small phone");
  await viewport(1440);
  await assertPrimaryButtonPosition();
  if (!verifyRecognition) {
    await evaluate(() => { window.overlapBoxes = false; window.scanCount = 2; window.boxOffset = 0; });
    await button("Analyze photo");
    await waitFor(() => exists(".recognition-result + .recognition-result"), "The upload did not show both items");
    const first = ".recognition-result:first-of-type";
    const second = ".recognition-result:nth-of-type(2)";
    assert.equal(await content(".recognition-review > h2"), "Scan results (2 items)");
    assert.match(await content(first), /Aluminum can.*Model confidence 90%.*junk shop.*How to recycle/s);
    assert.match(await content(second), /Bottle.*Model confidence 72%.*accepts its material.*How to recycle/s);
    await click(first + " .recognition-choice");
    await click('.recognition-choice-dialog[open] [data-value="plastic_manual"]');
    assert.equal(await content(first + " > h3"), "Rigid plastic");
    assert.equal(await content(second + " > h3"), "Bottle");
    await evaluate(() => { window.scanCount = 1; });
  }
  await button(verifyRecognition ? "Analyze photo" : "Rescan photo");
  await waitFor(async () => (await content(".recognition-review > h2")) === "Scan result", "Single-item upload did not show a result", 35000);
  assert(!(await exists(".recognition-box, .recognition-box-label")));
  assert.equal(await content(".recognition-result > h3"), "Aluminum can");
  assert.match(await content(".recognition-result"), verifyRecognition ? /Model confidence \d+%/ : /Model confidence 90%/);
  assert.match(await content(".recognition-guide"), /Where it goes.*junk shop.*How to recycle/s);
  assert(!(await exists("dialog[open]")));
  await assertFitsViewport("Photo results fit the desktop");
  if (!verifyRecognition) {
    await button("Change item or material");
    await click('.recognition-choice-list [data-value="plastic_manual"]');
    assert.equal(await content(".recognition-result > h3"), "Rigid plastic");
    assert.match(await content(".recognition-guide"), /Take accepted plastic/);
    assert.doesNotMatch(await content(".recognition-result"), /Model confidence/);
    await evaluate(() => { window.scanUncertain = true; window.scanConfidence = 0.384; });
    await button("Rescan photo");
    await waitFor(async () => (await content(".recognition-result"))?.includes("Tentative match"), "A tentative scan was not labeled");
    assert.equal(await content(".recognition-result > h3"), "Aluminum can");
    assert.match(await content(".recognition-result"), /Model confidence 38%/);
    assert.match(await content(".recognition-guide"), /Keep it separate/);
    assert.doesNotMatch(await content(".recognition-guide"), /junk shop/);
    await evaluate(() => { window.scanCount = 0; });
    await button("Rescan photo");
    await waitFor(async () => (await content(".recognition-result > h3")) === "No item detected", "An empty scan displayed a guessed item");
    assert(!(await exists(".recognition-guide")));
    assert.doesNotMatch(await content(".recognition-result"), /Model confidence/);
  } else {
    await uploadFixture("plastic");
    await waitFor(async () => (await content(".recognition-controls .file-info")) === "plastic.jpg", "Bottle photo did not replace the can photo");
    await button("Analyze photo");
    await waitFor(async () => (await content(".recognition-result > h3")) === "Bottle", "Bottle scan returned no result", 35000);
    assert.match(await content(".recognition-result"), /Model confidence \d+%/);
    assert.match(await content(".recognition-guide"), /accepted plastic bottles.*accepted glass bottles/s);
    await evaluate(async (metal, plastic) => {
      const [can, bottle] = await Promise.all([metal, plastic].map(base64 => createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), byte => byte.charCodeAt(0))], { type: "image/jpeg" }),
      )));
      const canvas = document.createElement("canvas");
      canvas.width = 660;
      canvas.height = 400;
      const context = canvas.getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, 660, 400);
      context.drawImage(can, 90, 50, 300, 300, 20, 20, 300, 300);
      context.drawImage(bottle, 100, 95, 300, 280, 340, 55, 300, 280);
      const photo = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.95));
      const input = document.querySelector('.recognition-viewport input[type="file"]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([photo], "two-items.jpg", { type: "image/jpeg" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, readFileSync(join(fixtures, "metal.jpg")).toString("base64"), readFileSync(join(fixtures, "plastic.jpg")).toString("base64"));
    await waitFor(async () => (await content(".recognition-controls .file-info")) === "two-items.jpg", "Two-item photo did not load");
    await button("Analyze photo");
    await waitFor(() => exists(".recognition-result + .recognition-result"), "The detector did not return both objects in the photo", 35000);
    assert(await evaluate(() => {
      const cards = Array.from(document.querySelectorAll(".recognition-result"));
      const names = cards.map(card => card.querySelector("h3").textContent);
      return names.includes("Aluminum can") && names.includes("Bottle") &&
        cards.every(card => card.querySelector(".recognition-guide") && /Model confidence \d+%/.test(card.textContent));
    }), "The can and bottle should each have a confidence and guide");
    await screenshot("scan-multiple-items");
  }
  console.log("PASS Scan and Guide navigation, camera box and release, and single- and multi-item results");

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
