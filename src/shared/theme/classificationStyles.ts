import type { Classification } from '@/domain';

export interface ClassificationStyle {
  readonly label: string;
  /** Short glyph rendered on badges (Theory/Best/Excellent/Okay use icons in the UI). */
  readonly symbol: string;
  /** §2.2 hex color — the single source of truth for board, list, graph and table. */
  readonly color: string;
  readonly icon:
    | 'brilliant'
    | 'critical'
    | 'star'
    | 'thumbs-up'
    | 'check'
    | 'inaccuracy'
    | 'mistake'
    | 'blunder'
    | 'book';
}

/** Exhaustive by construction: adding a Classification without a style fails to compile. */
export const CLASSIFICATION_STYLES: Readonly<Record<Classification, ClassificationStyle>> = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: '#1BACA6', icon: 'brilliant' },
  critical: { label: 'Critical', symbol: '!', color: '#5C8BB0', icon: 'critical' },
  best: { label: 'Best', symbol: '★', color: '#81B64C', icon: 'star' },
  excellent: { label: 'Excellent', symbol: '👍', color: '#96BC4B', icon: 'thumbs-up' },
  okay: { label: 'Okay', symbol: '✓', color: '#8CA274', icon: 'check' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#F0C15C', icon: 'inaccuracy' },
  mistake: { label: 'Mistake', symbol: '?', color: '#E6912C', icon: 'mistake' },
  blunder: { label: 'Blunder', symbol: '??', color: '#CA3431', icon: 'blunder' },
  theory: { label: 'Theory', symbol: '📖', color: '#A88865', icon: 'book' },
};
