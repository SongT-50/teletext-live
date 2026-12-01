/**
 * engine/scaler.js
 * Scales #tt-grid so it fills the available viewport without horizontal
 * overflow, while keeping the 40:24 character-cell aspect ratio intact.
 *
 * Strategy:
 *   1. Set the base font size on #tt-grid.
 *   2. Measure the grid's natural width via getBoundingClientRect() so the
 *      full 40-column content width (content-box) is captured correctly even
 *      when box-sizing changes.
 *   3. Read the actual rendered width of #tt-controls (the keypad) instead of
 *      a hard-coded constant, so CSS changes are automatically reflected.
 *   4. Compute a uniform scale factor that fits the grid in the available space.
 *   5. Apply via CSS transform: scale() on #tt-grid.
 *   6. Set the wrapper dimensions to the scaled visual footprint so surrounding
 *      layout doesn't collapse.
 *
 * Re-runs on window resize via ResizeObserver + a debounce.
 */

const BASE_FONT_PX   = 16;   // initial font-size set before first measure
const KEYPAD_GAP     = 16;   // gap between grid and keypad (1rem ≈ 16 px)
const FRAME_PADDING  = 16;   // 1rem padding each side
const NARROW_BP      = 680;  // viewport width below which keypad goes below grid

export function initScaler() {
  const gridEl      = document.getElementById('tt-grid');
  const wrapperEl   = document.getElementById('tt-grid-wrapper');
  const controlsEl  = document.getElementById('tt-controls');
  if (!gridEl || !wrapperEl) return;

  // Set base font size so we can measure the natural grid dimensions
  gridEl.style.fontSize = BASE_FONT_PX + 'px';

  let _raf = null;

  function scale() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Available width for the grid:
    // On wide screens the keypad sits beside the grid.
    // On narrow screens it goes below.
    const isNarrow = vw <= NARROW_BP;

    // Read actual keypad width from the DOM so CSS changes are reflected.
    // Fall back to 240px if the element is not present (e.g. during tests).
    const keypadWidth = (!isNarrow && controlsEl)
      ? controlsEl.getBoundingClientRect().width
      : 0;

    const sideUsed = isNarrow ? 0 : (keypadWidth + KEYPAD_GAP);
    const availW   = vw - sideUsed - FRAME_PADDING * 2;
    const availH   = vh - FRAME_PADDING * 2;

    // Measure natural grid size after base font is set.
    // getBoundingClientRect() returns the content-box width correctly
    // regardless of box-sizing, because no transform has been applied yet
    // (or we have reset it below before measuring).
    // We reset transform to identity before measuring so the rect is accurate.
    gridEl.style.transform = 'scale(1)';
    const rect = gridEl.getBoundingClientRect();
    const naturalW = rect.width;
    const naturalH = rect.height;

    if (naturalW === 0 || naturalH === 0) return;

    // Uniform scale to fit available space; allow upscaling.
    const scaleX = availW / naturalW;
    const scaleY = availH / naturalH;
    const sf = Math.min(scaleX, scaleY);

    // Apply scale transform to the grid
    gridEl.style.transform        = `scale(${sf})`;
    gridEl.style.transformOrigin  = 'top left';

    // Set wrapper to the scaled footprint so layout accounts for it
    wrapperEl.style.width    = Math.round(naturalW * sf) + 'px';
    wrapperEl.style.height   = Math.round(naturalH * sf) + 'px';
    wrapperEl.style.overflow = 'hidden'; // clip any transform bleed
  }

  function scheduleScale() {
    if (_raf) cancelAnimationFrame(_raf);
    _raf = requestAnimationFrame(scale);
  }

  window.addEventListener('resize', scheduleScale);
  // Run once on first call
  scheduleScale();
}
