/* CouchNite background service (webOS JS service, runs on the TV's own Node).
 *
 * arm    {baseUrl, token, gameId, appId, expect: [appIds]}
 *        Watches the PC's event stream while a game runs. When the game closes and the TV is
 *        still on the PC (its HDMI input or Moonlight, listed in `expect`), it brings the
 *        CouchNite app back. The web app can't do this itself: in the background it's frozen.
 * disarm {}   stop watching (the user came back on their own).
 * wake   {mac, broadcast, ip}   sends Wake-on-LAN magic packets (the web app can't send UDP).
 * streamApps                   the streaming apps on this TV (Moonlight, Aurora...)
 * moonlight {macs, name, ip, appId}   this PC as Moonlight knows it and its Sunshine apps, so the
 *        app can open Moonlight straight into a stream (see moonlight.js).
 * checkUpdate {}   the newest CouchNite release on GitHub (see updater.js).
 * installUpdate {url}   downloads that release's .ipk and installs it; the app restarts.
 * status {}   what the service is doing, for debugging.
 *
 * Written for old Node (webOS 4 ships Node 0.12): var, callbacks, no arrow functions.
 */
'use strict';

var http = require('http');
var urlLib = require('url');
var dgram = require('dgram');
var Service = require('webos-service');
var moonlight = require('./moonlight');
var updater = require('./updater');

var SERVICE_ID = 'com.playnitewebos.app.service';
var APP_ID = 'com.playnitewebos.app';
var MAX_ARMED_MS = 12 * 3600 * 1000; // give up after a very long session
var RETRY_MS = 5000;

var service = new Service(SERVICE_ID);
var armed = null; // {baseUrl, token, gameId, appId, expect, since}
var request = null; // the open event-stream request
var retryTimer = null;
var expireTimer = null;
var keepAlive = null; // activity that keeps webOS from stopping the service while armed
var history = [];

function log(text) {
  var line = new Date().toISOString() + ' ' + text;
  history.push(line);
  if (history.length > 30) history.shift();
  console.log('[couchnite] ' + text);
}

function holdAlive() {
  if (keepAlive) return;
  service.activityManager.create('couchnite-keepalive', function (activity) {
    keepAlive = activity;
  });
}

function releaseAlive() {
  if (!keepAlive) return;
  var activity = keepAlive;
  keepAlive = null;
  service.activityManager.complete(activity, function () {});
}

/** Keep the service running while it watches a game or holds the screensaver. */
function updateAlive() {
  if (armed || Object.keys(holders).length) holdAlive();
  else releaseAlive();
}

/* ------------------------------------------------------------ watching */

function closeStream() {
  clearTimeout(retryTimer);
  retryTimer = null;
  if (request) {
    var r = request;
    request = null;
    try {
      r.abort();
    } catch (e) {
      /* already closed */
    }
  }
}

function disarm(reason) {
  if (!armed) return;
  log('disarmed: ' + reason);
  armed = null;
  clearTimeout(expireTimer);
  closeStream();
  updateAlive();
}

function scheduleRetry() {
  if (!armed || retryTimer) return;
  retryTimer = setTimeout(function () {
    retryTimer = null;
    connect();
  }, RETRY_MS);
}

function connect() {
  if (!armed) return;
  var target = urlLib.parse(armed.baseUrl.replace(/\/+$/, '') + '/api/events?token=' + encodeURIComponent(armed.token));
  var watching = armed;
  var buffer = '';
  var req = http.get(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: target.path,
      headers: { Accept: 'text/event-stream' }
    },
    function (res) {
      if (armed !== watching) return res.resume();
      if (res.statusCode === 401) {
        res.resume();
        return disarm('token refused');
      }
      if (res.statusCode !== 200) {
        res.resume();
        log('event stream answered ' + res.statusCode);
        return scheduleRetry();
      }
      log('watching ' + (watching.gameId || 'any game'));
      res.setEncoding('utf8');
      res.on('data', function (chunk) {
        buffer += chunk.replace(/\r/g, '');
        var end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          var block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          onEvent(block);
        }
      });
      res.on('end', function () {
        if (request === req) request = null;
        scheduleRetry();
      });
    }
  );
  req.on('error', function (error) {
    if (request === req) request = null;
    if (armed === watching) {
      log('event stream error: ' + error.message);
      scheduleRetry();
    }
  });
  request = req;
}

function onEvent(block) {
  var name = 'message';
  var data = '';
  block.split('\n').forEach(function (line) {
    if (line.indexOf('event:') === 0) name = line.slice(6).trim();
    else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
  });
  if (name !== 'gameStopped' || !armed) return;
  var payload = {};
  try {
    payload = JSON.parse(data) || {};
  } catch (e) {
    payload = {};
  }
  if (armed.gameId && payload.id && payload.id !== armed.gameId) return;
  log('game closed: ' + (payload.name || payload.id));
  var target = armed;
  // a moment for the PC to settle on its desktop before the TV switches away
  setTimeout(function () {
    if (armed === target) comeBack(target, payload.id);
  }, 1200);
}

/** Brings the app back, unless the user moved the TV to something else meanwhile. */
function comeBack(target, gameId) {
  service.call('luna://com.webos.applicationManager/getForegroundAppInfo', {}, function (message) {
    var foreground = message.payload && message.payload.appId;
    if (foreground && foreground !== target.appId && target.expect.indexOf(foreground) < 0) {
      disarm('TV is on ' + foreground + ', not returning');
      return;
    }
    service.call(
      'luna://com.webos.applicationManager/launch',
      { id: target.appId, params: { returnedFrom: gameId || '' } },
      function (result) {
        var ok = result.payload && result.payload.returnValue !== false;
        disarm(ok ? 'returned to the app' : 'launch failed: ' + JSON.stringify(result.payload));
      }
    );
  });
}

service.register('arm', function (message) {
  var p = message.payload || {};
  if (!p.baseUrl || !p.token || !p.appId) {
    message.respond({ returnValue: false, errorText: 'baseUrl, token and appId are required' });
    return;
  }
  disarm('re-armed');
  armed = {
    baseUrl: String(p.baseUrl),
    token: String(p.token),
    gameId: p.gameId ? String(p.gameId) : null,
    appId: String(p.appId),
    expect: Array.isArray(p.expect) ? p.expect.map(String) : [],
    since: Date.now()
  };
  log('armed for ' + (armed.gameId || 'any game') + ', expecting ' + armed.expect.join(', '));
  updateAlive();
  expireTimer = setTimeout(function () {
    disarm('expired');
  }, MAX_ARMED_MS);
  connect();
  message.respond({ returnValue: true });
});

service.register('disarm', function (message) {
  disarm('asked by the app');
  message.respond({ returnValue: true });
});

/* --------------------------------------------------------- Wake-on-LAN */

function magicPacket(mac) {
  var hex = String(mac || '').replace(/[^0-9a-fA-F]/g, '');
  if (hex.length !== 12) return null;
  var packet = Buffer.alloc ? Buffer.alloc(102) : new Buffer(102);
  var i;
  for (i = 0; i < 6; i++) packet[i] = 0xff;
  for (i = 6; i < 102; i++) packet[i] = parseInt(hex.substr(((i - 6) % 6) * 2, 2), 16);
  return packet;
}

service.register('wake', function (message) {
  var p = message.payload || {};
  var packet = magicPacket(p.mac);
  if (!packet) {
    message.respond({ returnValue: false, errorText: 'invalid MAC address' });
    return;
  }
  var addresses = ['255.255.255.255'];
  if (p.broadcast) addresses.push(String(p.broadcast));
  if (p.ip) addresses.push(String(p.ip)); // works while the TV still remembers the PC's MAC
  var socket = dgram.createSocket('udp4');
  var answered = false;
  function finish(error) {
    if (answered) return;
    answered = true;
    try {
      socket.close();
    } catch (e) {
      /* closed */
    }
    log('wake ' + p.mac + (error ? ' failed: ' + error.message : ' sent'));
    message.respond(error ? { returnValue: false, errorText: error.message } : { returnValue: true });
  }
  socket.on('error', finish);
  socket.bind(function () {
    socket.setBroadcast(true);
    var sends = [];
    // a few rounds: a single UDP packet is easy to lose on Wi-Fi
    for (var round = 0; round < 3; round++) {
      addresses.forEach(function (address) {
        sends.push([address, 9]);
        sends.push([address, 7]);
      });
    }
    var index = 0;
    (function next() {
      if (answered) return;
      if (index >= sends.length) return finish(null);
      var target = sends[index++];
      socket.send(packet, 0, packet.length, target[1], target[0], function () {
        setTimeout(next, index % (addresses.length * 2) === 0 ? 250 : 0);
      });
    })();
  });
});

/* -------------------------------------------------- the TV's own screensaver */

// The TV asks registered clients before starting its screensaver; answering ack:false holds it
// off (as Kodi does). The web app isn't allowed to (tv.management is a system group), so this
// service does it: it needs to be elevated by Homebrew Channel (tools/install-tv.ps1 does it).
var POWER = 'luna://com.webos.service.tvpower/power/';
var holders = {}; // app subscriptions: while one is open and wants it, the screensaver is held
var holdWanted = false;
var powerSub = null;

function holding() {
  return holdWanted && Object.keys(holders).length > 0;
}

function answerScreensaver(timestamp) {
  function reply(ack) {
    service.call(POWER + 'responseScreenSaverRequest', { clientName: SERVICE_ID, ack: ack, timestamp: timestamp }, function (r) {
      if (r.payload && r.payload.returnValue === false) log('screensaver answer refused: ' + r.payload.errorText);
    });
  }
  if (!holding()) return reply(true);
  // only while CouchNite is the app on screen
  service.call('luna://com.webos.applicationManager/getForegroundAppInfo', {}, function (message) {
    var foreground = message.payload && message.payload.appId;
    var ours = !foreground || foreground === APP_ID;
    reply(!ours);
    if (ours) log('held the TV screensaver');
  });
}

function watchPower() {
  if (powerSub) return;
  powerSub = service.subscribe(POWER + 'registerScreenSaverRequest', { subscribe: true, clientName: SERVICE_ID });
  powerSub.on('response', function (message) {
    var p = message.payload || {};
    if (p.returnValue === false) {
      log('screensaver register refused: ' + p.errorText + ' (is the service elevated?)');
      return;
    }
    if (p.timestamp !== undefined) answerScreensaver(p.timestamp);
  });
  powerSub.on('cancel', function () {
    powerSub = null;
  });
}

function unwatchPower() {
  if (!powerSub) return;
  try {
    powerSub.cancel();
  } catch (e) {
    /* gone */
  }
  powerSub = null;
}

// The app keeps a subscription open while it runs; {hold} says whether its own screensaver is on.
service.register(
  'holdScreensaver',
  function (message) {
    var p = message.payload || {};
    holdWanted = !!p.hold;
    if (message.isSubscription) holders[message.uniqueToken] = true;
    if (holding()) watchPower();
    updateAlive();
    message.respond({ returnValue: true, hold: holdWanted, subscribed: !!message.isSubscription });
  },
  function (message) {
    delete holders[message.uniqueToken];
    if (!Object.keys(holders).length) unwatchPower();
    updateAlive();
  }
);

service.register('streamApps', function (message) {
  var found = moonlight.installed();
  message.respond({ returnValue: true, readable: found.readable, apps: found.apps });
});

service.register('moonlight', function (message) {
  moonlight.target(message.payload || {}, function (error, result) {
    if (error) {
      log('moonlight: ' + error.message);
      message.respond({ returnValue: false, errorText: error.message });
      return;
    }
    if (result.appsError) log('moonlight apps: ' + result.appsError);
    result.returnValue = true;
    message.respond(result);
  });
});

/* ------------------------------------------------------------- updates */

service.register('checkUpdate', function (message) {
  updater.latest(function (error, release) {
    if (error) {
      log('update check: ' + error.message);
      message.respond({ returnValue: false, errorText: error.message });
      return;
    }
    release.returnValue = true;
    release.canInstall = typeof process.getuid !== 'function' || process.getuid() === 0;
    message.respond(release);
  });
});

service.register('installUpdate', function (message) {
  var p = message.payload || {};
  log('update: installing ' + p.url);
  updater.install(p.url, function (error) {
    if (error) {
      log('update: ' + error.message);
      message.respond({ returnValue: false, errorText: error.message });
      return;
    }
    message.respond({ returnValue: true });
  });
});

service.register('status', function (message) {
  message.respond({
    returnValue: true,
    armed: armed ? { gameId: armed.gameId, appId: armed.appId, expect: armed.expect, since: armed.since } : null,
    connected: !!request,
    screensaver: { holding: holding(), wanted: holdWanted, apps: Object.keys(holders).length, watching: !!powerSub },
    log: history,
    lastUpdate: updater.lastLog()
  });
});
