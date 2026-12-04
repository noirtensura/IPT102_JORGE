import { useEffect, useRef, useState } from 'react';
import useDetectionReview from '../hooks/useDetectionReview';
import { detectImage } from '../services/api';
import type { Catalog, Frame } from '../types';
import BoundingBoxOverlay from './BoundingBoxOverlay';
import DetectionResult from './DetectionResult';

const formats: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const acceptedTypes = Object.values(formats);

export default function ImageUploader({ catalog, onConnectionChange }: { catalog?: Catalog; onConnectionChange: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const current = useRef<AbortController | null>(null);
  const url = useRef('');
  const [selection, setSelection] = useState<{ file: File; mediaType: string; frame: Frame }>();
  const [phase, setPhase] = useState<'idle' | 'reading' | 'scanning'>('idle');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const review = useDetectionReview(selection?.frame.result);

  function release() {
    current.current?.abort();
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
  }

  useEffect(() => release, []);

  function reset() {
    release();
    setSelection(undefined);
    setError('');
    setPhase('idle');
    if (input.current) input.current.value = '';
  }

  async function choose(files: FileList | null) {
    if (!files?.length) return;
    const file = files[0];
    const count = files.length;
    reset();
    if (count > 1) return setError('Choose one photo at a time. Each photo can contain several items.');
    const mediaType = file.type || formats[file.name.split('.').pop()?.toLowerCase() ?? ''];
    if (!acceptedTypes.includes(mediaType)) return setError('Choose a JPEG, PNG, or WebP photo.');
    if (!file.size || file.size > 10 * 1024 * 1024) return setError('Choose a non-empty photo up to 10 MB.');

    const controller = new AbortController();
    current.current = controller;
    const objectUrl = URL.createObjectURL(file);
    url.current = objectUrl;
    setPhase('reading');
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      if (controller.signal.aborted) return;
      const { naturalWidth: width, naturalHeight: height } = image;
      if (width * height > 40_000_000 || Math.max(width, height) > 12_000 || Math.min(width, height) < 64) {
        throw new Error('Use 64 to 12,000 pixels on each side and no more than 40 megapixels.');
      }
      setSelection({ file, mediaType, frame: { url: objectUrl, width, height } });
    } catch (cause) {
      if (controller.signal.aborted) return;
      release();
      setError(cause instanceof DOMException ? 'The photo is unreadable or incomplete.' : (cause as Error).message);
      setPhase('idle');
    } finally {
      if (!controller.signal.aborted) setPhase('idle');
    }
  }

  async function scan() {
    if (!selection || phase !== 'idle') return;
    const controller = new AbortController();
    current.current = controller;
    setPhase('scanning');
    setError('');
    setSelection({ ...selection, frame: { ...selection.frame, result: undefined } });
    try {
      const result = await detectImage(selection.file, selection.mediaType, controller.signal);
      if (!controller.signal.aborted) {
        setSelection({ ...selection, frame: { ...selection.frame, width: result.width, height: result.height, result } });
        onConnectionChange();
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!controller.signal.aborted) setPhase('idle');
    }
  }

  return <div className="recognition-workspace" data-results={!!selection?.frame.result}>
    <div className="recognition-input">
      <div className="recognition-viewport" data-dragging={dragging} aria-busy={phase !== 'idle'}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragging(true); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={event => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files); }}>
        <input className="sr-only" ref={input} type="file" aria-label="Choose a photo" tabIndex={-1}
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={event => void choose(event.currentTarget.files)} />
        {selection ? <BoundingBoxOverlay frame={selection.frame} alt="Selected photo" reviewedItems={review.reviewedItems} /> : <div className="recognition-empty">
          <span className="upload-emblem" aria-hidden="true"><svg className="icon"><use href="#i-upload" /></svg></span>
          <h2>Drop a photo here</h2>
          <p>JPEG, PNG, or WebP up to 10 MB</p>
          <button className="button primary" onClick={() => input.current?.click()}>Choose a photo</button>
        </div>}
      </div>
      {selection && <div className="recognition-controls">
        <span className="file-info" title={selection.file.name}>{selection.file.name}</span>
        <div className="button-row">
          <button className="button primary" onClick={() => void scan()} disabled={phase !== 'idle'}>{selection.frame.result ? 'Rescan photo' : 'Analyze photo'}</button>
          <button className="button secondary" onClick={() => input.current?.click()}>Choose another</button>
          <button className="text-button" onClick={reset}>Reset</button>
        </div>
      </div>}
      <p className="sr-only" role="status">{phase === 'reading' ? 'Opening photo' : phase === 'scanning' ? 'Analyzing photo' : ''}</p>
      {phase === 'scanning' && <p className="recognition-note" aria-hidden="true">Analyzing photo…</p>}
      {error && <p className="upload-error" role="alert">{error}</p>}
    </div>
    {selection?.frame.result && <section className="recognition-results"><DetectionResult result={selection.frame.result} catalog={catalog} {...review} /></section>}
  </div>;
}
