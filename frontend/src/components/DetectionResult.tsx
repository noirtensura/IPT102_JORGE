import { useState } from 'react';
import type { Catalog, DetectionResponse, Recommendation } from '../types';
import ChoicePicker from './ChoicePicker';
import RecyclingGuide from './RecyclingGuide';

function ItemPicker({ catalog, title, onSelect }: {
  catalog: Catalog;
  title: string;
  onSelect: (guide: Recommendation) => void;
}) {
  const guides = [...catalog.manual, ...catalog.classes].sort((a, b) => a.object_name.localeCompare(b.object_name));
  const choices = guides.map(guide => ({ value: guide.label, label: guide.object_name, group: guide.material_type }));
  return <ChoicePicker title={title} choices={choices} search onSelect={value => {
    const guide = guides.find(candidate => candidate.label === value);
    if (guide) onSelect(guide);
  }} />;
}

export default function DetectionResult({ result, catalog }: {
  result: DetectionResponse;
  catalog?: Catalog;
}) {
  const [corrections, setCorrections] = useState<{ result: DetectionResponse; guides: Partial<Record<number, Recommendation>> }>();
  const guides = corrections?.result === result ? corrections.guides : undefined;
  const { detections } = result;
  const items = detections.length ? detections : [undefined];

  return <div className="recognition-review">
    <h2>{detections.length > 1 ? `Scan results (${detections.length} items)` : 'Scan result'}</h2>
    {result.warnings.map(warning => <p className="fine-print" key={warning}>{warning}</p>)}
    {items.map((detection, index) => {
      const correctedGuide = guides?.[index];
      const guide = correctedGuide ?? detection?.recommendation;
      return <article className="recognition-result" key={index}>
        <h3 aria-live="polite">{correctedGuide?.object_name ?? detection?.object_name ?? 'No item detected'}</h3>
        {detection && !correctedGuide && <p className="fine-print">
          Model confidence {Math.round(detection.confidence * 100)}%
          {detection.uncertain && ' · Tentative match. Check the item before sorting it.'}
        </p>}
        {guide ? <RecyclingGuide guide={guide} />
          : <p>Try another scan or open the <a className="text-link" href="waste-guide.php">waste guide</a>.</p>}
        {catalog && <ItemPicker catalog={catalog} title={guide ? 'Change item or material' : 'Choose an item or material'}
          onSelect={guide => setCorrections(current => ({
            result,
            guides: { ...(current?.result === result ? current.guides : {}), [index]: guide },
          }))} />}
      </article>;
    })}
  </div>;
}
