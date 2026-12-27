import { useEffect, useRef } from 'react';
import { sizedArtwork } from '@/lib/artwork';
import { COMPACT_BANDS, SPECTRUM_BANDS, subscribeVisualizer } from '@/playback/visualizer';
import { useUi } from '@/state/ui';

/**
 * Ultra-clean 5-bar real-time spectrum equalizer tucked inside the right edge
 * of the top LCD pill. Uses GPU-only scaleY transforms (zero React re-renders).
 */
export function LcdVisualizer({ compact = false }: { compact?: boolean }) {
  const mode = useUi((s) => s.visualizer);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (mode === 'off') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gain = mode === 'vivid' ? 1.25 : 0.96;

    return subscribeVisualizer((frame) => {
      for (let i = 0; i < COMPACT_BANDS; i++) {
        const el = barRefs.current[i];
        if (!el) continue;
        const level = frame.compact[i] ?? 0;
        const scaled = reduced ? Math.min(1, level * 0.45) : Math.min(1, level * gain);
        const sy = 0.16 + scaled * 0.84;
        el.style.transform = `scaleY(${sy.toFixed(3)})`;
        el.style.opacity = (frame.active ? 0.48 + scaled * 0.52 : 0.24).toFixed(3);
      }
    });
  }, [mode]);

  if (mode === 'off') return null;

  const heightClass = mode === 'vivid' ? (compact ? 'h-[16px]' : 'h-[18px]') : compact ? 'h-[14px]' : 'h-[16px]';

  return (
    <span
      aria-hidden="true"
      className={`ms-2 flex shrink-0 items-end gap-[2px] ${heightClass}`}
      data-lcd-visualizer
    >
      {Array.from({ length: COMPACT_BANDS }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            barRefs.current[i] = el;
          }}
          className="h-full w-[2.5px] origin-bottom rounded-pill bg-key will-change-[transform,opacity]"
          style={{ transform: 'scaleY(0.16)', opacity: 0.24 }}
        />
      ))}
    </span>
  );
}

/**
 * Warm, matte-blurred ambient halo behind the Full-Screen album artwork that
 * subtly blooms on bass kicks without harsh outlines or glassy glare.
 */
export function FullScreenAmbientHalo({
  artworkUrl,
  active,
}: {
  artworkUrl: string | null;
  active: boolean;
}) {
  const mode = useUi((s) => s.visualizer);
  const haloRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = haloRef.current;
    if (!el || !active || mode === 'off') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const baseScale = mode === 'vivid' ? 0.99 : 0.96;
    const scaleRange = reduced ? 0.02 : mode === 'vivid' ? 0.11 : 0.065;
    const baseOpacity = mode === 'vivid' ? 0.34 : 0.26;
    const opacityRange = reduced ? 0.12 : mode === 'vivid' ? 0.42 : 0.26;

    return subscribeVisualizer((frame) => {
      const pulse = Math.min(1, frame.bass * 0.8 + frame.energy * 0.2);
      const s = baseScale + pulse * scaleRange;
      const o = frame.active ? baseOpacity + pulse * opacityRange : 0.22;
      el.style.transform = `translate3d(0, 10px, 0) scale(${s.toFixed(4)})`;
      el.style.opacity = o.toFixed(3);
    });
  }, [active, mode]);

  if (!artworkUrl) return null;

  return (
    <div
      ref={haloRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-1 rounded-[inherit] will-change-[transform,opacity]"
      style={{
        transform: 'translate3d(0, 10px, 0) scale(0.96)',
        opacity: mode === 'off' ? 0.32 : 0.24,
      }}
    >
      <img
        key={`halo-${artworkUrl}`}
        src={sizedArtwork(artworkUrl, 60)}
        alt=""
        referrerPolicy="no-referrer"
        decoding="async"
        draggable={false}
        className="size-full rounded-[inherit] object-cover blur-[32px] saturate-[1.85]"
      />
    </div>
  );
}

/**
 * Minimalist retina-crisp 32-bar spectrum ribbon sitting cleanly beneath the
 * album cover in Full-Screen Player. Fades softly at both edges into the backdrop.
 */
export function FullScreenSpectrum({ active }: { active: boolean }) {
  const mode = useUi((s) => s.visualizer);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active || mode === 'off') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gain = mode === 'vivid' ? 1.24 : 0.94;
    const cssHeight = mode === 'vivid' ? 30 : 22;

    let cssWidth = 0;
    let dpr = 1;
    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      cssWidth = Math.max(120, Math.round(rect.width));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(cssWidth * dpr);
      const targetH = Math.round(cssHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);

    // Symmetrically arrange 32 log bands so sub-bass blooms softly from center outward.
    const draw = (bands: Float32Array, isPlaying: boolean) => {
      if (cssWidth <= 0) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const count = SPECTRUM_BANDS;
      const gap = 4;
      const barWidth = Math.max(2, Math.min(3.5, (cssWidth - gap * (count - 1)) / count));
      const totalW = count * barWidth + (count - 1) * gap;
      const startX = (cssWidth - totalW) * 0.5;
      const midY = cssHeight * 0.5;
      const half = count / 2;

      for (let i = 0; i < count; i++) {
        const distFromCenter = Math.abs(i - (half - 0.5)) / half; // 0 at center, ~1 at edges
        const bandIdx = Math.min(count - 1, Math.floor(distFromCenter * (count * 0.85)));
        const raw = bands[bandIdx] ?? 0;
        const level = reduced ? raw * 0.45 : Math.min(1, raw * gain);
        const edgeFade = 1 - Math.pow(distFromCenter, 2.2) * 0.68;

        const minH = 2.5;
        const maxH = cssHeight - 2;
        const h = minH + level * (maxH - minH) * (0.45 + 0.55 * edgeFade);
        const x = startX + i * (barWidth + gap);
        const y = midY - h * 0.5;
        const r = barWidth * 0.5;

        const alpha = (isPlaying ? 0.28 + level * 0.62 : 0.16) * edgeFade;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, r);
        ctx.fill();
      }
    };

    const unsub = subscribeVisualizer((frame) => {
      draw(frame.bands, frame.active);
    });

    return () => {
      unsub();
      ro.disconnect();
    };
  }, [active, mode]);

  if (mode === 'off') return null;

  const heightClass = mode === 'vivid' ? 'h-[30px]' : 'h-[22px]';

  return (
    <div
      aria-hidden="true"
      className="mt-3.5 flex w-full max-w-[360px] items-center justify-center px-4 select-none"
      data-fs-visualizer
    >
      <canvas ref={canvasRef} className={`w-full ${heightClass}`} />
    </div>
  );
}
