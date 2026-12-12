/**
 * Script injected into every page before it loads. It:
 *  - counts WebGL contexts the app creates (without creating any itself),
 *  - tracks DOM mutations (for "DOM quiet" readiness),
 *  - optionally draws a visible cursor that follows the real pointer events Playwright sends
 *    (headless browsers have no native cursor in recordings),
 *  - hides selectors such as cookie banners.
 * It is serialized with Function.prototype.toString, so it must not reference outer scope.
 */
export function reelsInitScript(opts: { showCursor: boolean; hideSelectors: string[] }): void {
  const w = window as unknown as Record<string, unknown>;
  w.__reelsWebgl = 0;
  w.__reelsLastMutation = Date.now();
  const orig = HTMLCanvasElement.prototype.getContext;
  // @ts-expect-error - overloads collapse to the implementation signature
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    const ctx = (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    if (ctx && /webgl/i.test(type) && !(this as unknown as { __reelsCounted?: boolean }).__reelsCounted) {
      (this as unknown as { __reelsCounted?: boolean }).__reelsCounted = true;
      w.__reelsWebgl = (w.__reelsWebgl as number) + 1;
    }
    return ctx;
  };
  const start = () => {
    new MutationObserver(() => {
      w.__reelsLastMutation = Date.now();
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    if (opts.hideSelectors.length > 0) {
      const style = document.createElement('style');
      style.textContent = `${opts.hideSelectors.join(',')}{display:none!important;visibility:hidden!important}`;
      document.documentElement.appendChild(style);
    }
    if (!opts.showCursor) return;
    const cursor = document.createElement('div');
    cursor.setAttribute('data-reels-cursor', '');
    cursor.innerHTML =
      '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l15 10.5-6.6 1.2 3.9 7.3-2.9 1.5-3.9-7.3L4 20z" fill="#fff" stroke="#111" stroke-width="1.3"/></svg>';
    Object.assign(cursor.style, { position: 'fixed', left: '-100px', top: '-100px', zIndex: '2147483647', pointerEvents: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.45))', transform: 'translate(-4px,-2px)' });
    const ring = document.createElement('div');
    Object.assign(ring.style, { position: 'fixed', width: '36px', height: '36px', marginLeft: '-18px', marginTop: '-18px', borderRadius: '50%', border: '3px solid rgba(255,255,255,.9)', background: 'rgba(0,0,0,.18)', zIndex: '2147483646', pointerEvents: 'none', opacity: '0', transition: 'none' });
    document.documentElement.appendChild(ring);
    document.documentElement.appendChild(cursor);
    window.addEventListener('mousemove', (e) => {
      cursor.style.left = `${e.clientX}px`;
      cursor.style.top = `${e.clientY}px`;
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
    }, true);
    window.addEventListener('mousedown', () => {
      ring.style.opacity = '1';
      ring.style.transform = 'scale(0.8)';
    }, true);
    window.addEventListener('mouseup', () => {
      ring.style.opacity = '0';
      ring.style.transform = 'scale(1)';
    }, true);
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start);
}
