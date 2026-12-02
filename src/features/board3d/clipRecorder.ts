/** Clip export (§2.5): records a canvas with MediaRecorder; MP4 when the browser can, else WebM. */

/** Most preferred first. Safari records MP4 only; Chrome/Firefox record WebM (Chrome 126+ MP4 too). */
const CANDIDATE_MIME_TYPES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

export interface RecordingFormat {
  readonly mimeType: string;
  readonly extension: 'mp4' | 'webm';
}

export function pickRecordingFormat(
  isTypeSupported: (type: string) => boolean,
): RecordingFormat | null {
  const mimeType = CANDIDATE_MIME_TYPES.find((type) => isTypeSupported(type));
  if (!mimeType) return null;
  return { mimeType, extension: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm' };
}

/** True when this browser can record a canvas at all. */
export const canRecordCanvas = (): boolean =>
  typeof MediaRecorder !== 'undefined' &&
  typeof HTMLCanvasElement !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype;

/** "chess-clip-2026-12-02T17-30-05.webm" */
export const clipFileName = (date: Date, extension: string): string =>
  `chess-clip-${date.toISOString().slice(0, 19).replaceAll(':', '-')}.${extension}`;
