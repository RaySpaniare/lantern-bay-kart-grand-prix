// Keyboard and touch input. Arrows/WASD drive, Shift drifts, Space/E fires the
// held item, Enter starts and restarts, M mutes.

export function makeInput(onAction) {
  const input = { left: false, right: false, up: false, down: false, drift: false };
  const keys = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ShiftLeft: 'drift', ShiftRight: 'drift',
  };
  window.addEventListener('keydown', (e) => {
    if (keys[e.code]) { input[keys[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space' || e.code === 'KeyE') { onAction('item'); e.preventDefault(); }
    if (e.code === 'Enter') onAction('confirm');
    if (e.code === 'KeyM') onAction('mute');
    if (e.code === 'KeyR') onAction('restart');
  });
  window.addEventListener('keyup', (e) => {
    if (keys[e.code]) input[keys[e.code]] = false;
  });

  // Touch halves: left/right thirds steer, top accelerates, tap centre uses item.
  const canvas = document.getElementById('game');
  const setTouch = (e) => {
    input.left = input.right = input.up = false;
    for (const t of e.touches) {
      const fx = t.clientX / window.innerWidth;
      const fy = t.clientY / window.innerHeight;
      if (fy < 0.45) input.up = true;
      else if (fx < 0.38) input.left = true;
      else if (fx > 0.62) input.right = true;
      else input.up = true;
    }
  };
  canvas.addEventListener('touchstart', (e) => { setTouch(e); onAction('confirm'); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { setTouch(e); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchend', (e) => { setTouch(e); e.preventDefault(); }, { passive: false });
  return input;
}
