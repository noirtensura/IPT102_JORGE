import { useState } from 'react';
import type { DetectionResponse, Recommendation } from '../types';

export type ReviewedItems = Partial<Record<number, Recommendation>>;

export default function useDetectionReview(result?: DetectionResponse) {
  const [review, setReview] = useState<{ result: DetectionResponse; items: ReviewedItems }>();
  const reviewedItems = review?.result === result ? review?.items : undefined;

  function confirmItem(index: number, guide: Recommendation) {
    if (!result) return;
    setReview(current => ({
      result,
      items: { ...(current?.result === result ? current.items : {}), [index]: guide },
    }));
  }

  return { reviewedItems, confirmItem };
}
