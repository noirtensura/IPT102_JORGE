"use strict";
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const art = category => `<svg class="material-art" aria-hidden="true"><use href="#art-${category}"/></svg>`;
const pageHeading = title => `<div class="page-heading"><h1 tabindex="-1">${title}</h1></div>`;
const categoryOptions = (selected, includeAll = false) => `${includeAll ? `<option value="all"${selected === "all" ? " selected" : ""}>All materials</option>` : ""}${Object.entries(materials).map(([key, material]) => `<option value="${key}"${selected === key ? " selected" : ""}>${material.name}</option>`).join("")}`;

function scanPage() {
  return `<section id="scan-screen" class="recognition-page">${pageHeading("Scan waste")}
    <div id="recognition-root"><p class="panel" role="status">Loading scanner…</p></div>
  </section>`;
}

function emptyState(symbol, title, description, actions = "") {
  return `<div class="empty-state">${icon(symbol)}<h2>${title}</h2><p>${description}</p>${actions}</div>`;
}

function guideCards() {
  const query = state.guideSearch.trim().toLowerCase();
  const entries = Object.entries(materials).filter(([key, material]) => (state.guideFilter === "all" || key === state.guideFilter) && `${material.name} ${material.short} ${material.examples} ${material.advice} ${material.disposal} ${material.caution} ${material.tips.join(" ")}`.toLowerCase().includes(query));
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
  return `<h3>Where it goes</h3><p>${material.disposal}</p>
    <h3>How to recycle</h3><p>${material.advice}</p>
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
