import { useEffect, useState, type RefObject } from 'react';
import { openCameraSocket } from '../services/api';
import type { Box, DetectionResponse, Frame } from '../types';

function overlap(a: Box, b: Box) {
  const intersection = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return intersection / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - intersection);
}

export default function useCameraInference(video: RefObject<HTMLVideoElement | null>, running: boolean, onError: (message: string) => void) {
  const [frame, setFrame] = useState<Frame>();
  const url = frame?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  useEffect(() => {
    if (!running) return;
    let socket: WebSocket;
    try {
      socket = openCameraSocket();
    } catch {
      onError('Could not connect to live detection. Check the service and scan again.');
      return;
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    let active = true;
    let timer = 0;
    let sentAt = 0;
    let previous: DetectionResponse | undefined;
    let pending: { photo: Blob; width: number; height: number } | undefined;

    function fail(message = 'Live detection disconnected. Check the service and scan again.') {
      if (active) onError(message);
    }

    function schedule(delay: number) {
      window.clearTimeout(timer);
      timer = window.setTimeout(sendFrame, delay);
    }

    function sendFrame() {
      const source = video.current;
      if (!active || pending || socket.readyState !== WebSocket.OPEN) return;
      if (!context) return fail('The browser could not capture video frames.');
      if (!source || source.readyState < 2 || !source.videoWidth || !source.videoHeight) return schedule(180);
      const scale = Math.min(1, 960 / Math.max(source.videoWidth, source.videoHeight));
      const width = Math.round(source.videoWidth * scale);
      const height = Math.round(source.videoHeight * scale);
      canvas.width = width;
      canvas.height = height;
      context.drawImage(source, 0, 0, width, height);
      canvas.toBlob(photo => {
        if (!active || socket.readyState !== WebSocket.OPEN) return;
        if (!photo) return fail('The browser could not encode the camera frame.');
        pending = { photo, width, height };
        sentAt = performance.now();
        socket.send(photo);
        timer = window.setTimeout(() => fail('Live detection took too long. Scan again to retry.'), 20_000);
      }, 'image/jpeg', 0.8);
    }

    timer = window.setTimeout(() => fail('Could not connect to live detection. Check the service and scan again.'), 8_000);
    socket.onopen = () => schedule(0);
    socket.onerror = () => fail();
    socket.onclose = () => fail();
    socket.onmessage = event => {
      if (!active || !pending) return;
      const captured = pending;
      pending = undefined;
      window.clearTimeout(timer);
      try {
        const response = JSON.parse(event.data) as DetectionResponse | { status: number; error: string };
        if ('error' in response) {
          if (response.status === 429) return schedule(650);
          return fail(response.error);
        }
        if (response.width !== captured.width || response.height !== captured.height) {
          return fail('The detection did not match its camera frame. Scan again to retry.');
        }
        const stable = response.detections.map(item => previous?.detections.some(old =>
          item.class_id === old.class_id && !old.uncertain && overlap(item.box, old.box) >= 0.4) ?? false);
        previous = response;
        setFrame({ url: URL.createObjectURL(captured.photo), width: captured.width, height: captured.height, result: response, stable });
        schedule(Math.max(50, 400 - (performance.now() - sentAt)));
      } catch {
        fail('The service returned an unreadable frame result. Scan again to retry.');
      }
    };

    return () => {
      active = false;
      window.clearTimeout(timer);
      socket.close();
    };
  }, [running, onError, video]);

  return { frame, clearFrame: () => setFrame(undefined) };
}
