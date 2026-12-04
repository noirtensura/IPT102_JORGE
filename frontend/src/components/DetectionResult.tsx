import { useState } from 'react';
import type { ReviewedItems } from '../hooks/useDetectionReview';
import type { Catalog, Detection, DetectionResponse, Recommendation } from '../types';
import RecyclingGuide from './RecyclingGuide';

type CatalogGuide = Recommendation & { label: string };

function ItemPicker({ catalog, label, onConfirm }: {
  catalog: Catalog;
  label: string;
  onConfirm: (guide: CatalogGuide) => void;
}) {
  const [labelChoice, setLabelChoice] = useState('');
  const selected = [...catalog.manual, ...catalog.classes].find(guide => guide.label === labelChoice);
  return <form className="recognition-correction" onSubmit={event => {
    event.preventDefault();
    if (selected) onConfirm(selected);
  }}>
    <label className="grid gap-1">
      <span>{label}</span>
      <select value={labelChoice} onChange={event => setLabelChoice(event.target.value)}>
        <option value="">Select an item or material</option>
        <optgroup label="Material and disposal choices">
          {catalog.manual.map(guide => <option key={guide.label} value={guide.label}>{guide.object_name}</option>)}
        </optgroup>
        <optgroup label="Model object classes">
          {catalog.classes.map(guide => <option key={guide.label} value={guide.label}>{guide.object_name}</option>)}
        </optgroup>
      </select>
    </label>
    <button className="button primary" disabled={!selected}>Confirm</button>
  </form>;
}

function ManualItem({ catalog }: { catalog: Catalog }) {
  const [confirmed, setConfirmed] = useState<Recommendation>();
  return <article className="recognition-result grid gap-3">
    <h3>{confirmed?.object_name ?? 'Identify an item manually'}</h3>
    <ItemPicker catalog={catalog} label="Choose an item or material" onConfirm={setConfirmed} />
    {confirmed && <RecyclingGuide guide={confirmed} />}
  </article>;
}

function ResultCard({ detection, catalog, number, confirmed, onConfirm }: {
  detection: Detection;
  catalog?: Catalog;
  number: number;
  confirmed?: Recommendation;
  onConfirm: (guide: Recommendation) => void;
}) {
  const suggestion = detection.uncertain ? undefined
    : catalog?.classes.find(guide => guide.label === detection.label) ?? detection.recommendation;
  return <article className="recognition-result grid gap-3">
    <div>
      <h3>{number}. {confirmed?.object_name ?? 'Confirm the item'}</h3>
      <p className="fine-print recognition-suggestion">
        {detection.uncertain ? 'Tentative match' : 'Model suggestion'} · {detection.object_name} · {Math.round(detection.confidence * 100)}% confidence
      </p>
      {confirmed && <p className="fine-print" role="status">Confirmed by you</p>}
    </div>
    {!confirmed && suggestion && <div className="button-row">
      <button className="button secondary" type="button" onClick={() => onConfirm(suggestion)}>Confirm {detection.object_name}</button>
    </div>}
    {catalog && <ItemPicker catalog={catalog} label={confirmed ? 'Change the confirmed item' : 'Choose the correct item or material'} onConfirm={onConfirm} />}
    {confirmed && <RecyclingGuide guide={confirmed} />}
  </article>;
}

export default function DetectionResult({ result, catalog, reviewedItems, confirmItem }: {
  result: DetectionResponse;
  catalog?: Catalog;
  reviewedItems?: ReviewedItems;
  confirmItem: (index: number, guide: Recommendation) => void;
}) {
  const count = result.detections.length;
  return <div className="grid gap-3">
    <div aria-live="polite">
      <h2>{result.status === 'no_detection' ? 'No supported object detected' : 'Scan results'}</h2>
      <p className="fine-print">{count ? `${count} ${count === 1 ? 'suggestion' : 'suggestions'} · ${Math.round(result.inference_ms)} ms inference` : 'Try a clearer photo or identify the material below.'}</p>
    </div>
    {count > 0 && <p>Check the item in each box, then confirm or correct the match to see disposal guidance.</p>}
    {result.warnings.map(warning => <p key={warning} className="recognition-note">{warning}</p>)}
    {result.detections.map((detection, index) => <ResultCard key={index} number={index + 1} detection={detection} catalog={catalog}
      confirmed={reviewedItems?.[index]} onConfirm={guide => confirmItem(index, guide)} />)}
    {catalog && (count === 0 ? <ManualItem catalog={catalog} /> : <details className="recognition-manual">
      <summary>Choose material for an undetected item</summary><ManualItem catalog={catalog} />
    </details>)}
  </div>;
}
