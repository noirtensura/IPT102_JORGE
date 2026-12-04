import { useCallback, useEffect, useRef, useState } from 'react';
import useCameraInference from '../hooks/useCameraInference';
import useDetectionReview from '../hooks/useDetectionReview';
import type { Catalog } from '../types';
import BoundingBoxOverlay from './BoundingBoxOverlay';
import DetectionResult from './DetectionResult';

export default function CameraScanner({ catalog }: { catalog?: Catalog }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [opening, setOpening] = useState(false);
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const fail = useCallback((message: string) => { setError(message); setRunning(false); }, []);
  const { frame, clearFrame } = useCameraInference(video, running, fail);
  const review = useDetectionReview(running ? undefined : frame?.result);
  const count = frame?.result?.detections.length ?? 0;

  const release = useCallback(() => {
    generation.current++;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    function pageHidden() {
      release();
      setStarted(false);
      setOpening(false);
      setRunning(false);
    }
    window.addEventListener('pagehide', pageHidden);
    return () => {
      window.removeEventListener('pagehide', pageHidden);
      release();
    };
  }, [release]);

  function stop(keepPhoto: boolean) {
    release();
    setOpening(false);
    setStarted(false);
    setRunning(false);
    setError('');
    if (!keepPhoto) clearFrame();
  }

  async function start(nextDevice = device) {
    stop(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access needs HTTPS or localhost and a supported browser. You can also upload a photo.');
      return;
    }
    const token = generation.current;
    setOpening(true);
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 960 }, height: { ideal: 720 },
          ...(nextDevice ? { deviceId: { exact: nextDevice } } : { facingMode: { ideal: 'environment' } }) },
      });
      const target = video.current;
      if (generation.current !== token || !target) {
        camera.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = camera;
      target.srcObject = camera;
      await target.play();
      if (generation.current !== token) return;
      const track = camera.getVideoTracks()[0];
      track?.addEventListener('ended', () => {
        if (stream.current !== camera) return;
        stop(true);
        setError('The camera disconnected. Reconnect it or upload a photo.');
      }, { once: true });
      setDevice(track?.getSettings().deviceId || nextDevice);
      setStarted(true);
      setRunning(true);
      const available = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (generation.current === token) setDevices(available.filter(item => item.kind === 'videoinput'));
    } catch (cause) {
      if (generation.current !== token) return;
      const name = (cause as Error).name;
      stop(false);
      if (name === 'NotFoundError' || name === 'OverconstrainedError') setDevice('');
      setError(name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in your browser or upload a photo.' :
        name === 'NotFoundError' || name === 'OverconstrainedError' ? 'No matching camera is available. Connect a camera or upload a photo.' :
        'The camera could not start. Close other apps using it and try again.');
    } finally {
      if (generation.current === token) setOpening(false);
    }
  }

  return <div className="recognition-workspace" data-results={!running && !!frame?.result}>
    <div className="recognition-input">
      <div className="recognition-viewport" aria-busy={opening}>
        <video ref={video} muted playsInline autoPlay aria-label="Live camera preview"
          className={started && !frame ? 'recognition-live' : 'recognition-video-source'} />
        {frame && <BoundingBoxOverlay frame={frame} alt={running ? 'Most recently analyzed camera frame' : 'Captured camera frame'} reviewedItems={review.reviewedItems} />}
        {!started && !frame && <div className="recognition-empty">
          <span className="upload-emblem" aria-hidden="true"><svg className="icon"><use href="#i-camera" /></svg></span>
          <h2>{opening ? 'Waiting for camera access…' : 'Point your camera at waste items'}</h2>
          <p>Keep the items in good light and hold the camera steady.</p>
          <button className="button primary" onClick={() => void start()} disabled={opening}>Start camera</button>
          {opening && <button className="text-button" onClick={() => stop(false)}>Cancel</button>}
        </div>}
      </div>
      {(started || frame) && <div className="recognition-controls">
        <p className="fine-print" role="status">{running ? frame ? 'Live detection active' : 'Waiting for the first detection…' : started ? 'Live detection paused' : 'Camera stopped'}</p>
        <div className="button-row">
          {started && running ? <>
            <button className="button primary" disabled={!frame} onClick={() => stop(true)}>Capture photo</button>
            <button className="button secondary" onClick={() => setRunning(false)}>Pause scanning</button>
          </> : <button className="button primary" onClick={() => {
            if (!started) return void start();
            clearFrame();
            setError('');
            setRunning(true);
          }}>Rescan</button>}
          {started && <button className="text-button" onClick={() => stop(false)}>Stop camera</button>}
          {!started && frame && <button className="text-button" onClick={clearFrame}>Reset</button>}
        </div>
        {started && devices.length > 1 && <label className="field recognition-camera-choice"><span>Camera</span>
          <select value={device} onChange={event => void start(event.currentTarget.value)}>
            {devices.map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Camera ${index + 1}`}</option>)}
          </select>
        </label>}
      </div>}
      {error && <p className="upload-error" role="alert">{error}</p>}
      {running && frame?.result && <p className="fine-print recognition-note">
          {count ? `${count} ${count === 1 ? 'suggestion' : 'suggestions'} · Capture to review.` : 'No supported objects in the latest frame.'}
      </p>}
    </div>
    {!running && frame?.result && <section className="recognition-results"><DetectionResult key={frame.url} result={frame.result} catalog={catalog} {...review} /></section>}
  </div>;
}
