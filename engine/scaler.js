/**
 * engine/scaler.js
 * Fits the 40 x 24 character grid into the 4:3 picture area (REQ-131).
 *
 * The picture box (#tt-grid-wrapper) is sized by CSS alone: a 4:3 box as tall
 * as the viewport allows (see --tt-pw in style.css). Its size never depends on
 * page content, so changing pages cannot shift the layout (REQ-138).
 *
 * This module only scales #tt-grid into that box:
 *   1. Measure the grid's laid-out size (offsetWidth/offsetHeight, which ignore
 *      transforms). With Bedstead, 40ch x 24 rows is 24em x 24em.
 *   2. Measure the picture box's content area (client size minus padding).
 *   3. Scale X and Y separately so the grid fills the box exactly. On screen a
 *      cell is then 0.8 as wide as it is tall, as on a 4:3 set.
 *
 * Re-runs on window resize, when the picture box resizes, and when fonts load
 * (a fallback font has a different 1ch; the grid still shows 40 columns).
 */

const BASE_FONT_PX = 16;

/**
 * Pure: scale factors that make the natural grid fill the box.
 * @param {{ boxW:number, boxH:number, naturalW:number, naturalH:number }} m
 * @returns {{ sx:number, sy:number } | null}  null when any size is not positive
 */
export function computeScale({ boxW, boxH, naturalW, naturalH }) {
  if (!(boxW > 0 && boxH > 0 && naturalW > 0 && naturalH > 0)) return null;
  return { sx: boxW / naturalW, sy: boxH / naturalH };
}

export function initScaler() {
  const gridEl    = document.getElementById('tt-grid');
  const wrapperEl = document.getElementById('tt-grid-wrapper');
  if (!gridEl || !wrapperEl) return;

  gridEl.style.fontSize = BASE_FONT_PX + 'px';
  gridEl.style.transformOrigin = 'top left';

  let _raf = null;

  function scale() {
    _raf = null;
    const cs = getComputedStyle(wrapperEl);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const s = computeScale({
      boxW: wrapperEl.clientWidth - padX,
      boxH: wrapperEl.clientHeight - padY,
      naturalW: gridEl.offsetWidth,
      naturalH: gridEl.offsetHeight,
    });
    if (!s) return;
    gridEl.style.transform = `scale(${s.sx}, ${s.sy})`;
  }

  function scheduleScale() {
    if (_raf) cancelAnimationFrame(_raf);
    _raf = requestAnimationFrame(scale);
  }

  window.addEventListener('resize', scheduleScale);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(scheduleScale).observe(wrapperEl);
  }
  if (document.fonts) {
    document.fonts.ready.then(scheduleScale);
    document.fonts.addEventListener?.('loadingdone', scheduleScale);
  }
  scheduleScale();
}
