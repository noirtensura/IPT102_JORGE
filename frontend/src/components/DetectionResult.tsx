import { useState } from 'react';
import type { ReviewedItems } from '../hooks/useDetectionReview';
import type { Catalog, Detection, DetectionResponse, Recommendation } from '../types';
import ChoicePicker, { type Choice } from './ChoicePicker';
import RecyclingGuide from './RecyclingGuide';

type CatalogGuide = Recommendation & { label: string };

function ItemPicker({ catalog, onConfirm }: {
  catalog: Catalog;
  onConfirm: (guide: CatalogGuide) => void;
}) {
  const guides = [...catalog.manual, ...catalog.classes].sort((a, b) => a.object_name.localeCompare(b.object_name));
  const choices = guides.map(guide => ({ value: guide.label, label: guide.object_name, group: guide.material_type }));
  return <ChoicePicker title="Choose an item or material" choices={choices} search onSelect={value => {
    const guide = guides.find(candidate => candidate.label === value);
    if (guide) onConfirm(guide);
  }} />;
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
      {detection.uncertain ? 'Tentative match' : detection.confidence_source === 'visual_check' ? 'Visual check' : 'Model suggestion'} · {detection.object_name} · {Math.round(detection.confidence * 100)}%
    </p>}
    {!confirmed && suggestion && detection && <div className="button-row">
      <button className="button secondary" type="button" onClick={() => applyGuide(suggestion)}>Confirm {detection.object_name}</button>
    </div>}
    {catalog && (!confirmed || editing) && <ItemPicker catalog={catalog} onConfirm={applyGuide} />}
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
  const choices: Choice[] = result.detections.map((hit, i) => ({
    value: String(i), label: `${i + 1}. ${reviewedItems?.[i]?.object_name ?? `${hit.object_name}?`}`,
  }));
  if (catalog || count === 0) choices.push({ value: 'manual', label: 'Identify another item' });
  if (result.warnings.length) choices.push({ value: 'quality', label: 'Photo quality advice' });

  return <div className="recognition-review">
    <div className="recognition-review-heading" aria-live="polite">
      <h2>{result.status === 'no_detection' ? 'No supported object detected' : 'Scan results'}</h2>
      {count > 0 && <span className="fine-print">{count} {count === 1 ? 'item' : 'items'}</span>}
    </div>
    {choices.length > 1 && <ChoicePicker title="Result item" choices={choices} value={item} onSelect={setItem} search={count > 7} />}
    {detection && <ResultCard key={index} number={index + 1} detection={detection} catalog={catalog}
      confirmed={reviewedItems?.[index]} onConfirm={guide => confirmItem(index, guide)} />}
    {item === 'manual' && catalog && <ResultCard key="manual" catalog={catalog} confirmed={manual} onConfirm={setManual} />}
    {item === 'quality' && <div className="recognition-result">{result.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
    {item === 'manual' && !catalog && <p>Try another photo or reconnect to the scanner for manual guidance.</p>}
  </div>;
}
