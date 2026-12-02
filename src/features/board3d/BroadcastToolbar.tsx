import { useState } from 'react';
import {
  AUTOPLAY_INTERVALS_MS,
  RENDER_QUALITIES,
  useAnalysisActions,
  useAnalysisStore,
  useBroadcastStore,
} from '@/state';
import { CAMERA_PRESETS } from './cameraPresets';
import type { RecorderStatus } from './useClipRecorder';

interface BroadcastToolbarProps {
  readonly fullscreenSupported: boolean;
  readonly isFullscreen: boolean;
  readonly onShowcase: () => void;
  readonly onExitFullscreen: () => void;
  readonly recorder: {
    readonly status: RecorderStatus;
    readonly elapsedMs: number;
    readonly error: string | null;
  };
  readonly onRecord: () => void;
  readonly onRecordAutoplay: () => void;
  readonly onStopRecording: () => void;
}

const chip = (on: boolean) =>
  `rounded-md px-2 py-1 ${on ? 'bg-white/20 text-white' : 'text-ink-300 hover:bg-white/10'}`;

const seconds = (ms: number) => `${Math.floor(ms / 1000)}s`;

/** Camera presets, render quality, broadcast options, showcase (fullscreen) and clip export. */
export function BroadcastToolbar(props: BroadcastToolbarProps) {
  const presetId = useAnalysisStore((s) => s.cameraPreset);
  const { setCameraPreset } = useAnalysisActions();
  const { quality, autoCamera, hud, autoplay, autoplayIntervalMs } = useBroadcastStore();
  const { setQuality, setAutoCamera, setHud, setAutoplayInterval } = useBroadcastStore(
    (s) => s.actions,
  );
  const recording = props.recorder.status === 'recording';
  // Folded by default so the controls do not hide the board; a running recording keeps Stop visible.
  const [expanded, setExpanded] = useState(false);
  const showOptions = expanded || recording;

  return (
    <div className="absolute inset-x-2 bottom-2 flex flex-col items-start gap-1 text-[11px]">
      <div className="glass-hud flex flex-wrap gap-1 p-1" role="group" aria-label="Camera">
        {CAMERA_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={presetId === p.id}
            onClick={() => {
              setCameraPreset(p.id);
            }}
            className={chip(presetId === p.id)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={autoCamera}
          onClick={() => {
            setAutoCamera(!autoCamera);
          }}
          className={chip(autoCamera)}
          title="Cut to a close shot on brilliant, critical and losing moves, and on checkmate"
        >
          Auto camera
        </button>
        <button
          type="button"
          aria-expanded={showOptions}
          onClick={() => {
            setExpanded(!expanded);
          }}
          className={chip(showOptions)}
        >
          {showOptions ? 'Options ▴' : 'Options ▾'}
        </button>
      </div>
      {showOptions && (
        <div
          className="glass-hud flex flex-wrap items-center gap-1 p-1"
          role="group"
          aria-label="Broadcast"
        >
          <label className="flex items-center gap-1 px-1 text-ink-300">
            Quality
            <select
              value={quality}
              onChange={(e) => {
                const value = RENDER_QUALITIES.find((q) => q === e.target.value);
                if (value) setQuality(value);
              }}
              className="rounded bg-black/40 px-1 py-0.5 text-ink-100"
            >
              {RENDER_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 px-1 text-ink-300">
            Speed
            <select
              value={autoplayIntervalMs}
              onChange={(e) => {
                setAutoplayInterval(Number(e.target.value));
              }}
              className="rounded bg-black/40 px-1 py-0.5 text-ink-100"
              aria-label="Autoplay speed"
            >
              {AUTOPLAY_INTERVALS_MS.map((ms) => (
                <option key={ms} value={ms}>
                  {(ms / 1000).toFixed(1)} s/move
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-pressed={hud}
            onClick={() => {
              setHud(!hud);
            }}
            className={chip(hud)}
          >
            HUD
          </button>
          {props.fullscreenSupported &&
            (props.isFullscreen ? (
              <button type="button" onClick={props.onExitFullscreen} className={chip(true)}>
                Exit showcase
              </button>
            ) : (
              <button
                type="button"
                onClick={props.onShowcase}
                className={chip(false)}
                title="Fullscreen with autoplay and the HUD"
              >
                Showcase
              </button>
            ))}
          {props.recorder.status !== 'unsupported' &&
            (recording ? (
              <button
                type="button"
                onClick={props.onStopRecording}
                className="flex items-center gap-1 rounded-md bg-[#ca3431]/80 px-2 py-1 text-white"
              >
                <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-white" />
                Stop · {seconds(props.recorder.elapsedMs)}
              </button>
            ) : (
              <>
                <button type="button" onClick={props.onRecord} className={chip(false)}>
                  ● Record clip
                </button>
                <button
                  type="button"
                  onClick={props.onRecordAutoplay}
                  className={chip(false)}
                  disabled={autoplay}
                  title="Rewind, play the whole game and save the clip"
                >
                  Record autoplay
                </button>
              </>
            ))}
          {props.recorder.error && (
            <span className="px-1 text-[#ff6b6b]">{props.recorder.error}</span>
          )}
        </div>
      )}
    </div>
  );
}
