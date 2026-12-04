import { categoryNames, type Recommendation } from '../types';

export default function RecyclingGuide({ guide }: { guide: Recommendation }) {
  return <div className="recognition-guide">
    <div className="flex flex-wrap items-center gap-2">
      <span className="recognition-category" data-category={guide.waste_category}>{categoryNames[guide.waste_category]}</span>
      <span>{guide.material_type}</span>
    </div>
    <section>
      <h4>Where it goes</h4>
      <p>{guide.disposal_method}</p>
      <p>{guide.safety_precautions}</p>
    </section>
    <section>
      <h4>How to recycle</h4>
      <p>{guide.preparation_instructions}</p>
      <p>{guide.recycling_instructions}</p>
      <p>{guide.recyclability_conditions}</p>
    </section>
  </div>;
}
