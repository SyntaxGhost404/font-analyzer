import { Suspense } from 'react';
import { AnalyzeScreen } from '@/components/analyze/AnalyzeScreen';

export default function AnalyzePage() {
  return (
    <Suspense fallback={null}>
      <AnalyzeScreen />
    </Suspense>
  );
}
