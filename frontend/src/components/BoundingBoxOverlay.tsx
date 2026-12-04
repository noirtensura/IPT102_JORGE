import type { CSSProperties } from 'react';
import type { Frame } from '../types';

export default function BoundingBoxOverlay({ frame, alt }: { frame: Frame; alt: string }) {
  const { result } = frame;
  return <div className="recognition-media" style={{ '--frame-ratio': frame.width / frame.height } as CSSProperties}>
    <img src={frame.url} alt={alt} />
    {result?.detections.map(({ box: [x1, y1, x2, y2], object_name, confidence, uncertain }, index) => (
      <div key={index} aria-hidden="true" className="recognition-box"
        data-tentative={uncertain || frame.stable?.[index] === false}
        data-label-end={x2 / result.width > 0.8}
        style={{
          left: `${100 * x1 / result.width}%`, top: `${100 * y1 / result.height}%`,
          width: `${100 * (x2 - x1) / result.width}%`, height: `${100 * (y2 - y1) / result.height}%`,
        }}><span>{index + 1}. {object_name} {Math.round(confidence * 100)}%</span></div>
    ))}
  </div>;
}
