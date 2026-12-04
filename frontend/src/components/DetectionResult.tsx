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
        <option value="">Select an item</option>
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

function ResultCard({ detection, catalog, number, confirmed, onConfirm }: {
  detection?: Detection;
  catalog?: Catalog;
  number?: number;
  confirmed?: Recommendation;
  onConfirm: (guide: Recommendation) => void;
}) {
  const [editing, setEditing] = useState(false);
  const suggestion = detection && !detection.uncertain
    ? catalog?.classes.find(guide => guide.label === detection.label) ?? detection.recommendation : undefined;
  function applyGuide(guide: Recommendation) {
    onConfirm(guide);
    setEditing(false);
  }

  return <article className="recognition-result">
    <div className="recognition-result-heading">
      <h3>{number === undefined ? '' : `${number}. `}{confirmed?.object_name ?? (detection ? 'Confirm the item' : 'Identify an item manually')}</h3>
      {confirmed && catalog && <button className="text-button" type="button" onClick={() => setEditing(value => !value)}>{editing ? 'Cancel' : 'Change item'}</button>}
    </div>
    {!confirmed && detection && <p className="fine-print recognition-suggestion">
      {detection.uncertain ? 'Tentative match' : 'Model suggestion'} · {detection.object_name} · {Math.round(detection.confidence * 100)}%
    </p>}
    {!confirmed && suggestion && detection && <div className="button-row">
      <button className="button secondary" type="button" onClick={() => applyGuide(suggestion)}>Confirm {detection.object_name}</button>
    </div>}
    {catalog && (!confirmed || editing) && <ItemPicker catalog={catalog} label="Choose an item or material" onConfirm={applyGuide} />}
    {confirmed && !editing && <RecyclingGuide key={confirmed.object_name} guide={confirmed} />}
  </article>;
}

export default function DetectionResult({ result, catalog, reviewedItems, confirmItem }: {
  result: DetectionResponse;
  catalog?: Catalog;
  reviewedItems?: ReviewedItems;
  confirmItem: (index: number, guide: Recommendation) => void;
}) {
  const count = result.detections.length;
  const [item, setItem] = useState(count ? '0' : 'manual');
  const [manual, setManual] = useState<Recommendation>();
  const index = Number(item);
  const detection = result.detections[index];

  return <div className="recognition-review">
    <div className="recognition-review-heading" aria-live="polite">
      <h2>{result.status === 'no_detection' ? 'No supported object detected' : 'Scan results'}</h2>
      {count > 0 && <span className="fine-print">{count} {count === 1 ? 'item' : 'items'}</span>}
    </div>
    {(count > 1 || (count > 0 && catalog) || result.warnings.length > 0) && <select aria-label="Result item" value={item} onChange={event => setItem(event.target.value)}>
      {result.detections.map((hit, i) => <option key={i} value={i}>{i + 1}. {reviewedItems?.[i]?.object_name ?? `${hit.object_name}?`}</option>)}
      {(catalog || count === 0) && <option value="manual">Identify another item</option>}
      {result.warnings.length > 0 && <option value="quality">Photo quality advice</option>}
    </select>}
    {detection && <ResultCard key={index} number={index + 1} detection={detection} catalog={catalog}
      confirmed={reviewedItems?.[index]} onConfirm={guide => confirmItem(index, guide)} />}
    {item === 'manual' && catalog && <ResultCard key="manual" catalog={catalog} confirmed={manual} onConfirm={setManual} />}
    {item === 'quality' && <div className="recognition-result">{result.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
    {item === 'manual' && !catalog && <p>Try another photo or reconnect to the scanner for manual guidance.</p>}
  </div>;
}
