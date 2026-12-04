import type { DetectionResponse } from '../types';

export default function BoundingBoxOverlay({ result }: { result: DetectionResponse }) {
  if (result.detections.length !== 1) return null;
  const { box: [left, top, right, bottom], object_name, confidence, uncertain } = result.detections[0];
  const { width, height } = result;
  const atRight = right >= width / 2;
  const score = Math.round(confidence * 100);

  return <>
    <div className="recognition-box" aria-hidden="true" data-tentative={uncertain}
      style={{
        left: `${100 * left / width}%`, top: `${100 * top / height}%`,
        width: `${100 * (right - left) / width}%`, height: `${100 * (bottom - top) / height}%`,
      }} />
    <div className="recognition-box-label" role="img" aria-label={`${object_name}, ${score}% confidence${uncertain ? ', tentative' : ''}`}
      style={{
        top: `min(${100 * top / height}%, calc(100% - 1.3em - 4px))`,
        ...(atRight ? { right: `${100 * (width - right) / width}%` } : { left: `${100 * left / width}%` }),
        maxWidth: `${100 * (atRight ? right : width - left) / width}%`,
      }}>
      <span>{object_name}{uncertain ? '?' : ''}</span>
      <span>{score}%</span>
    </div>
  </>;
}
