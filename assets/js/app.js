"use strict";

const state = { guideSearch: "", guideFilter: "all" };
const main = document.querySelector("#main");
const guideDialog = document.querySelector("#guide-dialog");
let unmountScanner;

function showGuide(key) {
  if (key !== "special" && !Object.hasOwn(materials, key)) return;
  const title = key === "special" ? "Special handling" : materials[key].name;
  guideDialog.innerHTML = `<div class="dialog-heading">
    <h2 id="guide-dialog-title">${title}</h2>
    <button class="icon-button" data-action="close-dialog" aria-label="Close guide">${icon("close")}</button>
  </div>${guideDetails(key)}`;
  guideDialog.showModal();
}

function openRoute(focus = false) {
  const guide = location.pathname.endsWith("/waste-guide.php");
  const material = new URLSearchParams(location.search).get("material");
  const hasMaterial = guide && Object.hasOwn(materials, material);
  if (hasMaterial) state.guideSearch = "";
  state.guideFilter = hasMaterial ? material : "all";

  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  unmountScanner?.();
  unmountScanner = undefined;
  const file = guide ? "waste-guide.php" : "scan.php";
  const title = guide ? "Waste Guide" : "Scan Waste";
  document.title = `${title} · EcoSort`;
  document.body.dataset.route = guide ? "guide" : "scan";
  document.querySelector("#page-label").textContent = title;
  document.querySelectorAll(".nav-link").forEach(link => {
    if (link.getAttribute("href") === file) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  main.innerHTML = guide ? guidePage() : scanPage();
  if (!guide) {
    const container = main.querySelector("#recognition-root");
    const moduleUrl = new URL("assets/recognition/scanner.js", document.baseURI);
    import(moduleUrl.href).then(({ mountScanner }) => {
      if (container.isConnected) unmountScanner = mountScanner(container);
    }).catch(() => {
      if (container.isConnected) container.innerHTML = '<p class="panel" role="alert">The scanner could not load. Reload the page or open the <a class="text-link" href="waste-guide.php">waste guide</a>.</p>';
    });
  }
  if (focus) {
    main.querySelector("h1")?.focus({ preventScroll: true });
    main.scrollTop = 0;
  }
  if (hasMaterial) showGuide(material);
}

document.addEventListener("click", event => {
  if (event.target.closest(".skip-link")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (button && !button.disabled) {
    switch (button.dataset.action) {
      case "close-dialog": button.closest("dialog").close(); break;
      case "guide-details": showGuide(button.dataset.material); break;
      case "reset-guide-filters":
        state.guideSearch = "";
        history.replaceState(null, "", "waste-guide.php");
        openRoute();
        main.querySelector("#guide-search").focus();
        break;
    }
    return;
  }

  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href]");
  if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.hash || new URL("./", url).pathname !== new URL("./", location.href).pathname) return;
  if (!["scan.php", "waste-guide.php"].includes(url.pathname.split("/").pop())) return;
  event.preventDefault();
  if (url.href === location.href) {
    main.querySelector("h1")?.focus();
    return;
  }
  history.pushState(null, "", url);
  openRoute(true);
});

document.addEventListener("input", event => {
  if (event.target.id !== "guide-search") return;
  state.guideSearch = event.target.value;
  main.querySelector("#guide-results").innerHTML = guideCards();
});

document.addEventListener("change", event => {
  if (event.target.id !== "guide-filter") return;
  state.guideFilter = event.target.value;
  const query = Object.hasOwn(materials, state.guideFilter) ? `?material=${state.guideFilter}` : "";
  history.replaceState(null, "", "waste-guide.php" + query);
  main.querySelector("#guide-results").innerHTML = guideCards();
});

document.querySelectorAll("dialog").forEach(dialog => dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
}));

window.addEventListener("popstate", () => openRoute(true));
window.addEventListener("pageshow", event => { if (event.persisted) openRoute(); });
openRoute();
