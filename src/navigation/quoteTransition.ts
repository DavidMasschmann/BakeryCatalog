import { Dimensions, Platform } from 'react-native';

export const QUOTE_DESKTOP_WIDTH = 768;
export const QUOTE_SURFACE_ID = 'quote-transition-surface';

let closingAnimation: Animation | undefined;

function webMotionEnabled(): boolean {
  return Platform.OS === 'web' && typeof document !== 'undefined' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function offscreenTransform(): string {
  return Dimensions.get('window').width >= QUOTE_DESKTOP_WIDTH
    ? 'translateX(100%)' : 'translateY(100%)';
}

/** Animate the navigator's entire screen, including its existing header. */
function routeScreen(surface: HTMLElement): HTMLElement {
  // Expo Router's web stack places each screen in an absolutely positioned
  // container. The active one can omit aria-hidden entirely.
  let element = surface.parentElement;
  while (element) {
    const style = getComputedStyle(element);
    if (style.position === 'absolute' && style.top === '0px' && style.bottom === '0px') return element;
    element = element.parentElement;
  }
  return surface;
}

export function animateQuoteEntrance(surface: HTMLElement | null): () => void {
  if (!surface || !webMotionEnabled()) return () => {};
  const screen = routeScreen(surface);
  if (typeof screen.animate !== 'function') return () => {};

  const animation = screen.animate(
    [{ transform: offscreenTransform() }, { transform: 'translate(0, 0)' }],
    { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' },
  );
  void animation.finished.then(() => animation.cancel(), () => undefined);
  return () => animation.cancel();
}

export function navigateWithQuoteTransition(direction: 'open' | 'close', navigate: () => void) {
  if (direction === 'open' || !webMotionEnabled()) {
    navigate();
    return;
  }
  if (closingAnimation) return;

  const surfaces = document.querySelectorAll<HTMLElement>(`[data-testid="${QUOTE_SURFACE_ID}"]`);
  const surface = Array.from(surfaces).reverse().find((element) => element.getClientRects().length > 0 &&
    routeScreen(element).getAttribute('aria-hidden') !== 'true');
  if (!surface) {
    navigate();
    return;
  }
  const screen = routeScreen(surface);
  if (typeof screen.animate !== 'function') {
    navigate();
    return;
  }

  // Starting from the current transform also supports closing while the
  // opening animation is still running.
  const animation = screen.animate(
    [{ transform: getComputedStyle(screen).transform }, { transform: offscreenTransform() }],
    { duration: 280, easing: 'ease-in', fill: 'forwards' },
  );
  closingAnimation = animation;
  void animation.finished.then(() => {
    closingAnimation = undefined;
    if (!screen.isConnected || screen.getAttribute('aria-hidden') === 'true' || !screen.getClientRects().length) {
      animation.cancel();
      return;
    }
    navigate();
    // Retain the final frame until the router hides the outgoing screen.
    requestAnimationFrame(() => requestAnimationFrame(() => animation.cancel()));
  }, () => { closingAnimation = undefined; });
}
