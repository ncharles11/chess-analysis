import type { Classification } from '@/domain';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';

export function ClassificationBadge({
  classification,
  size = 20,
}: {
  classification: Classification;
  size?: number;
}) {
  const style = CLASSIFICATION_STYLES[classification];
  return (
    <span
      role="img"
      aria-label={style.label}
      title={style.label}
      className="inline-flex items-center justify-center rounded-full font-bold leading-none text-white shadow-md ring-1 ring-white/30"
      style={{ backgroundColor: style.color, width: size, height: size, fontSize: size * 0.5 }}
    >
      {style.symbol}
    </span>
  );
}
