import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import useCameraInference from '../hooks/useCameraInference';
import type { Catalog, Frame } from '../types';
import BoundingBoxOverlay from './BoundingBoxOverlay';
import ScannerWorkspace from './ScannerWorkspace';

export default function CameraScanner({ catalog }: { catalog?: Catalog }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [opening, setOpening] = useState(false);
  const [started, setStarted] = useState(false);
  const [captured, setCaptured] = useState<Frame>();
  const [ratio, setRatio] = useState(4 / 3);
  const [error, setError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const release = useCallback(() => {
    generation.current++;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const fail = useCallback((message: string) => {
    release();
    setOpening(false);
    setStarted(false);
    setError(message);
  }, [release]);
  const { frame, clearFrame } = useCameraInference(video, started, fail);
  const result = captured?.result;
  const detections = frame?.result.detections;
  const count = detections?.length ?? 0;
  const item = count === 1 && frame?.stable ? detections?.[0] : undefined;
  const material = item && !item.uncertain ? item.material_type : undefined;
  const canViewResult = !!item || (!!catalog && !!frame && count === 0);

  useEffect(() => () => { if (captured) URL.revokeObjectURL(captured.url); }, [captured]);

  useEffect(() => {
    const target = video.current;
    function resizePreview() {
      if (target?.videoWidth && target.videoHeight) setRatio(target.videoWidth / target.videoHeight);
    }
    function pageHidden() {
      release();
      setStarted(false);
      setOpening(false);
    }
    target?.addEventListener('resize', resizePreview);
    window.addEventListener('pagehide', pageHidden);
    return () => {
      target?.removeEventListener('resize', resizePreview);
      window.removeEventListener('pagehide', pageHidden);
      release();
    };
  }, [release]);

  function stop(keepPhoto: boolean) {
    release();
    setOpening(false);
    setStarted(false);
    setError('');
    if (keepPhoto && frame) {
      const { width, height } = frame.result;
      setCaptured({ url: URL.createObjectURL(frame.photo), width, height, result: frame.result });
    } else {
      setCaptured(undefined);
    }
    clearFrame();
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
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 },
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
        fail('The camera disconnected. Reconnect it or upload a photo.');
      }, { once: true });
      setDevice(track?.getSettings().deviceId || nextDevice);
      setStarted(true);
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

  return <ScannerWorkspace result={result} catalog={catalog}>
      <div className="recognition-viewport" data-live={started} aria-busy={opening}>
        <div className={started ? 'recognition-media' : 'recognition-video-source'}
          style={{ '--frame-ratio': ratio } as CSSProperties}>
          <video ref={video} muted playsInline autoPlay aria-label="Live camera preview" />
          {started && frame && <BoundingBoxOverlay result={frame.result} />}
        </div>
        {captured && <div className="recognition-media" style={{ '--frame-ratio': captured.width / captured.height } as CSSProperties}>
          <img src={captured.url} alt="Captured camera frame" />
        </div>}
        {!started && !captured && <div className="recognition-empty">
          <span className="upload-emblem" aria-hidden="true"><svg className="icon"><use href="#i-camera" /></svg></span>
          <h2>{opening ? 'Waiting for camera access…' : 'Scan one item'}</h2>
          <p>Hold one item in the camera view.</p>
        </div>}
      </div>
      <div className="recognition-controls recognition-camera-controls">
        {started && <p className="fine-print" role="status">
          {count > 1 ? 'More than one item detected. Leave one item in view.'
            : material ? `Suggested material: ${material}`
            : item ? 'Tentative match. Hold the item steady or view the result.'
            : 'Hold one item steady in view.'}
        </p>}
        <div className="recognition-actions">
          {started ? <button className="button primary" disabled={!canViewResult} onClick={() => stop(true)}>
            View result
          </button> : <button className="button primary" onClick={() => void start()} disabled={opening}>
            {captured ? 'Scan another item' : 'Start camera'}
          </button>}
          {(started || opening) && <button className="icon-button" onClick={() => stop(false)}
            aria-label={started ? 'Stop camera' : 'Cancel'} title={started ? 'Stop camera' : 'Cancel'}>
            <svg className="icon" aria-hidden="true"><use href="#i-close" /></svg>
          </button>}
        </div>
        {started && devices.length > 1 && <label className="field recognition-camera-choice"><span>Camera</span>
          <select value={device} onChange={event => void start(event.currentTarget.value)}>
            {devices.map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Camera ${index + 1}`}</option>)}
          </select>
        </label>}
      </div>
      {error && <p className="upload-error" role="alert">{error}</p>}
  </ScannerWorkspace>;
}
