/* Platform layer: webOS Luna calls, keys, storage, small DOM helpers.
   Written for Chromium 68 (webOS 5): no optional chaining, no ??, no modules. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  var isWebOS = typeof window.PalmServiceBridge !== 'undefined';
  var liveBridges = []; // keep references so bridges aren't garbage-collected mid-call

  function luna(service, method, params) {
    return new Promise(function (resolve, reject) {
      if (!isWebOS) {
        reject(new Error('Not running on webOS'));
        return;
      }
      var bridge = new window.PalmServiceBridge();
      liveBridges.push(bridge);
      bridge.onservicecallback = function (message) {
        var index = liveBridges.indexOf(bridge);
        if (index >= 0) liveBridges.splice(index, 1);
        var result;
        try {
          result = JSON.parse(message);
        } catch (e) {
          result = { returnValue: false, errorText: String(message) };
        }
        if (result.returnValue === false) {
          reject(new Error(result.errorText || 'Call failed: ' + method));
        } else {
          resolve(result);
        }
      };
      bridge.call(service.replace(/\/$/, '') + '/' + method, JSON.stringify(params || {}));
    });
  }

  /** Subscription: onMessage gets every response (the bridge stays alive until cancel()). */
  function subscribe(service, method, params, onMessage) {
    if (!isWebOS) return { cancel: function () {} };
    var bridge = new window.PalmServiceBridge();
    liveBridges.push(bridge);
    bridge.onservicecallback = function (message) {
      var result;
      try {
        result = JSON.parse(message);
      } catch (e) {
        result = { returnValue: false, errorText: String(message) };
      }
      onMessage(result);
    };
    var p = Object.assign({}, params || {}, { subscribe: true });
    bridge.call(service.replace(/\/$/, '') + '/' + method, JSON.stringify(p));
    return {
      cancel: function () {
        var index = liveBridges.indexOf(bridge);
        if (index >= 0) liveBridges.splice(index, 1);
        if (typeof bridge.cancel === 'function') bridge.cancel();
      }
    };
  }

  var APP_ID = 'com.playnitewebos.app';

  /** The app's own background service (tv-service/): return after a game, Wake-on-LAN. */
  function service(method, params) {
    return luna('luna://' + APP_ID + '.service', method, params);
  }

  function launchApp(appId, params) {
    return luna('luna://com.webos.applicationManager', 'launch', { id: appId, params: params || {} });
  }

  function getLocalIp() {
    return luna('luna://com.webos.service.connectionmanager', 'getStatus', {}).then(function (status) {
      var nets = [status.wired, status.wifi];
      for (var i = 0; i < nets.length; i++) {
        if (nets[i] && nets[i].state === 'connected' && nets[i].ipAddress) return nets[i].ipAddress;
      }
      return null;
    });
  }

  /** HDMI inputs as the TV reports them: [{port, label, appId, connected, hint}].
      `hint` joins every name the TV knows (label, device name, icon) for guessing the PC. */
  function getInputs() {
    return luna('luna://com.webos.service.eim', 'getAllInputStatus', {}).then(function (result) {
      var devices = result.devices || result.inputSourceList || [];
      return devices
        .filter(function (d) {
          return /hdmi/i.test(String(d.id || d.inputId || d.appId || ''));
        })
        .map(function (d) {
          var id = String(d.id || d.inputId || '');
          var port = Number(d.port) || parseInt(id.replace(/\D/g, ''), 10) || 0;
          return {
            port: port,
            label: d.label || d.deviceName || 'HDMI ' + port,
            appId: d.appId || 'com.webos.app.hdmi' + port,
            connected: d.connected !== false && d.connectedStatus !== false,
            hint: [d.label, d.deviceName, d.icon, d.iconName].join(' ')
          };
        })
        .filter(function (input) {
          return input.port > 0;
        })
        .sort(function (a, b) {
          return a.port - b.port;
        });
    });
  }

  function getDeviceName() {
    return luna('luna://com.webos.service.tv.systemproperty', 'getSystemInfo', { keys: ['modelName'] })
      .then(function (info) {
        return info.modelName ? 'LG ' + info.modelName : 'LG TV';
      })
      .catch(function () {
        return isWebOS ? 'LG TV' : 'Browser';
      });
  }

  /** Launch parameters as an object: webOS gives them as one or as JSON text. */
  function parseParams(raw) {
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch (e) {
        raw = null;
      }
    }
    return raw && typeof raw === 'object' ? raw : {};
  }

  /**
   * Calls onLaunch(params) with what the app was opened with: once when it starts, and again
   * each time something launches it while it is already open.
   */
  function watchLaunch(onLaunch) {
    function params(event) {
      // {} is an answer too (opened from its icon): launchParams could still hold an older launch
      if (event && event.detail) return parseParams(event.detail);
      return parseParams(window.PalmSystem && window.PalmSystem.launchParams);
    }
    var first = params(null);
    var started = Object.keys(first).length > 0;
    if (started) onLaunch(first);
    // the same launch, for a TV that only tells it through the event
    document.addEventListener('webOSLaunch', function (event) {
      if (started) return;
      started = true;
      onLaunch(params(event));
    });
    document.addEventListener('webOSRelaunch', function (event) {
      started = true;
      onLaunch(params(event));
    });
  }

  function exitApp() {
    if (window.PalmSystem && typeof window.PalmSystem.platformBack === 'function') {
      window.PalmSystem.platformBack();
    } else {
      window.close();
    }
  }

  var Keys = {
    LEFT: 37,
    UP: 38,
    RIGHT: 39,
    DOWN: 40,
    ENTER: 13,
    BACK: 461, // webOS remote
    ESC: 27,
    BACKSPACE: 8,
    RED: 403,
    GREEN: 404,
    YELLOW: 405,
    BLUE: 406
  };

  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem('pw.' + key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      if (value === null || value === undefined) window.localStorage.removeItem('pw.' + key);
      else window.localStorage.setItem('pw.' + key, JSON.stringify(value));
    }
  };

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  PW.Platform = {
    isWebOS: isWebOS,
    APP_ID: APP_ID,
    luna: luna,
    subscribe: subscribe,
    service: service,
    launchApp: launchApp,
    getLocalIp: getLocalIp,
    getInputs: getInputs,
    getDeviceName: getDeviceName,
    watchLaunch: watchLaunch,
    exitApp: exitApp
  };
  PW.Keys = Keys;
  PW.store = store;
  PW.esc = esc;
  PW.el = el;
})();
