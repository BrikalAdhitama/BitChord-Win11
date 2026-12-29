import { RotateCcw, SlidersVertical, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  clampEqDb,
  computeEqCurve,
  EQ_BANDS,
  EQ_LABELS,
  EQ_MAX_DB,
  EQ_MIN_DB,
  EQ_PRESETS,
  useEqualizer,
} from '@/playback/equalizer';
import { ensureVisualizerAnalyser, usePlayer } from '@/state/player';

function formatDb(v: number): string {
  if (Math.abs(v) < 0.05) return '0';
  return `${v > 0 ? '+' : ''}${Number.isInteger(v) ? v : v.toFixed(1)}`;
}

/** Live SVG frequency-response curve rendered cleanly inside the matte EQ card. */
function EqCurveSvg({ gains, preampDb, enabled }: { gains: readonly number[]; preampDb: number; enabled: boolean }) {
  const { linePath, areaPath } = useMemo(() => {
    const w = 520;
    const h = 88;
    const padX = 8;
    const padY = 10;
    const points = computeEqCurve(gains, preampDb, enabled, 72);
    const coords = points.map((db, i) => {
      const x = padX + (i / (points.length - 1)) * (w - padX * 2);
      const norm = (db - EQ_MIN_DB) / (EQ_MAX_DB - EQ_MIN_DB); // 0..1
      const y = padY + (1 - Math.max(0, Math.min(1, norm))) * (h - padY * 2);
      return [x, y] as const;
    });
    const line = coords
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');
    const midY = h * 0.5;
    const area = `${line} L${(w - padX).toFixed(1)},${midY.toFixed(1)} L${padX.toFixed(1)},${midY.toFixed(1)} Z`;
    return { linePath: line, areaPath: area };
  }, [gains, preampDb, enabled]);

  return (
    <div className="bc-glass-card relative overflow-hidden rounded-[8px] border border-[var(--win-stroke,var(--labelDivider))] bg-quinary px-2 py-1.5">
      <svg viewBox="0 0 520 88" className="h-[78px] w-full" aria-hidden="true">
        <defs>
          <linearGradient id="bc-eq-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--keyColor)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--keyColor)" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        {/* Subtle horizontal reference gridlines (+6 dB, 0 dB, -6 dB) */}
        <line x1="8" y1="27" x2="512" y2="27" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 4" />
        <line x1="8" y1="44" x2="512" y2="44" stroke="currentColor" strokeOpacity="0.18" />
        <line x1="8" y1="61" x2="512" y2="61" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 4" />
        <path d={areaPath} fill="url(#bc-eq-fill)" className="transition-opacity duration-200" opacity={enabled ? 1 : 0.2} />
        <path
          d={linePath}
          fill="none"
          stroke="var(--keyColor)"
          strokeWidth={enabled ? '2.25' : '1.5'}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={enabled ? 1 : 0.35}
        />
      </svg>
      <div className="pointer-events-none absolute top-1.5 right-2.5 flex flex-col justify-between text-right type-[500_9px/11px] tabular-nums text-tertiary bottom-1.5">
        <span>+12 dB</span>
        <span>0 dB</span>
        <span>-12 dB</span>
      </div>
    </div>
  );
}

/** Vertical band fader supporting drag, mouse wheel, keyboard, and double-click to snap to 0 dB. */
function BandFader({
  label,
  value,
  disabled,
  highlight = false,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  disabled: boolean;
  highlight?: boolean;
  onChange: (db: number) => void;
  onReset: () => void;
}) {
  const pct = ((value - EQ_MIN_DB) / (EQ_MAX_DB - EQ_MIN_DB)) * 100;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const latestRef = useRef({ value, disabled, onChange });
  latestRef.current = { value, disabled, onChange };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const cur = latestRef.current;
      if (cur.disabled || e.deltaY === 0) return;
      const step = e.deltaY < 0 ? 0.5 : -0.5;
      const next = clampEqDb(cur.value + step);
      if (next === cur.value) return;
      e.preventDefault();
      cur.onChange(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <span
        className={`h-4 type-[600_10px/14px] tabular-nums ${
          disabled ? 'text-tertiary' : Math.abs(value) >= 0.5 ? 'text-key' : 'text-secondary'
        }`}
      >
        {formatDb(value)}
      </span>
      <div
        ref={wrapRef}
        className="relative flex h-[126px] w-7 items-center justify-center"
        title="Drag, scroll, or double-click to reset to 0 dB"
        onDoubleClick={() => {
          if (!disabled) onReset();
        }}
      >
        {/* Theme-aware vertical rail */}
        <div className="pointer-events-none relative h-[116px] w-[4px] overflow-hidden rounded-full bg-quaternary">
          <div
            className="absolute inset-x-0 bottom-0 rounded-full bg-key transition-[opacity] duration-150"
            style={{ height: `${pct}%`, opacity: disabled ? 0.3 : highlight ? 0.85 : 0.95 }}
          />
        </div>
        {/* Zero-line tick */}
        <span className="pointer-events-none absolute top-1/2 left-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-tertiary/45" />
        {/* Native range rotated vertically for buttery pointer & keyboard drag */}
        <input
          type="range"
          min={EQ_MIN_DB}
          max={EQ_MAX_DB}
          step={0.5}
          value={value}
          disabled={disabled}
          aria-label={`${label} Hz equalizer gain`}
          onChange={(e) => onChange(Number(e.currentTarget.value))}
          className="absolute h-7 w-[116px] -rotate-90 cursor-pointer appearance-none border-0 bg-transparent p-0 outline-none disabled:cursor-not-allowed [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-black/25 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgba(0,0,0,0.45)] [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-110"
        />
      </div>
      <span className={`type-[600_10px/13px] tracking-[0.01em] ${highlight ? 'text-primary' : 'text-secondary'}`}>
        {label}
      </span>
    </div>
  );
}

/** Full 10-Band Parametric Equalizer panel (usable in Settings → Playback or in the quick PlayerBar dialog). */
export function EqualizerPanel({ compact = false }: { compact?: boolean }) {
  const enabled = useEqualizer((s) => s.enabled);
  const preampDb = useEqualizer((s) => s.preampDb);
  const gains = useEqualizer((s) => s.gains);
  const preset = useEqualizer((s) => s.preset);
  const { setEnabled, setPreamp, setBand, applyPreset, reset } = useEqualizer.getState();
  const playing = usePlayer((s) => s.status === 'playing');

  // If the user turns EQ on mid-song, mount the Web Audio graph immediately so changes apply live.
  useEffect(() => {
    if (enabled && playing) void ensureVisualizerAnalyser();
  }, [enabled, playing]);

  return (
    <div className={compact ? 'flex flex-col gap-3' : 'flex flex-col gap-3.5 px-4 py-3.5'}>
      {/* Header: Enable switch + Reset */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-[7px] bg-quinary text-key" aria-hidden="true">
            <SlidersVertical size={15} />
          </span>
          <div className="flex flex-col">
            <span className="type-body-emphasized text-primary">10-Band Equalizer</span>
            <span className="type-footnote text-secondary">
              {enabled ? 'Active on Web Audio output · Scroll or double-click a slider' : 'Bypassed — switch on or pick a preset'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-quinary px-2.5 type-callout-medium text-secondary transition-colors hover:bg-quaternary hover:text-primary"
            title="Reset all bands to 0 dB"
          >
            <RotateCcw size={12} />
            <span>Flat</span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Enable 10-Band Equalizer"
            onClick={() => setEnabled(!enabled)}
            className={`relative h-[24px] w-[42px] rounded-pill transition-colors duration-150 ${
              enabled ? 'bg-key' : 'bg-quaternary'
            }`}
          >
            <span
              className={`block size-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-transform duration-150 ${
                enabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Preset chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Equalizer presets">
        {EQ_PRESETS.map((p) => {
          const active = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => applyPreset(p.id)}
              className={`rounded-pill px-2.5 py-1 type-callout-medium transition-colors ${
                active
                  ? 'bg-key text-[var(--button-pill-color,#fff)]'
                  : 'bg-quinary text-secondary hover:bg-quaternary hover:text-primary'
              }`}
            >
              {p.label}
            </button>
          );
        })}
        {preset === 'custom' && (
          <span className="rounded-pill border border-key/40 bg-key/15 px-2.5 py-1 type-callout-medium text-key">
            Custom
          </span>
        )}
      </div>

      {/* Live frequency response curve */}
      <EqCurveSvg gains={gains} preampDb={preampDb} enabled={enabled} />

      {/* Preamp + 10 ISO band sliders */}
      <div className="grid grid-cols-[minmax(0,1fr)_1px_repeat(10,minmax(0,1fr))] items-center gap-x-1 pt-1">
        <BandFader
          label="Pre"
          value={preampDb}
          disabled={!enabled}
          highlight
          onChange={setPreamp}
          onReset={() => setPreamp(0)}
        />
        <span className="h-[116px] w-px bg-divider" aria-hidden="true" />
        {EQ_BANDS.map((freq, idx) => (
          <BandFader
            key={freq}
            label={EQ_LABELS[idx]!}
            value={gains[idx] ?? 0}
            disabled={!enabled}
            onChange={(db) => setBand(idx, db)}
            onReset={() => setBand(idx, 0)}
          />
        ))}
      </div>
    </div>
  );
}

/** Quick matte modal launched from the top PlayerBar EQ button. */
export function EqualizerDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="bc-glass-scrim fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="10-Band Equalizer"
        className="bc-glass-dialog relative flex w-[min(640px,calc(100vw-32px))] animate-zoom flex-col gap-3 rounded-[14px] border border-[var(--win-stroke,rgba(255,255,255,0.1))] bg-[var(--win-panel-bg,var(--pageBG))] p-5 shadow-glass"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close equalizer"
          className="absolute top-3.5 right-3.5 grid size-7 place-items-center rounded-[7px] text-secondary transition-colors hover:bg-quinary hover:text-primary"
        >
          <X size={15} />
        </button>
        <div className="pr-8">
          <EqualizerPanel compact />
        </div>
      </div>
    </div>,
    document.body,
  );
}
