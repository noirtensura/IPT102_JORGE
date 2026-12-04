import { categoryNames, type Recommendation } from '../types';

export default function RecyclingGuide({ guide }: { guide: Recommendation }) {
  return <div className="recognition-guide grid gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <span className="recognition-category" data-category={guide.waste_category}>{categoryNames[guide.waste_category]}</span>
      <span>{guide.material_type}</span>
    </div>
    <p>{guide.description}</p>
    <dl className="grid gap-3">
      <div><dt>Prepare</dt><dd>{guide.preparation_instructions}</dd></div>
      <div><dt>Dispose</dt><dd>{guide.disposal_method}</dd></div>
      <div><dt>Recycle</dt><dd>{guide.recycling_instructions}</dd></div>
    </dl>
    {guide.upcycling_ideas.length > 0 && <section className="recognition-upcycle">
      <h4>Reuse idea</h4><ul>{guide.upcycling_ideas.map(idea => <li key={idea}>{idea}</li>)}</ul>
    </section>}
    <details>
      <summary>Safety and recyclability</summary>
      <dl className="grid gap-2">
        <div><dt>Safe handling</dt><dd>{guide.safety_precautions}</dd></div>
        <div><dt>Check before recycling</dt><dd>{guide.recyclability_conditions}</dd></div>
        <div><dt>Environmental benefit</dt><dd>{guide.environmental_benefits}</dd></div>
      </dl>
    </details>
  </div>;
}
