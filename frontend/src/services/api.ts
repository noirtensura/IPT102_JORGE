import type { Box, Catalog, DetectionResponse } from '../types';

const configuredOrigin = document.querySelector<HTMLMetaElement>('meta[name="ecosort-api"]')?.content;
const origin = configuredOrigin === 'same-origin' ? window.location.origin : configuredOrigin || 'http://127.0.0.1:8000';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(25_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(new URL(path, origin), { ...options, signal, cache: 'no-store' });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(timeout.aborted ? 'The scanner took too long. Try again.' : 'Could not connect to the detection service. Check that it is running and retry.');
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.detail || (response.status === 503 ? 'The detection model is unavailable.' : `The scanner returned HTTP ${response.status}.`));
  }
  return response.json() as Promise<T>;
}

export const getHealth = (signal: AbortSignal) => request<{ model_loaded: boolean }>('/api/health', { signal });
export const getCatalog = (signal: AbortSignal) => request<Catalog>('/api/classes', { signal });
export const detectImage = (file: File, mediaType: string, signal: AbortSignal) => request<DetectionResponse>('/api/detect', {
  method: 'POST', body: file, headers: { 'Content-Type': mediaType }, signal,
}).then(mergeOverlappingDetections);

export function boxOverlap(a: Box, b: Box) {
  const intersection = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return intersection / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - intersection);
}

export function mergeOverlappingDetections(response: DetectionResponse) {
  if (response.detections.length < 2) return response;
  const ranked = [...response.detections].sort((a, b) => Number(a.uncertain) - Number(b.uncertain) || b.confidence - a.confidence);
  const detections: DetectionResponse['detections'] = [];
  for (const item of ranked) {
    // The detector can return different labels for the same outline.
    if (!detections.some(existing => boxOverlap(item.box, existing.box) >= 0.8)) detections.push(item);
  }
  return { ...response, detections };
}

export function openCameraSocket() {
  const url = new URL('/ws/detect', origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url);
}
