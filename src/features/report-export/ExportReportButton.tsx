import { useState } from 'react';
import { useAnalysisStore } from '@/state';
import { downloadBlob } from '@/shared/lib/downloadBlob';
import { REPORT_HEIGHT, REPORT_WIDTH, buildReportCardModel, drawReportCard } from './reportCard';

/** Device-pixel scale of the exported PNG: 2× stays crisp on high-density screens. */
const EXPORT_SCALE = 2;

/** §5 item 2: exports the summary card (accuracies, 9 categories, curve, opening) as a PNG. */
export function ExportReportButton() {
  const game = useAnalysisStore((s) => s.game);
  const analysis = useAnalysisStore((s) => s.analysis);
  const opening = useAnalysisStore((s) => s.opening);
  const [error, setError] = useState<string | null>(null);

  if (!game || !analysis) return null;

  const exportPng = async () => {
    setError(null);
    try {
      await document.fonts.ready; // the card uses the page fonts
      const canvas = document.createElement('canvas');
      canvas.width = REPORT_WIDTH * EXPORT_SCALE;
      canvas.height = REPORT_HEIGHT * EXPORT_SCALE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available in this browser');
      ctx.scale(EXPORT_SCALE, EXPORT_SCALE);
      const model = buildReportCardModel(game, analysis, opening);
      drawReportCard(ctx, model);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png');
      });
      if (!blob) throw new Error('The image could not be encoded');
      downloadBlob(blob, model.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        className="btn-ghost ring-1 ring-white/10"
        onClick={() => void exportPng()}
      >
        Export image
      </button>
      {error && (
        <p role="alert" className="text-xs text-classification-blunder">
          {error}
        </p>
      )}
    </div>
  );
}
