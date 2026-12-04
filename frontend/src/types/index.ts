export type WasteCategory = 'recyclable' | 'biodegradable' | 'residual' | 'special' | 'unknown';
export type Box = [number, number, number, number];

export interface Recommendation {
  object_name: string;
  material_type: string;
  waste_category: WasteCategory;
  description: string;
  preparation_instructions: string;
  disposal_method: string;
  recycling_instructions: string;
  upcycling_ideas: string[];
  safety_precautions: string;
  environmental_benefits: string;
  recyclability_conditions: string;
}

export interface Detection {
  label: string;
  object_name: string;
  class_id: number;
  confidence: number;
  confidence_source?: 'detector' | 'visual_check';
  box: Box;
  uncertain: boolean;
  material_type: string;
  waste_category: WasteCategory;
  recommendation: Recommendation;
}

export interface DetectionResponse {
  width: number;
  height: number;
  inference_ms: number;
  threshold: number;
  warnings: string[];
  detections: Detection[];
  status: 'detected' | 'uncertain' | 'no_detection';
}

export interface Frame {
  url: string;
  width: number;
  height: number;
  result?: DetectionResponse;
  stable?: boolean[];
}

export interface Catalog {
  classes: (Recommendation & { label: string; class_id: number })[];
  manual: (Recommendation & { label: string })[];
  unsupported: string[];
}

export const categoryNames: Record<WasteCategory, string> = {
  recyclable: 'Recyclable where accepted',
  biodegradable: 'Biodegradable',
  residual: 'Residual',
  special: 'Special or hazardous waste',
  unknown: 'Needs confirmation',
};
