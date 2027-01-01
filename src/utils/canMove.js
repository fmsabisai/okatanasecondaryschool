const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Moving 3D parts are for devices and connections that can take them; all others see a picture. */
export function canMove() {
  const line = navigator.connection || {};
  if (calm() || line.saveData || /2g/.test(line.effectiveType || '')) return false;
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}
