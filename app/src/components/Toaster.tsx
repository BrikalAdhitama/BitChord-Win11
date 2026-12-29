import { createPortal } from 'react-dom';
import { useToast } from '@/state/toast';
import { useUi } from '@/state/ui';

/** Mounted once in AppShell: the current toast, above the player and any menu. */
export function Toaster() {
  const current = useToast((s) => s.current);
  const dismiss = useToast((s) => s.dismiss);
  const glassy = useUi((s) => s.fullScreenTheme === 'glassy');
  if (!current) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[96px] z-(--z-modal) flex justify-center px-4">
      <div
        key={current.id}
        role="status"
        aria-live="polite"
        className={
          glassy
            ? 'pointer-events-auto flex max-w-[min(480px,100%)] animate-zoom items-center gap-3 rounded-pill border border-white/20 bg-[rgba(24,24,30,0.68)] py-2.5 ps-5 pe-5 type-callout-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_14px_40px_rgba(0,0,0,0.45)] has-[button]:py-1.5 has-[button]:pe-1.5 [backdrop-filter:blur(24px)_saturate(180%)]'
            : 'pointer-events-auto flex max-w-[min(480px,100%)] animate-zoom items-center gap-3 rounded-pill border border-white/10 bg-[#1f1f24] py-2.5 ps-5 pe-5 type-callout-medium text-white shadow-glass has-[button]:py-1.5 has-[button]:pe-1.5'
        }
      >
        <span className="min-w-0 truncate">{current.message}</span>
        {current.action ? (
          <button
            className="shrink-0 rounded-pill bg-white/14 px-3.5 py-1.5 type-callout-emphasized text-white hover:bg-white/22"
            onClick={() => {
              current.action!.run();
              dismiss();
            }}
          >
            {current.action.label}
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
