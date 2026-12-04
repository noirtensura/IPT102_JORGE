import { useState } from 'react';
import { categoryNames, type Recommendation } from '../types';

export default function RecyclingGuide({ guide }: { guide: Recommendation }) {
  const [section, setSection] = useState('Disposal');
  const sections: Record<string, string[]> = {
    Disposal: [guide.disposal_method],
    Preparation: [guide.preparation_instructions],
    Recycling: [guide.recycling_instructions],
    'Local acceptance': [guide.recyclability_conditions],
    Safety: [guide.safety_precautions],
    ...(guide.upcycling_ideas.length ? { Reuse: guide.upcycling_ideas } : {}),
    'About this item': [guide.description],
    'Environmental benefit': [guide.environmental_benefits],
  };

  return <div className="recognition-guide">
    <div className="flex flex-wrap items-center gap-2">
      <span className="recognition-category" data-category={guide.waste_category}>{categoryNames[guide.waste_category]}</span>
      <span>{guide.material_type}</span>
    </div>
    <select aria-label="Guidance section" value={section} onChange={event => setSection(event.target.value)}>
      {Object.keys(sections).map(name => <option key={name}>{name}</option>)}
    </select>
    <div aria-live="polite">{sections[section].map(text => <p key={text}>{text}</p>)}</div>
  </div>;
}
