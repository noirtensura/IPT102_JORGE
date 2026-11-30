"use strict";

const maximumFileSize = 10 * 1024 * 1024;
const maximumPixels = 40_000_000;
let scanVersion = 0;
let cameraStream;
let classifierWorker;
let cancelInference;

function renderScan(focusSelector) {
  if (route !== "scan") return;
  render();
  if (focusSelector) main.querySelector(focusSelector)?.focus();
}

function stopCamera() {
  const stream = cameraStream;
  cameraStream = null;
  state.camera = "off";
  stream?.getTracks().forEach(track => track.stop());
}

function stopScanner() {
  scanVersion++;
  cancelInference?.();
  stopCamera();
  state.processing = false;
  state.reading = false;
}

function resetScan() {
  stopScanner();
  state.candidate = null;
  state.scanError = "";
  releaseUnusedImages();
}

function encodePhoto(source, width, height) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(photo => photo ? resolve(photo) : reject(new Error("Could not prepare photo")), "image/jpeg", 0.9);
  });
}

async function isSupportedImage(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = (offset, bytes) => bytes.every((byte, index) => header[offset + index] === byte);
  return matches(0, [0xff, 0xd8, 0xff]) ||
    matches(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
    (matches(0, [0x52, 0x49, 0x46, 0x46]) && matches(8, [0x57, 0x45, 0x42, 0x50]));
}

async function prepareUpload(file) {
  if (!file.size) throw new Error("This file is empty. Choose another image.");
  if (file.size > maximumFileSize) throw new Error("Choose an image up to 10 MB.");
  if (!(await isSupportedImage(file))) throw new Error("Choose a JPEG, PNG, or WebP image.");

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error("Couldn’t open this image. Choose another file.");
    }
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width * height > maximumPixels) throw new Error("Choose an image up to 40 megapixels.");
    return await encodePhoto(image, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function selectFile(file) {
  if (!file || state.processing) return;
  resetScan();
  const version = scanVersion;
  state.reading = true;
  renderScan('[data-action="reset"]');
  try {
    const photo = await prepareUpload(file);
    if (version !== scanVersion) return;
    state.candidate = { name: file.name, photo };
  } catch (error) {
    if (version !== scanVersion) return;
    state.scanError = error.message;
  }
  state.reading = false;
  renderScan(state.candidate ? '[data-action="classify"]' : '[data-action="choose-file"]');
}

async function startCamera() {
  if (state.camera !== "off" || state.processing || state.reading) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    state.scanError = window.isSecureContext
      ? "This browser can’t open a camera. Upload a photo instead."
      : "Camera access requires HTTPS or localhost. You can still upload a photo.";
    renderScan('[data-action="start-camera"]');
    return;
  }

  resetScan();
  const version = scanVersion;
  state.camera = "opening";
  renderScan('[data-action="reset"]');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    if (version !== scanVersion || document.hidden) {
      stream.getTracks().forEach(track => track.stop());
      if (version === scanVersion) {
        stopCamera();
        renderScan();
      }
      return;
    }
    cameraStream = stream;
    state.camera = "live";
    stream.getVideoTracks().forEach(track => track.addEventListener("ended", () => {
      if (cameraStream === stream) showCameraError("Camera disconnected. Start it again or upload a photo.");
    }));
    renderScan();
  } catch (error) {
    if (version !== scanVersion) return;
    const messages = {
      NotAllowedError: "Allow camera access in your browser, or upload a photo.",
      NotFoundError: "No camera is available. Upload a photo instead.",
      NotReadableError: "The camera may be in use. Close the other app and retry, or upload a photo.",
    };
    showCameraError(messages[error.name] ?? "Couldn’t start the camera. Try again or upload a photo.");
  }
}

function showCameraError(message) {
  stopCamera();
  state.scanError = message;
  renderScan('[data-action="start-camera"]');
}

function attachCameraPreview() {
  const video = main.querySelector("#camera-preview");
  if (!video || !cameraStream) return;
  const capture = main.querySelector('[data-action="capture"]');
  video.addEventListener("loadeddata", () => {
    capture.disabled = false;
    if (document.activeElement === document.body) capture.focus();
  }, { once: true });
  video.srcObject = cameraStream;
  video.play().catch(() => {
    if (video.isConnected) showCameraError("Couldn’t preview the camera. Try again or upload a photo.");
  });
}

async function capturePhoto() {
  const video = main.querySelector("#camera-preview");
  if (!video?.videoWidth || video.readyState < 2 || state.reading) return;
  const version = scanVersion;
  try {
    const photo = encodePhoto(video, video.videoWidth, video.videoHeight);
    stopCamera();
    state.reading = true;
    renderScan('[data-action="reset"]');
    const captured = await photo;
    if (version !== scanVersion) return;
    state.candidate = { name: "Camera photo", photo: captured };
  } catch {
    if (version !== scanVersion) return;
    stopCamera();
    state.scanError = "Couldn’t capture the photo. Start the camera and try again.";
  }
  state.reading = false;
  renderScan(state.candidate ? '[data-action="classify"]' : '[data-action="start-camera"]');
}

function inferPhoto(photo) {
  classifierWorker ??= new Worker("assets/js/classifier.js", { type: "module" });
  const worker = classifierWorker;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error("Photo analysis timed out")), 30000);
    const finish = () => {
      clearTimeout(timeout);
      cancelInference = null;
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
    };
    const fail = error => {
      finish();
      worker.terminate();
      classifierWorker = null;
      reject(error);
    };
    cancelInference = () => fail(new DOMException("Scan canceled", "AbortError"));
    worker.onmessage = ({ data }) => {
      if (data.error) {
        fail(new Error(data.error));
        return;
      }
      finish();
      resolve(data);
    };
    worker.onerror = event => fail(new Error(event.message || "Could not start the classifier"));
    worker.onmessageerror = () => fail(new Error("Could not read the classifier response"));
    try {
      worker.postMessage(photo);
    } catch (error) {
      fail(error);
    }
  });
}

async function classify() {
  if (!state.candidate || state.processing || state.reading) return;
  const version = scanVersion;
  state.processing = true;
  state.scanError = "";
  renderScan('[data-action="reset"]');
  try {
    const prediction = await inferPhoto(state.candidate.photo);
    if (version === scanVersion) completeScan({ ...prediction, method: "model" });
  } catch (error) {
    if (version !== scanVersion) return;
    console.warn("EcoSort photo analysis failed", error);
    state.processing = false;
    state.scanError = "Couldn’t analyze this photo. Try again or choose the material yourself.";
    renderScan('[data-action="classify"]');
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !cameraStream) return;
  stopCamera();
  renderScan();
});
