"use strict";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let walkthroughStep = 0;
let walkthroughTimer;
let walkthroughPlaying = true;
let walkthroughResizeObserver;

function stopWalkthrough() {
  clearTimeout(walkthroughTimer);
  walkthroughResizeObserver?.disconnect();
  document.querySelectorAll(".walkthrough-step").forEach(step => step.getAnimations().forEach(animation => animation.cancel()));
}

function scheduleWalkthrough() {
  clearTimeout(walkthroughTimer);
  if (!walkthroughPlaying || document.hidden || !document.querySelector("#walkthrough")) return;
  if (document.querySelector(".walkthrough-step:focus-within")) return;
  walkthroughTimer = setTimeout(() => setWalkthroughStep(walkthroughStep + 1, true), 5000);
}

function resizeWalkthrough() {
  const active = document.querySelector(".walkthrough-step[data-tour-active]");
  if (active) active.parentElement.style.height = `${active.offsetHeight}px`;
}

function animateWalkthroughStep(step, previous, direction) {
  const options = { duration: 600, easing: "cubic-bezier(.4, 0, .2, 1)" };
  const outgoing = previous.animate(
    [{ transform: "translateX(0)" }, { transform: `translateX(${-direction * 100}%)` }],
    { ...options, fill: "forwards" }
  );
  outgoing.finished.then(() => { previous.hidden = true; }, () => {});
  step.animate(
    [{ transform: `translateX(${direction * 100}%)` }, { transform: "translateX(0)" }],
    options
  );
}

function setWalkthroughStep(index, automatic = false) {
  const steps = [...document.querySelectorAll(".walkthrough-step")];
  if (!steps.length) return;
  const previous = walkthroughStep;
  walkthroughStep = (index % steps.length + steps.length) % steps.length;
  const animate = previous !== walkthroughStep && !reducedMotion.matches;
  const focusedStep = document.activeElement?.closest(".walkthrough-step");
  steps.forEach((step, number) => {
    step.getAnimations().forEach(animation => animation.cancel());
    const active = number === walkthroughStep;
    step.hidden = !active && !(animate && number === previous);
    step.toggleAttribute("data-tour-active", active);
    step.inert = !active;
    step.setAttribute("aria-hidden", String(!active));
    step.setAttribute("aria-roledescription", "slide");
    step.setAttribute("aria-label", `${number + 1} of ${steps.length}: ${step.dataset.tourTitle}`);
  });
  steps[0].parentElement.setAttribute("aria-live", automatic ? "off" : "polite");
  resizeWalkthrough();
  if (animate) animateWalkthroughStep(steps[walkthroughStep], steps[previous], Math.sign(index - previous));
  if (focusedStep && focusedStep !== steps[walkthroughStep]) steps[walkthroughStep].querySelector("h2").focus({ preventScroll: true });
  scheduleWalkthrough();
}

function setupWalkthrough() {
  walkthroughStep = 0;
  walkthroughPlaying = !reducedMotion.matches;
  updateWalkthroughPlaybackButton();
  setWalkthroughStep(0);
  const track = document.querySelector(".walkthrough-track");
  walkthroughResizeObserver = new ResizeObserver(resizeWalkthrough);
  track.querySelectorAll(".walkthrough-step").forEach(step => walkthroughResizeObserver.observe(step));
  track.addEventListener("focusin", scheduleWalkthrough);
  track.addEventListener("focusout", () => queueMicrotask(scheduleWalkthrough));
}

function updateWalkthroughPlaybackButton() {
  const button = document.querySelector("[data-tour-toggle]");
  button.textContent = walkthroughPlaying ? "Pause" : "Play";
  button.setAttribute("aria-label", walkthroughPlaying ? "Pause slideshow" : "Play slideshow");
}

document.addEventListener("visibilitychange", scheduleWalkthrough);

document.addEventListener("click", event => {
  const button = event.target.closest("#walkthrough button");
  if (!button) return;
  if (button.hasAttribute("data-tour-next")) setWalkthroughStep(walkthroughStep + 1);
  if (button.hasAttribute("data-tour-prev")) setWalkthroughStep(walkthroughStep - 1);
  if (button.hasAttribute("data-tour-toggle")) {
    walkthroughPlaying = !walkthroughPlaying;
    updateWalkthroughPlaybackButton();
    scheduleWalkthrough();
  }
});

reducedMotion.addEventListener("change", () => {
  if (!reducedMotion.matches || !document.querySelector("#walkthrough")) return;
  walkthroughPlaying = false;
  updateWalkthroughPlaybackButton();
  setWalkthroughStep(walkthroughStep);
});
