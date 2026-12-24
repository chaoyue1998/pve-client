// Feed browser mouse events to noVNC so it handles scaling and RFB button masks.
export function trackpad(canvas) {
  const marker = document.createElement('div');
  marker.style.cssText = 'position:fixed;z-index:65536;pointer-events:none;width:16px;height:16px;' +
    'border:2px solid #ff974e;border-radius:50%;box-shadow:0 0 0 1px #111;transform:translate(-50%,-50%)';
  document.body.appendChild(marker);
  let x = 0.5, y = 0.5;
  let gesture, hold;
  let dragging = false;

  function point() {
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + x * Math.max(0, rect.width - 1);
    const clientY = rect.top + y * Math.max(0, rect.height - 1);
    marker.style.left = clientX + 'px';
    marker.style.top = clientY + 'px';
    return { clientX, clientY };
  }

  function mouse(type, buttons, button = 0) {
    // noVNC captures the release on window. Sending it straight to the canvas
    // leaves the capture overlay blocking the next direct touch.
    const target = type === 'mouseup' ? window : canvas;
    target.dispatchEvent(new MouseEvent(type, { ...point(), buttons, button, bubbles: true, cancelable: true }));
  }

  function click(right = false) {
    mouse('mousedown', right ? 2 : 1, right ? 2 : 0);
    mouse('mouseup', 0, right ? 2 : 0);
  }

  function cancel() {
    clearTimeout(hold);
    if (dragging) mouse('mouseup', 0);
    dragging = false;
    gesture = undefined;
  }

  function touch(event) {
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    const touches = event.touches;
    if (event.type === 'touchcancel' || touches.length > 2) return cancel();
    if (event.type === 'touchend') {
      if (gesture && !gesture.moved && !dragging) click(gesture.two);
      return cancel();
    }
    const two = touches.length === 2;
    const px = two ? (touches[0].clientX + touches[1].clientX) / 2 : touches[0].clientX;
    const py = two ? (touches[0].clientY + touches[1].clientY) / 2 : touches[0].clientY;
    if (event.type === 'touchstart') {
      cancel();
      gesture = { px, py, two, moved: false, wheel: 0 };
      if (!two) hold = setTimeout(() => {
        dragging = true;
        mouse('mousedown', 1);
      }, 400);
      return;
    }
    if (!gesture || gesture.two !== two) return;
    const dx = px - gesture.px, dy = py - gesture.py;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    clearTimeout(hold);
    gesture.moved = true;
    gesture.px = px;
    gesture.py = py;
    if (two) {
      gesture.wheel -= dy;
      while (Math.abs(gesture.wheel) >= 32) {
        const direction = Math.sign(gesture.wheel);
        canvas.dispatchEvent(new WheelEvent('wheel', { ...point(), deltaY: direction * 60, cancelable: true }));
        gesture.wheel -= direction * 32;
      }
    } else {
      const rect = canvas.getBoundingClientRect();
      x = Math.max(0, Math.min(1, x + dx / Math.max(1, rect.width)));
      y = Math.max(0, Math.min(1, y + dy / Math.max(1, rect.height)));
      mouse('mousemove', dragging ? 1 : 0);
    }
  }

  const events = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];
  for (const type of events) document.addEventListener(type, touch, { capture: true, passive: false });
  window.addEventListener('blur', cancel);
  const resize = new ResizeObserver(() => { cancel(); mouse('mousemove', 0); });
  resize.observe(canvas);
  return {
    rightClick() { cancel(); click(true); },
    close() {
      cancel();
      resize.disconnect();
      window.removeEventListener('blur', cancel);
      for (const type of events) document.removeEventListener(type, touch, true);
      marker.remove();
    },
  };
}
