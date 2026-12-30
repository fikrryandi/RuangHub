import { useEffect, useState } from 'react';

let deferredInstallEvent = null;
const listeners = new Set();

function notifyAll() {
  listeners.forEach((cb) => cb(deferredInstallEvent));
}

/**
 * Dipanggil sedini mungkin di main.jsx agar event `beforeinstallprompt` tidak terlewat.
 */
export function initPwaInstallListener() {
  if (typeof window === 'undefined' || window.__rhPwaListenerAttached) return;
  window.__rhPwaListenerAttached = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallEvent = e;
    notifyAll();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallEvent = null;
    notifyAll();
  });
}

function checkIsStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

function checkIsIos() {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

export function usePwaInstall() {
  const [promptEvent, setPromptEvent] = useState(deferredInstallEvent);
  const [isStandalone, setIsStandalone] = useState(checkIsStandalone);
  const isIos = checkIsIos();

  useEffect(() => {
    initPwaInstallListener();
    setPromptEvent(deferredInstallEvent);

    const onChange = (ev) => {
      setPromptEvent(ev);
      setIsStandalone(checkIsStandalone());
    };
    listeners.add(onChange);

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMqChange = () => setIsStandalone(checkIsStandalone());
    mq?.addEventListener?.('change', onMqChange);

    return () => {
      listeners.delete(onChange);
      mq?.removeEventListener?.('change', onMqChange);
    };
  }, []);

  const promptNativeInstall = async () => {
    if (!deferredInstallEvent) return { outcome: 'unavailable' };
    try {
      await deferredInstallEvent.prompt();
      const choice = await deferredInstallEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        deferredInstallEvent = null;
        notifyAll();
      }
      return choice || { outcome: 'dismissed' };
    } catch {
      return { outcome: 'error' };
    }
  };

  return {
    isStandalone,
    isIos,
    canNativeInstall: Boolean(promptEvent) && !isStandalone,
    promptNativeInstall,
  };
}
