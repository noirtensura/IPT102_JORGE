import type { Catalog, DetectionResponse } from '../types';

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
});

export function openCameraSocket() {
  const url = new URL('/ws/detect', origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url);
}
