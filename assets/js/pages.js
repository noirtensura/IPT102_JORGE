"use strict";

const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const art = category => `<svg class="material-art" aria-hidden="true"><use href="#art-${category}"/></svg>`;
const tag = category => `<span class="material-tag material-${category}">${materials[category].name}</span>`;
const media = (record, alt = "") => `<img src="${imageURL(record.photo)}" alt="${alt}">`;
const thumbnail = record => `<span class="thumb material-${record.category}">${media(record)}</span>`;
const pageHeading = (title, description = "", action = "") => `<div class="page-heading"><div><h1 tabindex="-1">${title}</h1>${description ? `<p>${description}</p>` : ""}</div>${action}</div>`;
const categoryOptions = (selected, includeAll = false) => `${includeAll ? `<option value="all"${selected === "all" ? " selected" : ""}>All materials</option>` : ""}${Object.entries(materials).map(([key, material]) => `<option value="${key}"${selected === key ? " selected" : ""}>${material.name}</option>`).join("")}`;
const scanDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
const scanTime = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

const walkthroughSteps = [
  { title: "Identify waste from a photo", description: "Scan an item to check its material and find preparation tips." },
  { title: "Take a clear photo", description: "Use good light and keep one item in the frame. You can use your camera or upload a photo.", symbol: "camera" },
  { title: "Check the material", description: "Compare the result with the item’s label. If they differ, you can update the material before saving.", label: "Browse the waste guide", page: "waste-guide.php", symbol: "book" },
  { title: "Save a scan", description: "Save the result to review it later. History also shows which materials you scan most often.", label: "Open history", page: "history.php", symbol: "history" },
];

function landingPage() {
  return `<section id="landing-screen" class="landing-page" aria-labelledby="landing-title">
    <header class="walkthrough-header">
      <h1 id="landing-title" tabindex="-1">How to use EcoSort</h1>
      <a class="button primary" id="proceed" href="scan.php">Start scanning${icon("arrow")}</a>
    </header>
    <div id="walkthrough" role="region" aria-roledescription="carousel" aria-label="Getting started with EcoSort">
      <div class="walkthrough-track" aria-live="off">
        ${walkthroughSteps.map(({ title, description, label, page, symbol }, index) => `<section class="walkthrough-step" role="group" data-tour-step="${index}" data-tour-title="${title}"${index ? " hidden" : ""}>
          <div class="tour-copy">
            <h2 tabindex="-1">${title}</h2>
            <p>${description}</p>
            ${page ? `<a class="button secondary" href="${page}">${label}${icon("arrow")}</a>` : ""}
          </div>
          ${symbol ? `<div class="walkthrough-visual" aria-hidden="true">${icon(symbol)}</div>` : `<div class="walkthrough-illustration" aria-hidden="true"><img src="assets/mascots/sheet-4.png" alt="" width="1536" height="1024"></div>`}
        </section>`).join("")}
      </div>
      <div class="tour-controls">
        <button type="button" class="button secondary tour-arrow tour-arrow-prev" data-tour-prev aria-label="Previous card">${icon("arrow")}</button>
        <button type="button" class="text-button" data-tour-toggle aria-label="Pause slideshow">Pause</button>
        <button type="button" class="button secondary tour-arrow tour-arrow-next" data-tour-next aria-label="Next card">${icon("arrow")}</button>
      </div>
    </div>
  </section>`;
}

function overviewPage() {
  const result = state.result;
  const total = state.records.length;
  return `<section id="overview-screen" class="overview-page">${pageHeading("Overview")}
    <section class="panel overview-summary" aria-label="Latest scan">
      ${result ? `${thumbnail(result)}
        <div><h2>Latest result · ${materials[result.category].name}</h2><p>${escapeHTML(result.name)}</p></div>
        <a class="text-link" href="scan-result.php">View result${icon("arrow")}</a>`
        : `${icon("leaf")}<div><h2>No recent result</h2><p>Take or upload a photo to get started.</p></div>`}
      <a class="button primary full-width" href="scan.php" data-action="scan-another">${icon("scan")}${result ? "Scan another item" : "Scan an item"}</a>
    </section>
    <div class="overview-links">
      <a class="panel overview-shortcut" href="history.php">${icon("history")}<div><h2>History</h2><p><span data-stat="total">${total}</span> saved scan${total === 1 ? "" : "s"}</p></div>${icon("arrow")}</a>
      <a class="panel overview-shortcut" href="waste-guide.php">${icon("book")}<div><h2>Waste guide</h2><p>Preparation tips by material</p></div>${icon("arrow")}</a>
    </div>
  </section>`;
}

function scanPreview() {
  if (state.candidate) {
    return `<img class="preview-image" src="${imageURL(state.candidate.photo)}" alt="Selected waste item">
      <button class="icon-button preview-remove" data-action="reset" aria-label="Remove photo"${state.processing ? " disabled" : ""}>${icon("close")}</button>`;
  }
  if (state.reading) return `<span class="spinner" aria-hidden="true"></span><p role="status">Opening photo…</p>`;
  if (state.camera === "opening") return `<span class="spinner" aria-hidden="true"></span><p role="status">Waiting for camera access…</p>`;
  if (state.camera === "live") return `<video id="camera-preview" autoplay muted playsinline aria-label="Live camera preview"></video>`;
  if (state.mode === "camera") return `<span class="upload-emblem">${icon("camera")}</span><h2>Take a photo</h2>
    <button class="button primary" data-action="start-camera">${icon("camera")}Start camera</button>`;
  return `<span class="upload-emblem">${icon("upload")}</span><h2>Drop a photo here</h2><p>JPEG, PNG, or WebP up to 10 MB</p>
    <button class="button primary" data-action="choose-file">${icon("upload")}Choose a photo</button>`;
}

function scanPage() {
  const busy = state.reading || state.processing || state.camera === "opening";
  return `<section id="scan-screen" class="scan-page">${pageHeading("Scan an item", '<a class="scan-alternate" href="recognition.php">Open multi-object scanner</a>')}
    <section class="panel scan-panel" aria-label="Waste scanner">
      <div class="mode-tabs" role="tablist" aria-label="Image source">
        <button class="mode-tab" id="upload-tab" role="tab" aria-selected="${state.mode === "upload"}" aria-controls="scan-preview-panel" tabindex="${state.mode === "upload" ? "0" : "-1"}" data-mode="upload">${icon("upload")}Upload photo</button>
        <button class="mode-tab" id="camera-tab" role="tab" aria-selected="${state.mode === "camera"}" aria-controls="scan-preview-panel" tabindex="${state.mode === "camera" ? "0" : "-1"}" data-mode="camera">${icon("camera")}Use camera</button>
      </div>
      <div id="scan-preview-panel" role="tabpanel" aria-labelledby="${state.mode}-tab">
        <input id="image-file" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-label="Choose a photo" tabindex="-1">
        <div id="dropzone" class="preview${state.candidate ? " has-image" : ""}${state.camera === "live" ? " camera-frame" : ""}" aria-busy="${busy}">
          ${scanPreview()}
          ${state.processing ? `<div class="processing-overlay" role="status"><span class="spinner" aria-hidden="true"></span><strong>Analyzing photo…</strong></div>` : ""}
        </div>
        ${state.candidate ? `<p class="file-info">${icon("check")}<span title="${escapeHTML(state.candidate.name)}">${escapeHTML(state.candidate.name)}</span></p>` : ""}
        <p class="upload-error" id="upload-error" role="alert"${state.scanError ? "" : " hidden"}>${escapeHTML(state.scanError)}</p>
        ${state.camera === "live" || busy || state.candidate ? `<div class="scan-actions">
          ${state.camera === "live" ? `<button class="button primary" data-action="capture" disabled>${icon("camera")}Capture photo</button>` : ""}
          ${state.candidate ? `<button class="button primary" data-action="classify"${busy ? " disabled" : ""}>${icon("scan")}${state.processing ? "Analyzing…" : "Analyze photo"}</button>` : ""}
          ${busy || state.camera === "live" ? `<button class="button secondary" data-action="reset">${state.camera === "live" ? "Stop camera" : "Cancel"}</button>` : ""}
          ${state.mode === "camera" && state.candidate && !busy ? `<button class="button secondary" data-action="start-camera">Retake photo</button>` : ""}
          ${state.candidate && !busy ? `<button class="text-button" data-action="manual-result">Choose material</button>` : ""}
        </div>` : ""}
      </div>
    </section>
  </section>`;
}

function recognitionPage() {
  return `<section class="recognition-page">${pageHeading("AI waste scanner", "Detect several items in a photo or with your camera.", '<a class="text-link" href="scan.php">Single-item scan</a>')}
    <div id="recognition-root"><p class="panel" role="status">Loading scanner…</p></div>
  </section>`;
}

function resultPage() {
  const result = state.result;
  const scanAgain = result ? `<a class="text-link" href="scan.php" data-action="scan-another">${icon("scan")}Scan again</a>` : "";
  const heading = pageHeading("Scan result", "", scanAgain);
  if (!result) return `${heading}${emptyState("scan", "No result yet", "Take or upload a photo to identify its material.", '<a class="button primary" href="scan.php">Start scanning</a>')}`;

  const material = materials[result.category];
  const uncertain = result.category === "uncertain";
  const saved = isSaved(result);
  return `${heading}<section class="panel latest-result" aria-labelledby="result-title">
    <div class="result-layout">
      <div class="result-photo">
        <div class="result-image material-${result.category}">${media(result, "Scanned waste item")}</div>
        <p class="result-file" title="${escapeHTML(result.name)}">${escapeHTML(result.name)}</p>
      </div>
      <div class="result-summary">
        <h2 id="result-title" class="result-category">${material.name}</h2>
        ${result.score !== null ? `<div class="confidence-label"><span>Model confidence</span><strong>${result.score}%</strong></div>
          <div class="confidence-track" role="meter" aria-label="Model confidence" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${result.score}"><div class="confidence-fill" style="width:${result.score}%"></div></div>` : ""}
        ${result.method === "model" && uncertain ? '<p class="fine-print">The photo didn’t show a clear match for a supported material.</p>' : ""}
        ${result.method === "manual" && !uncertain ? '<p class="fine-print">Material selected manually</p>' : ""}
      </div>
      <div class="result-content">
        ${saved ? "" : `<div class="field result-material">
          <label for="result-material">${result.method === "model" && !uncertain ? "Confirm material" : "Material"}</label>
          <select id="result-material"${state.saving ? " disabled" : ""}>${categoryOptions(result.category)}</select>
        </div>`}
        <div class="result-advice">
          <h3>${icon(uncertain ? "warning" : "leaf")}${uncertain ? "Check before sorting" : "How to prepare it"}</h3>
          <p>${material.advice}</p>
          <a class="text-link" href="waste-guide.php?material=${result.category}">Open material guide${icon("arrow")}</a>
        </div>
        ${saved ? `<p class="result-saved">${icon("check")}Saved to history</p>` : ""}
        <div class="button-row">
          ${saved ? "" : `<button class="button primary" data-action="save-result"${state.saving || state.clearing ? " disabled" : ""}>${icon("save")}${state.saving ? "Saving…" : "Save to history"}</button>`}
          <a class="button ${saved ? "primary" : "secondary"}" href="overview.php">Overview${icon("arrow")}</a>
        </div>
      </div>
    </div>
  </section>`;
}

function emptyState(symbol, title, description, actions = "") {
  return `<div class="empty-state">${icon(symbol)}<h2>${title}</h2><p>${description}</p>${actions}</div>`;
}

function filteredRecords() {
  const query = state.historySearch.trim().toLowerCase();
  return state.records.filter(record => {
    const match = state.historyFilter === "all" || record.category === state.historyFilter;
    return match && (!query || `${record.name} ${materials[record.category].name} ${scanDate.format(record.createdAt)}`.toLowerCase().includes(query));
  });
}

function historyRows(records) {
  if (!records.length) {
    return state.records.length
      ? emptyState("search", "No matching scans", "Try another material or search term.", '<button class="button secondary" data-action="reset-history-filters">Reset filters</button>')
      : emptyState("history", "No saved scans", "Save a result to build your history.", '<a class="button primary" href="scan.php">Start scanning</a>');
  }
  return `<div class="table-wrap">
    <table class="history-table">
      <caption class="sr-only">Saved scans, newest first</caption>
      <thead><tr><th scope="col">Item</th><th scope="col">Material</th><th scope="col" class="date-cell">Date</th><th scope="col"><span class="sr-only">Details</span></th></tr></thead>
      <tbody>${records.map(record => `<tr>
        <td><div class="item-cell">${thumbnail(record)}<strong title="${escapeHTML(record.name)}">${escapeHTML(record.name)}</strong></div></td>
        <td>${tag(record.category)}</td>
        <td class="date-cell">${scanDate.format(record.createdAt)}<small>${scanTime.format(record.createdAt)} PHT</small></td>
        <td><button class="icon-button" data-action="record" data-id="${record.id}" aria-label="View ${escapeHTML(record.name)} details">${icon("arrow")}</button></td>
      </tr>`).join("")}</tbody>
    </table>
  </div>`;
}

function historyPage() {
  const total = state.records.length;
  const counts = Object.fromEntries(Object.keys(materials).map(key => [key, 0]));
  state.records.forEach(record => counts[record.category]++);
  const ranked = Object.entries(counts).filter(([, count]) => count > 0).sort(([, a], [, b]) => b - a);
  const records = filteredRecords();
  const clear = total ? `<button class="button secondary" data-action="clear-history"${state.clearing || state.saving ? " disabled" : ""}>${icon("trash")}${state.clearing ? "Clearing…" : "Clear history"}</button>` : "";
  return `<section class="history-page">
    ${pageHeading("History", "", clear)}
    <section class="panel history-summary" aria-labelledby="most-scanned-title">
      <div class="panel-heading"><h2 id="most-scanned-title">Most scanned materials</h2><span class="fine-print"><span data-stat="total">${total}</span> saved scan${total === 1 ? "" : "s"}</span></div>
      ${total ? `<ol class="material-ranking">${ranked.map(([key, count]) => `<li data-material="${key}">
        ${tag(key)}<strong data-material-count aria-label="${count} saved scan${count === 1 ? "" : "s"}">${count}</strong>
      </li>`).join("")}</ol>` : '<p class="fine-print">Your most scanned materials will appear here.</p>'}
    </section>
    ${total ? `<div class="toolbar">
      <div class="filter-controls">
        <div class="field search-field">
          <label for="history-search">Search items</label>
          <div class="input-with-icon">${icon("search")}<input id="history-search" type="search" placeholder="Item name" value="${escapeHTML(state.historySearch)}"></div>
        </div>
        <div class="field filter-field"><label for="history-filter">Material</label><select id="history-filter">${categoryOptions(state.historyFilter, true)}</select></div>
      </div>
    </div>` : ""}
    <section class="panel table-panel" aria-labelledby="history-title">
      <div class="table-panel-heading"><h2 id="history-title">Recent scans <span class="muted" id="history-count" role="status">(${records.length})</span></h2></div>
      <div id="history-list">${historyRows(records.slice(0, 1))}</div>
      <nav id="history-pages" aria-label="History pages" ${records.length ? "" : "hidden"}>
        <button class="icon-button history-prev" data-action="history-prev" aria-label="Previous page">${icon("arrow")}</button>
        <span id="history-page-label" role="status"></span>
        <button class="icon-button" data-action="history-next" aria-label="Next page">${icon("arrow")}</button>
      </nav>
    </section>
  </section>`;
}

function guideCards() {
  const query = state.guideSearch.trim().toLowerCase();
  const entries = Object.entries(materials).filter(([key, material]) => (state.guideFilter === "all" || key === state.guideFilter) && `${material.name} ${material.short} ${material.examples} ${material.advice} ${material.caution} ${material.tips.join(" ")}`.toLowerCase().includes(query));
  const empty = entries.length ? "" : emptyState("search", "No matching materials", "Try an item name such as bottle, carton, or can.", '<button class="button secondary" data-action="reset-guide-filters">Show all materials</button>');
  return `${empty}<div class="guide-list">
    ${entries.map(([key, material]) => `<button class="guide-card material-${key}" data-action="guide-details" data-material="${key}" aria-haspopup="dialog">
      <span class="material-card-art">${art(key)}</span><span class="guide-card-copy"><strong>${material.name}</strong><span>${material.short}</span></span>${icon("arrow")}
    </button>`).join("")}
    <button class="guide-card special-card" data-action="guide-details" data-material="special" aria-haspopup="dialog">
      <span class="material-card-art">${icon("warning")}</span><span class="guide-card-copy"><strong>Special handling</strong><span>Batteries, sharps, and chemicals</span></span>${icon("arrow")}
    </button>
  </div>`;
}

function guideDetails(key) {
  if (key === "special") return `<div class="special-grid">
    <div><h3>Batteries &amp; electronics</h3><p>Use a dedicated collection point.</p></div>
    <div><h3>Sharps &amp; broken glass</h3><p>Avoid direct contact. Follow local containment and labeling rules.</p></div>
    <div><h3>Chemicals &amp; containers</h3><p>Keep labels intact. Ask your LGU about hazardous waste collection.</p></div>
  </div>`;
  const material = materials[key];
  return `<p>${material.advice}</p>
    <ul class="check-list">${material.tips.map(tip => `<li>${tip}</li>`).join("")}</ul>
    <div class="guide-caution">${icon("info")}<span>${material.caution}</span></div>`;
}

function guidePage() {
  return `${pageHeading("Waste guide")}
    <div class="toolbar"><div class="filter-controls">
      <div class="field search-field">
        <label for="guide-search">Find an item</label>
        <div class="input-with-icon">${icon("search")}<input id="guide-search" type="search" placeholder="Bottle or can" value="${escapeHTML(state.guideSearch)}"></div>
      </div>
      <div class="field filter-field"><label for="guide-filter">Material</label><select id="guide-filter">${categoryOptions(state.guideFilter, true)}</select></div>
    </div></div>
    <div id="guide-results">${guideCards()}</div>
    <div class="notice">${icon("leaf")}<p>Check what your barangay, LGU, or local collector accepts.</p></div>`;
}
