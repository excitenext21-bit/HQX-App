/**
 * Happiness Samurai (HQX) — Native Android & iOS Capacitor Configuration & Bridges
 * Keeps Hostinger / web relative routing intact while resolving native API & video streaming URLs.
 */
(function (global) {
  'use strict';

  const DEFAULT_LIVE_BASE_URL = 'https://powderblue-chamois-347368.hostingersite.com/hqx-app/';

  function normalizeBaseUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return DEFAULT_LIVE_BASE_URL;
    return raw.endsWith('/') ? raw : `${raw}/`;
  }

  function getLiveServerBaseUrl() {
    try {
      const override = global.localStorage && global.localStorage.getItem('hqx_live_server_url');
      if (override && /^https?:\/\//i.test(override.trim())) {
        return normalizeBaseUrl(override);
      }
    } catch (_) {
      // Ignore storage errors inside restricted webviews
    }
    return normalizeBaseUrl(
      (global.HQX_MOBILE_CONFIG && global.HQX_MOBILE_CONFIG.liveServerBaseUrl) || DEFAULT_LIVE_BASE_URL
    );
  }

  function hqxGetPlatform() {
    try {
      const cap = global.Capacitor;
      if (cap && typeof cap.getPlatform === 'function') {
        return cap.getPlatform();
      }
    } catch (_) {
      // Ignore
    }
    return 'web';
  }

  function hqxIsNativeApp() {
    try {
      const cap = global.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function') {
        return Boolean(cap.isNativePlatform());
      }
    } catch (_) {
      // Ignore
    }
    return false;
  }

  function hqxResolveApiUrl(urlOrPath) {
    const raw = String(urlOrPath || '').trim();
    if (!raw) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (!hqxIsNativeApp()) return raw;
    const base = getLiveServerBaseUrl();
    const cleaned = raw.replace(/^\/+/, '');
    return `${base}${cleaned}`;
  }

  function hqxResolveMediaUrl(mediaPath) {
    const raw = String(mediaPath || '').trim();
    if (!raw) return raw;
    if (/^(https?:|data:|blob:|file:|capacitor:)/i.test(raw)) return raw;
    if (!hqxIsNativeApp()) return raw;

    const streamVideos =
      !global.HQX_MOBILE_CONFIG || global.HQX_MOBILE_CONFIG.streamVideosFromLiveServerInNative !== false;
    const cleaned = raw.replace(/^\/+/, '');
    if (streamVideos && cleaned.startsWith('videos/')) {
      return `${getLiveServerBaseUrl()}${cleaned}`;
    }
    return raw;
  }

  async function hqxTriggerHaptic(kind) {
    if (!hqxIsNativeApp()) return;
    try {
      const haptics = global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.Haptics;
      if (!haptics) return;
      if (kind === 'success' || kind === 'warning' || kind === 'error') {
        if (typeof haptics.notification === 'function') {
          await haptics.notification({ type: String(kind).toUpperCase() });
        }
        return;
      }
      if (typeof haptics.impact === 'function') {
        const styleMap = { light: 'LIGHT', medium: 'MEDIUM', heavy: 'HEAVY' };
        await haptics.impact({ style: styleMap[kind] || 'LIGHT' });
      }
    } catch (_) {
      // Never block workout flow if haptics are unavailable
    }
  }

  let _nativeShellInitialized = false;

  async function hqxInitNativeShell(options) {
    const opts = options || {};
    const isNative = hqxIsNativeApp();
    const platform = hqxGetPlatform();

    if (global.document && global.document.body) {
      if (isNative) {
        global.document.body.classList.add('native-mobile-app');
        global.document.body.classList.add(`native-platform-${platform}`);
      } else {
        global.document.body.classList.remove('native-mobile-app');
      }
    }

    if (!isNative || _nativeShellInitialized) return;
    _nativeShellInitialized = true;

    const plugins = (global.Capacitor && global.Capacitor.Plugins) || {};

    try {
      if (plugins.StatusBar) {
        if (typeof plugins.StatusBar.setStyle === 'function') {
          await plugins.StatusBar.setStyle({ style: 'DARK' });
        }
        if (platform === 'android' && typeof plugins.StatusBar.setBackgroundColor === 'function') {
          await plugins.StatusBar.setBackgroundColor({ color: '#070504' });
        }
      }
    } catch (_) {
      // Ignore status bar plugin errors
    }

    try {
      if (plugins.SplashScreen && typeof plugins.SplashScreen.hide === 'function') {
        setTimeout(() => {
          plugins.SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {});
        }, 120);
      }
    } catch (_) {
      // Ignore splash errors
    }

    try {
      if (plugins.App && typeof plugins.App.addListener === 'function') {
        plugins.App.addListener('backButton', (state) => {
          if (typeof opts.onBackPressed === 'function') {
            const handled = opts.onBackPressed(state);
            if (handled) return;
          }
          if (state && state.canGoBack) {
            global.history.back();
          } else if (typeof plugins.App.minimizeApp === 'function') {
            plugins.App.minimizeApp();
          } else if (typeof plugins.App.exitApp === 'function') {
            plugins.App.exitApp();
          }
        });
      }
    } catch (_) {
      // Ignore back-button listener failures
    }
  }

  global.HQX_MOBILE_CONFIG = Object.assign(
    {
      appId: 'com.happinesssamurai.happyu',
      appName: 'Happiness Samurai',
      liveServerBaseUrl: DEFAULT_LIVE_BASE_URL,
      streamVideosFromLiveServerInNative: true,
    },
    global.HQX_MOBILE_CONFIG || {}
  );

  global.hqxGetPlatform = hqxGetPlatform;
  global.hqxIsNativeApp = hqxIsNativeApp;
  global.hqxGetLiveServerBaseUrl = getLiveServerBaseUrl;
  global.hqxResolveApiUrl = hqxResolveApiUrl;
  global.hqxResolveMediaUrl = hqxResolveMediaUrl;
  global.hqxTriggerHaptic = hqxTriggerHaptic;
  global.hqxInitNativeShell = hqxInitNativeShell;
})(typeof window !== 'undefined' ? window : globalThis);
