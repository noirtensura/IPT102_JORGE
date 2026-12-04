"use strict";

const routes = {
  landing: { file: "landingpage.php", title: "Welcome" },
  scan: { file: "scan.php", title: "Scan Waste" },
  recognition: { file: "recognition.php", title: "AI Waste Scanner" },
  result: { file: "scan-result.php", title: "Scan Result" },
  overview: { file: "overview.php", title: "Overview" },
  history: { file: "history.php", title: "History" },
  guide: { file: "waste-guide.php", title: "Waste Guide" },
};
const pages = { landing: landingPage, scan: scanPage, recognition: recognitionPage, result: resultPage, overview: overviewPage, history: historyPage, guide: guidePage };
const state = {
  records: [], result: null, saving: false, clearing: false,
  mode: "upload", candidate: null, camera: "off", processing: false, reading: false, scanError: "",
  historySearch: "", historyFilter: "all", historyPage: 0, guideSearch: "", guideFilter: "all",
};
const main = document.querySelector("#main");
const bottomNav = document.querySelector("#bottom-nav");
const imageUrls = new Map();
let toastTimer;
let route;
let unmountRecognition;
let historyRowsPerPage = 1;
const historyResizeObserver = new ResizeObserver(() => {
  const list = main.querySelector("#history-list");
  if (list && historyPageSize(list) !== historyRowsPerPage) updateHistory();
});

function routeURL(page, material) {
  const query = page === "guide" && Object.hasOwn(materials, material) ? `?material=${material}` : "";
  return routes[page].file + query;
}

function routeFromPath(path) {
  const file = path.split("/").pop();
  return Object.keys(routes).find(page => routes[page].file === file);
}

function normalizeLegacyRoute() {
  const [legacy, material] = location.hash.slice(1).split("/");
  const page = legacy === "home" ? "overview" : legacy === "analytics" ? "history" : legacy;
  if (!Object.hasOwn(routes, page)) return false;
  history.replaceState(null, "", routeURL(page, material));
  return true;
}

function openRoute() {
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  const material = new URLSearchParams(location.search).get("material");
  const guideLink = routeFromPath(location.pathname) === "guide" && Object.hasOwn(materials, material);
  if (guideLink) state.guideSearch = "";
  render(true);
  if (guideLink) showGuide(material);
}

function navigate(page, material) {
  const url = new URL(routeURL(page, material), location.href);
  if (url.href !== location.href) history.pushState(null, "", url);
  openRoute();
}

function render(focus = false) {
  const nextRoute = routeFromPath(location.pathname) ?? "landing";
  if (route === "scan" && nextRoute !== "scan") stopScanner();
  if (route === "landing") stopWalkthrough();
  unmountRecognition?.();
  unmountRecognition = undefined;
  historyResizeObserver.disconnect();
  route = nextRoute;
  if (route === "guide") {
    const material = new URLSearchParams(location.search).get("material");
    state.guideFilter = Object.hasOwn(materials, material) ? material : "all";
  }

  const { title } = routes[route];
  document.title = `${title} · EcoSort`;
  document.body.dataset.route = route;
  bottomNav.hidden = route === "landing";
  document.querySelector("#page-label").textContent = title;
  const activeFile = routes[route === "result" || route === "recognition" ? "scan" : route].file;
  bottomNav.querySelectorAll(".nav-link").forEach(link => {
    if (link.getAttribute("href") === activeFile) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  main.innerHTML = pages[route]();
  if (route === "scan") attachCameraPreview();
  if (route === "recognition") {
    const container = main.querySelector("#recognition-root");
    const moduleUrl = new URL("assets/recognition/scanner.js", document.baseURI);
    import(moduleUrl.href).then(({ mountScanner }) => {
      if (container.isConnected) unmountRecognition = mountScanner(container);
    }).catch(() => {
      if (container.isConnected) container.innerHTML = '<p class="panel" role="alert">The AI scanner assets could not load. Build the frontend and reload, or return to the <a class="text-link" href="scan.php">single-item scan</a>.</p>';
    });
  }
  if (route === "landing") setupWalkthrough();
  if (route === "history") {
    updateHistory();
    historyResizeObserver.observe(main.querySelector("#history-list"));
  }
  if (focus) {
    main.querySelector("h1")?.focus({ preventScroll: true });
    main.scrollTop = 0;
  }
}

function showToast(message) {
  clearTimeout(toastTimer);
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function imageURL(photo) {
  if (!imageUrls.has(photo)) imageUrls.set(photo, URL.createObjectURL(photo));
  return imageUrls.get(photo);
}

function releaseUnusedImages() {
  const retained = new Set([state.candidate?.photo, state.result?.photo, ...state.records.map(record => record.photo)]);
  for (const [photo, url] of imageUrls) {
    if (retained.has(photo)) continue;
    URL.revokeObjectURL(url);
    imageUrls.delete(photo);
  }
}

function isSaved(result) {
  return state.records.some(record => record.id === result?.id);
}

function completeScan(prediction) {
  if (!state.candidate) return;
  const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
  const result = { ...state.candidate, ...prediction, id, createdAt: Date.now() };
  state.result = result;
  storeLatestScan(result).catch(() => {
    if (state.result?.id === id && !isSaved(result)) showToast("Your latest result couldn’t be stored in this browser.");
  });
  resetScan();
  navigate("result");
}

function selectResultMaterial(category) {
  if (!state.result || isSaved(state.result) || state.saving || !Object.hasOwn(materials, category)) return;
  const result = { ...state.result, category, score: null, method: "manual" };
  state.result = result;
  storeLatestScan(result, true).catch(() => showToast("The material change couldn’t be stored."));
  render();
  document.querySelector("#result-material")?.focus();
}

function refreshScanViews() {
  if (["result", "history", "overview"].includes(route)) render();
}

async function saveResult() {
  const result = state.result;
  if (!result || isSaved(result) || state.saving || state.clearing) return;
  state.saving = true;
  render();
  try {
    state.records = await storeSavedScan(result);
    document.querySelector("#record-dialog:not([open])")?.replaceChildren();
    releaseUnusedImages();
    showToast("Saved to history.");
  } catch {
    showToast("Couldn’t save this scan. Check your browser storage and try again.");
  } finally {
    state.saving = false;
    refreshScanViews();
    if (route === "result" && state.result?.id === result.id) {
      main.querySelector(isSaved(result) ? 'a[href="overview.php"]' : '[data-action="save-result"]')?.focus();
    }
  }
}

async function clearHistory() {
  if (!state.records.length || state.clearing || state.saving) return;
  document.querySelector("#clear-dialog").close();
  state.clearing = true;
  render();
  try {
    await clearSavedScans();
    if (isSaved(state.result)) state.result = null;
    state.records = [];
    state.historySearch = "";
    state.historyFilter = "all";
    state.historyPage = 0;
    document.querySelector("#record-dialog").replaceChildren();
    releaseUnusedImages();
    showToast("History cleared.");
  } catch {
    showToast("Couldn’t clear history. Try again.");
  } finally {
    state.clearing = false;
    refreshScanViews();
    if (route === "history") main.querySelector("h1")?.focus();
  }
}

function showRecord(id) {
  const record = state.records.find(item => item.id === id);
  if (!record) return;
  const material = materials[record.category];
  const dialog = document.querySelector("#record-dialog");
  dialog.innerHTML = `
    <div class="dialog-heading">
      <h2 id="record-title">${escapeHTML(record.name)}</h2>
      <button class="icon-button" data-action="close-dialog" aria-label="Close record details">${icon("close")}</button>
    </div>
    <div class="record-detail-image material-${record.category}">${media(record, "Scanned waste item")}</div>
    ${tag(record.category)}
    <div class="record-metadata">
      <span>${scanDate.format(record.createdAt)} · ${scanTime.format(record.createdAt)} PHT</span>
      ${record.score !== null ? `<span><strong>${record.score}%</strong> model confidence</span>` : ""}
      ${record.method === "manual" && record.category !== "uncertain" ? "<span>Material selected manually</span>" : ""}
    </div>
    <p>${material.advice}</p>
    <a class="button secondary full-width" href="waste-guide.php?material=${record.category}">Open material guide${icon("arrow")}</a>`;
  dialog.showModal();
}

function showGuide(key) {
  if (key !== "special" && !Object.hasOwn(materials, key)) return;
  const title = key === "special" ? "Special handling" : materials[key].name;
  const dialog = document.querySelector("#guide-dialog");
  dialog.innerHTML = `<div class="dialog-heading">
    <h2 id="guide-dialog-title">${title}</h2>
    <button class="icon-button" data-action="close-dialog" aria-label="Close guide">${icon("close")}</button>
  </div>${guideDetails(key)}`;
  dialog.showModal();
}

function historyPageSize(list) {
  const row = list.querySelector("tbody tr");
  const heading = list.querySelector("thead");
  if (!row || !heading) return 1;
  const available = list.clientHeight - heading.getBoundingClientRect().height;
  return Math.max(1, Math.floor(available / row.getBoundingClientRect().height));
}

function updateHistory() {
  const records = filteredRecords();
  const list = main.querySelector("#history-list");
  const pages = main.querySelector("#history-pages");
  main.querySelector("#history-count").textContent = `(${records.length})`;
  pages.hidden = !records.length;
  if (!records.length) {
    historyRowsPerPage = 1;
    list.innerHTML = historyRows(records);
    return;
  }

  if (!list.querySelector("tbody tr")) list.innerHTML = historyRows(records.slice(0, 1));
  historyRowsPerPage = historyPageSize(list);
  const pageCount = Math.ceil(records.length / historyRowsPerPage);
  state.historyPage = Math.min(Math.max(0, state.historyPage), pageCount - 1);
  const start = state.historyPage * historyRowsPerPage;
  list.innerHTML = historyRows(records.slice(start, start + historyRowsPerPage));
  pages.classList.toggle("single-page", pageCount === 1);
  pages.querySelector("#history-page-label").textContent = `Page ${state.historyPage + 1} of ${pageCount}`;
  pages.querySelector('[data-action="history-prev"]').disabled = state.historyPage === 0;
  pages.querySelector('[data-action="history-next"]').disabled = state.historyPage === pageCount - 1;
}

document.addEventListener("click", event => {
  const skipLink = event.target.closest(".skip-link");
  if (skipLink) {
    event.preventDefault();
    main.focus();
    return;
  }

  const mode = event.target.closest("[data-mode]");
  if (mode) {
    if (state.mode !== mode.dataset.mode) {
      resetScan();
      state.mode = mode.dataset.mode;
      renderScan(`#${state.mode}-tab`);
    }
    return;
  }

  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  switch (button.dataset.action) {
    case "about":
      document.querySelector("#about-dialog").showModal();
      break;
    case "close-dialog":
      button.closest("dialog").close();
      break;
    case "choose-file":
      document.querySelector("#image-file").click();
      break;
    case "start-camera":
      startCamera();
      break;
    case "capture":
      capturePhoto();
      break;
    case "reset":
      resetScan();
      renderScan(state.mode === "upload" ? '[data-action="choose-file"]' : '[data-action="start-camera"]');
      break;
    case "classify":
      classify();
      break;
    case "manual-result":
      completeScan({ category: "uncertain", score: null, method: "manual" });
      break;
    case "save-result":
      saveResult();
      break;
    case "record":
      showRecord(button.dataset.id);
      break;
    case "history-prev":
    case "history-next":
      state.historyPage += button.dataset.action === "history-next" ? 1 : -1;
      updateHistory();
      if (button.disabled) button.parentElement.querySelector("button:enabled")?.focus();
      break;
    case "guide-details":
      showGuide(button.dataset.material);
      break;
    case "clear-history":
      document.querySelector("#clear-dialog").showModal();
      break;
    case "confirm-clear":
      clearHistory();
      break;
    case "reset-history-filters":
      state.historyFilter = "all";
      state.historySearch = "";
      state.historyPage = 0;
      render();
      document.querySelector("#history-search").focus();
      break;
    case "reset-guide-filters":
      state.guideSearch = "";
      navigate("guide");
      document.querySelector("#guide-search").focus();
      break;
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "history-search") {
    state.historySearch = event.target.value;
    state.historyPage = 0;
    updateHistory();
  }
  if (event.target.id === "guide-search") {
    state.guideSearch = event.target.value;
    document.querySelector("#guide-results").innerHTML = guideCards();
  }
});

document.addEventListener("change", event => {
  const { id, value } = event.target;
  switch (id) {
    case "image-file":
      selectFile(event.target.files[0]);
      break;
    case "result-material":
      selectResultMaterial(value);
      break;
    case "history-filter":
      state.historyFilter = value;
      state.historyPage = 0;
      updateHistory();
      break;
    case "guide-filter":
      state.guideFilter = value;
      history.replaceState(null, "", routeURL("guide", value));
      document.querySelector("#guide-results").innerHTML = guideCards();
      break;
  }
});

document.addEventListener("keydown", event => {
  if (!event.target.matches(".mode-tab") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === "Home" ? "upload" : event.key === "End" ? "camera" : state.mode === "upload" ? "camera" : "upload";
  document.querySelector(`[data-mode="${next}"]`).click();
});

document.addEventListener("dragover", event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  const zone = event.target.closest("#dropzone");
  if (zone && state.mode === "upload" && !state.processing) zone.classList.add("dragover");
});
document.addEventListener("dragleave", event => {
  const zone = event.target.closest("#dropzone");
  if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("dragover");
});
document.addEventListener("drop", event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  const zone = event.target.closest("#dropzone");
  if (!zone || state.mode !== "upload" || state.processing) return;
  zone.classList.remove("dragover");
  const { files } = event.dataTransfer;
  if (files.length === 1) {
    selectFile(files[0]);
  } else {
    resetScan();
    state.scanError = "Choose one photo at a time.";
    renderScan('[data-action="choose-file"]');
  }
});

document.querySelectorAll("dialog").forEach(dialog => dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
}));

document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href]");
  if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.hash || new URL("./", url).pathname !== new URL("./", location.href).pathname) return;
  const page = routeFromPath(url.pathname);
  if (!page) return;

  event.preventDefault();
  if (link.dataset.action === "scan-another") resetScan();
  navigate(page, url.searchParams.get("material"));
});

window.addEventListener("popstate", openRoute);
window.addEventListener("hashchange", () => { if (normalizeLegacyRoute()) openRoute(); });
window.addEventListener("pagehide", () => {
  stopScanner();
  stopWalkthrough();
});
window.addEventListener("pageshow", event => { if (event.persisted) openRoute(); });

async function start() {
  normalizeLegacyRoute();
  try {
    const saved = await loadScans();
    state.records = saved.records;
    state.result = saved.result;
  } catch {
    if (["history", "overview", "result"].includes(routeFromPath(location.pathname))) {
      showToast("Couldn’t open saved scans in this browser.");
    }
  }
  openRoute();
}

start();
