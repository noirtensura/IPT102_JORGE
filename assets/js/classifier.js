import { env, InferenceSession, Tensor } from "../vendor/onnxruntime/ort.wasm.min.mjs";

const imageSize = 224;
const channelMean = [0.5581, 0.5410, 0.5185];
const channelDeviation = [0.3177, 0.3070, 0.3034];
// MobileNet label order (glass, paper, cardboard, plastic, metal, trash).
const categories = ["glass", "paper", "paper", "plastic", "metal", "uncertain"];
const canvas = new OffscreenCanvas(imageSize, imageSize);
const context = canvas.getContext("2d", { willReadFrequently: true });
const runtimeURL = new URL("../vendor/onnxruntime/", import.meta.url);
const modelURL = new URL("../models/waste-classifier.onnx", import.meta.url);
let session;

env.wasm.numThreads = 1;
env.wasm.wasmPaths = runtimeURL.href;

async function imageTensor(photo) {
  const image = await createImageBitmap(photo);
  try {
    // Match the model's shorter-side resize to 256 followed by a 224 px center crop.
    const crop = Math.min(image.width, image.height) * imageSize / 256;
    context.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, imageSize, imageSize);
    const { data } = context.getImageData(0, 0, imageSize, imageSize);
    const pixels = imageSize * imageSize;
    const values = new Float32Array(pixels * 3);
    for (let channel = 0; channel < 3; channel++) {
      for (let pixel = 0; pixel < pixels; pixel++) {
        values[channel * pixels + pixel] = (data[pixel * 4 + channel] / 255 - channelMean[channel]) / channelDeviation[channel];
      }
    }
    return new Tensor("float32", values, [1, 3, imageSize, imageSize]);
  } finally {
    image.close();
  }
}

function readPrediction(logits) {
  if (logits.length !== categories.length || !logits.every(Number.isFinite)) throw new Error("Unexpected model output");
  const maxLogit = Math.max(...logits);
  const weights = Array.from(logits, logit => Math.exp(logit - maxLogit));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const scores = { paper: 0, plastic: 0, glass: 0, metal: 0, uncertain: 0 };
  weights.forEach((weight, index) => { scores[categories[index]] += weight / total; });
  const [[category, score], [, second]] = Object.entries(scores).sort(([, a], [, b]) => b - a);
  if (category === "uncertain" || score < 0.65 || score - second < 0.15) return { category: "uncertain", score: null };
  return { category, score: Math.round(score * 100) };
}

self.onmessage = async ({ data: photo }) => {
  try {
    session ??= await InferenceSession.create(modelURL.href, { executionProviders: ["wasm"] });
    const input = await imageTensor(photo);
    const outputs = await session.run({ [session.inputNames[0]]: input });
    self.postMessage(readPrediction(outputs[session.outputNames[0]].data));
  } catch (error) {
    self.postMessage({ error: error.message || "The classifier could not run" });
  }
};
