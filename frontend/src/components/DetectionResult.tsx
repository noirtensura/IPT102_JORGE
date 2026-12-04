import { useState } from 'react';
import type { Catalog, Detection, DetectionResponse } from '../types';
import RecyclingGuide from './RecyclingGuide';

function ResultCard({ detection, catalog, number }: { detection?: Detection; catalog?: Catalog; number?: number }) {
  const [selection, setSelection] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const choices = catalog ? [...catalog.manual, ...catalog.classes] : [];
  const confirmed = choices.find(guide => guide.label === confirmation);
  const guide = confirmed ?? detection?.recommendation;
  return <article className="recognition-result grid gap-3">
    <div>
      <h3>{detection ? `${number}. ${detection.object_name}` : 'Identify an item manually'}</h3>
      {detection && <p className="fine-print">{detection.uncertain ? 'Tentative match' : 'Model match'} · {Math.round(detection.confidence * 100)}% confidence</p>}
      {confirmed && <p className="fine-print" role="status">Confirmed by you · {confirmed.object_name}</p>}
    </div>
    {guide && <RecyclingGuide guide={guide} />}
    {catalog && <form className="recognition-correction" onSubmit={event => { event.preventDefault(); setConfirmation(selection); }}>
      <label className="grid gap-1">
        <span>{detection ? 'Confirm or correct the item' : 'Choose an item or material'}</span>
        <select value={selection} onChange={event => setSelection(event.target.value)}>
          <option value="">Select an item or material</option>
          <optgroup label="Material and disposal choices">
            {catalog.manual.map(guide => <option key={guide.label} value={guide.label}>{guide.object_name}</option>)}
          </optgroup>
          <optgroup label="Model object classes">
            {catalog.classes.map(guide => <option key={guide.label} value={guide.label}>{guide.object_name}</option>)}
          </optgroup>
        </select>
      </label>
      <button className="button secondary" disabled={!selection || selection === confirmation}>Confirm</button>
    </form>}
  </article>;
}

export default function DetectionResult({ result, catalog }: { result: DetectionResponse; catalog?: Catalog }) {
  const count = result.detections.length;
  return <div className="grid gap-3">
    <div aria-live="polite">
      <h2>{result.status === 'no_detection' ? 'No supported object detected' : 'Scan results'}</h2>
      <p className="fine-print">{count ? `${count} ${count === 1 ? 'match' : 'matches'} · ${Math.round(result.inference_ms)} ms inference` : 'Try a clearer photo or identify the material below.'}</p>
    </div>
    {count > 0 && <p>Confidence is the model’s match score. Review tentative matches below {Math.round(result.threshold * 100)}% and confirm ambiguous materials.</p>}
    {result.warnings.map(warning => <p key={warning} className="recognition-note">{warning}</p>)}
    {result.detections.map((detection, index) => <ResultCard key={index} number={index + 1} detection={detection} catalog={catalog} />)}
    {catalog && (result.detections.length === 0 ? <ResultCard catalog={catalog} /> : <details className="recognition-manual">
      <summary>Choose material for an undetected item</summary><ResultCard catalog={catalog} />
    </details>)}
  </div>;
}
