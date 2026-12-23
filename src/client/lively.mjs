// Small movements that answer a tap. Nothing here moves with less motion, and nothing depends on it.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const lively = () => !calm.matches && document.documentElement.dataset.motion !== 'less';

/** Makes something grow for a moment and settle back. */
export function pop(one, size = 1.4) {
  if (!lively()) return;
  one.animate({ scale: [1, size, 0.9, 1] }, { duration: 380, easing: 'ease-out' });
}

/** Throws crumbs out of something. They lie over the page, take no taps and clean up after themselves. */
export function crumbs(from, count) {
  if (!lively()) return;
  const { left, top, width, height } = from.getBoundingClientRect();
  const plate = document.createElement('div');
  plate.className = 'crumbs';
  plate.ariaHidden = 'true';
  const flights = Array.from({ length: count }, (_, at) => {
    const crumb = document.createElement('i');
    crumb.style.left = `${left + width / 2}px`;
    crumb.style.top = `${top + height / 2}px`;
    plate.append(crumb);
    return [crumb, (at / count) * 2 * Math.PI + Math.random(), (0.6 + Math.random() * 0.6) * (24 + count * 4)];
  });
  document.body.append(plate);
  const landed = flights.map(([crumb, angle, far]) => {
    const x = Math.cos(angle) * far;
    const y = Math.sin(angle) * far;
    const turn = `${Math.round(Math.random() * 360)}deg`;
    // Up and out first, then down as they fade.
    return crumb.animate(
      [
        { translate: '0 0', rotate: '0deg', opacity: 1 },
        { translate: `${x}px ${y - 10}px`, rotate: turn, opacity: 1, offset: 0.55, easing: 'ease-in' },
        { translate: `${x * 1.15}px ${y + 30}px`, rotate: turn, opacity: 0 },
      ],
      { duration: 550 + count * 15, easing: 'ease-out', fill: 'forwards' },
    ).finished;
  });
  Promise.allSettled(landed).then(() => plate.remove());
}
