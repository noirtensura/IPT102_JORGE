import { useState } from 'react';
import { categoryNames, type Recommendation } from '../types';
import ChoicePicker from './ChoicePicker';

const quickSections = ['Disposal', 'Recycling', 'Safety'];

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
    <div className="recognition-guide-actions" role="group" aria-label="Guidance section">
      {quickSections.map(name => <button type="button" key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
        {name === 'Recycling' ? 'Recycle' : name}
      </button>)}
      <ChoicePicker title="More guidance" triggerText="More" choices={Object.keys(sections).filter(name => !quickSections.includes(name))
        .map(name => ({ value: name, label: name }))} value={section} onSelect={setSection} />
    </div>
    {!quickSections.includes(section) && <h4>{section}</h4>}
    <div aria-live="polite">{sections[section].map(text => <p key={text}>{text}</p>)}</div>
  </div>;
}
