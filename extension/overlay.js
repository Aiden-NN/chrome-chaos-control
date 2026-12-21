(async () => {
  if (!document.documentElement) {
    await new Promise(resolve => {
      const observer = new MutationObserver(() => {
        if (!document.documentElement) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(document, { childList: true });
    });
  }
  const existing = document.getElementById('chaos-control-overlay-host');
  if (existing) {
    existing.dispatchEvent(new Event('chaos-control-close'));
    if (existing.isConnected) return;
  }
  if (!document.hasFocus()) {
    await new Promise(resolve => {
      addEventListener('focus', resolve, { once: true });
      setTimeout(resolve, 250);
    });
    if (!document.hasFocus()) {
      chrome.runtime.sendMessage({ channel: 'chaos-control', type: 'overlay-failed' });
      return;
    }
    if (document.getElementById('chaos-control-overlay-host')) return;
  }
  const origin = new URL(chrome.runtime.getURL('')).origin;
  const previous = document.activeElement;
  const host = document.createElement('div');
  host.id = 'chaos-control-overlay-host';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    dialog { position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: transparent; overflow: hidden; }
    dialog::backdrop { background: transparent; }
    iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: transparent; color-scheme: dark; transition: opacity .12s ease-in; }
    iframe.closing { opacity: 0; }
  `;
  const frame = document.createElement('iframe');
  frame.src = chrome.runtime.getURL('launcher.html?view=overlay');
  frame.title = 'Chaos Control';
  const dialog = document.createElement('dialog');
  dialog.tabIndex = -1;
  dialog.append(frame);
  root.append(style, dialog);

  let closeTimer;
  let readyTimer;
  let focusTimers = [];
  let focusConfirmed = false;

  function handOff() {
    if (focusConfirmed || frame.classList.contains('closing')) return;
    frame.focus({ preventScroll: true });
    frame.contentWindow?.focus();
    frame.contentWindow?.postMessage({ chaosControl: 'focus' }, origin);
  }

  function onWindowFocus(event) {
    if (event.target !== window || !document.hasFocus()) return;
    focusConfirmed = false;
    handOff();
  }

  function scheduleHandOff() {
    for (const delay of [0, 50, 150, 400, 1000]) focusTimers.push(setTimeout(handOff, delay));
  }

  function stopHandOff() {
    focusTimers.forEach(clearTimeout);
    focusTimers = [];
  }

  function finish() {
    if (!host.isConnected) return;
    clearTimeout(closeTimer);
    host.removeEventListener('chaos-control-close', close);
    host.removeEventListener('chaos-control-update', update);
    window.focus();
    dialog.focus({ preventScroll: true });
    if (dialog.open) dialog.close();
    host.remove();
    if (previous instanceof HTMLElement && previous !== document.body && previous.isConnected) previous.focus({ preventScroll: true });
  }

  function close(immediate = false) {
    if (frame.classList.contains('closing')) return finish();
    stopHandOff();
    clearTimeout(readyTimer);
    removeEventListener('focus', onWindowFocus);
    removeEventListener('message', onMessage);
    frame.classList.add('closing');
    if (immediate === true) finish();
    else closeTimer = setTimeout(finish, 120);
  }

  function update() {
    close(true);
  }

  function onMessage(event) {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    if (event.data?.chaosControl === 'ready') {
      clearTimeout(readyTimer);
      handOff();
    } else if (event.data?.chaosControl === 'focused') {
      focusConfirmed = true;
      stopHandOff();
    } else if (event.data?.chaosControl === 'close') close();
  }

  addEventListener('message', onMessage);
  host.addEventListener('chaos-control-close', close);
  host.addEventListener('chaos-control-update', update);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  frame.addEventListener('load', handOff);
  addEventListener('focus', onWindowFocus);
  document.documentElement.append(host);
  dialog.showModal();
  scheduleHandOff();
  readyTimer = setTimeout(() => {
    close(true);
    chrome.runtime.sendMessage({ channel: 'chaos-control', type: 'overlay-failed' });
  }, 3000);
})();
