import { useEffect, useRef, useState, type ReactNode } from 'react';
import type useDetectionReview from '../hooks/useDetectionReview';
import type { Catalog, DetectionResponse } from '../types';
import DetectionResult from './DetectionResult';

export default function ScannerWorkspace({ result, catalog, review, children }: {
  result?: DetectionResponse;
  catalog?: Catalog;
  review: ReturnType<typeof useDetectionReview>;
  children: ReactNode;
}) {
  const [previewOf, setPreviewOf] = useState<DetectionResponse>();
  const showResults = !!result && previewOf !== result;
  const resultsPane = useRef<HTMLElement>(null);

  useEffect(() => {
    if (showResults && matchMedia('(max-width: 719px)').matches) {
      resultsPane.current?.focus({ preventScroll: true });
    }
  }, [showResults]);

  return <div className="recognition-workspace" data-results={!!result} data-pane={showResults ? 'results' : 'preview'}>
    <div className="recognition-input" id="recognition-preview-pane">{children}</div>
    {result && <>
      <section className="recognition-results" id="recognition-results-pane" aria-label="Scan results" tabIndex={-1} ref={resultsPane}>
        <DetectionResult result={result} catalog={catalog} {...review} />
      </section>
      <button className="button secondary recognition-pane-switch" type="button"
        aria-controls={showResults ? 'recognition-preview-pane' : 'recognition-results-pane'}
        onClick={() => setPreviewOf(showResults ? result : undefined)}>
        {showResults ? 'View preview' : 'View results'}
      </button>
    </>}
  </div>;
}
