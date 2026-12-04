import { useEffect, useState, type RefObject } from 'react';
import { boxOverlap, mergeOverlappingDetections, openCameraSocket } from '../services/api';
import type { DetectionResponse } from '../types';

export default function useCameraInference(video: RefObject<HTMLVideoElement | null>, running: boolean, onError: (message: string) => void) {
  const [frame, setFrame] = useState<{ photo: Blob; result: DetectionResponse; stable: boolean }>();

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
        const reply = JSON.parse(event.data) as DetectionResponse | { status: number; error: string };
        if ('error' in reply) {
          if (reply.status === 429) {
            previous = undefined;
            setFrame(undefined);
            return schedule(650);
          }
          return fail(reply.error);
        }
        const response = mergeOverlappingDetections(reply);
        if (response.width !== captured.width || response.height !== captured.height) {
          return fail('The detection did not match its camera frame. Scan again to retry.');
        }
        const [item] = response.detections;
        const [old] = previous?.detections ?? [];
        const stable = response.width === previous?.width && response.height === previous.height &&
          response.detections.length === 1 && previous.detections.length === 1 &&
          item.class_id === old.class_id && item.uncertain === old.uncertain && boxOverlap(item.box, old.box) >= 0.4;
        previous = response;
        setFrame({ photo: captured.photo, result: response, stable });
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
