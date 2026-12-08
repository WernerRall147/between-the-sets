export function setupSmartwatchSOS() {
  const button = document.getElementById('sos-btn');
  const panel = document.getElementById('sos-panel');
  const timer = document.getElementById('sos-time');
  const status = document.getElementById('sos-status');
  const stop = document.getElementById('sos-stop');
  const reset = document.getElementById('sos-reset');
  let startedAt = null;
  let interval = null;

  function updateTime() {
    const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    timer.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
  function clearTimer() {
    clearInterval(interval);
    interval = null;
    startedAt = null;
    button.disabled = false;
    stop.disabled = true;
  }
  button.addEventListener('click', () => {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    startedAt = Date.now();
    updateTime();
    interval = setInterval(updateTime, 250);
    button.disabled = true;
    stop.disabled = false;
    status.textContent = 'Practice running. No call placed, no message sent and no responder connected.';
  });
  stop.addEventListener('click', () => {
    updateTime();
    clearTimer();
    status.textContent = 'Practice ended. This duration is not a measured emergency response time. No one was contacted.';
    button.focus({ preventScroll: true });
  });
  reset.addEventListener('click', () => {
    clearTimer();
    timer.textContent = '0:00';
    status.textContent = 'Timer reset. Press Smartwatch SOS to begin a new practice. No one has been contacted.';
    button.focus({ preventScroll: true });
  });
  window.addEventListener('pagehide', () => {
    clearInterval(interval);
    interval = null;
  });
  window.addEventListener('pageshow', () => {
    if (startedAt !== null && interval === null) {
      updateTime();
      interval = setInterval(updateTime, 250);
    }
  });
  stop.disabled = true;
}
