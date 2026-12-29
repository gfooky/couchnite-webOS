/* Where Moonlight should go when CouchNite opens it: the PC (as Moonlight knows it) and an app
 * of its Sunshine/Apollo host, so Moonlight starts streaming instead of showing its host list.
 *
 * Works with Moonlight and its forks (Aurora), which keep the same files in their own folders.
 *
 * Moonlight (com.limelight.webos) keeps its paired hosts in conf/hosts.ini, one section per
 * host UUID, with mac, hostname and address. The host's app list (names and numeric ids) comes
 * from the host itself, asked with Moonlight's own client certificate, which never leaves the TV.
 * Needs to read Moonlight's folder: works when the service is elevated (Homebrew Channel).
 *
 * Written for old Node: var, callbacks, no arrow functions.
 */
'use strict';

var fs = require('fs');
var path = require('path');
var http = require('http');
var https = require('https');

var ROOTS = ['/media/developer/apps/usr/palm/applications', '/media/cryptofs/apps/usr/palm/applications'];
var DEFAULT_APP = 'com.limelight.webos';
var KNOWN = [DEFAULT_APP, 'com.aurora.gamestream'];
var TIMEOUT_MS = 4000;

function readFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    return null;
  }
}

function moonlightDir(appId) {
  var id = appId || DEFAULT_APP;
  if (!/^[\w.-]+$/.test(id)) return null;
  for (var i = 0; i < ROOTS.length; i++) {
    var dir = path.join(ROOTS[i], id);
    if (readFile(path.join(dir, 'conf', 'hosts.ini')) !== null) return dir;
  }
  return null;
}

/**
 * The streaming apps on this TV: the known ones, and any other with Moonlight's hosts file.
 * {readable, apps: [{id, title}]}; readable is false when the service may not look (not elevated).
 */
function installed() {
  var apps = [];
  var readable = false;
  ROOTS.forEach(function (root) {
    var ids;
    try {
      ids = fs.readdirSync(root);
    } catch (e) {
      return;
    }
    readable = true;
    ids.forEach(function (id) {
      var dir = path.join(root, id);
      if (KNOWN.indexOf(id) < 0 && !fs.existsSync(path.join(dir, 'conf', 'hosts.ini'))) return;
      var info;
      try {
        info = JSON.parse(readFile(path.join(dir, 'appinfo.json')));
      } catch (e) {
        return;
      }
      if (info && info.id === id) apps.push({ id: id, title: info.title || id });
    });
  });
  function rank(app) {
    var i = KNOWN.indexOf(app.id);
    return i < 0 ? KNOWN.length : i;
  }
  apps.sort(function (a, b) {
    return rank(a) - rank(b);
  });
  return { readable: readable, apps: apps };
}

/** hosts.ini -> [{uuid, mac, hostname, address}] */
function parseHosts(text) {
  var hosts = [];
  var current = null;
  String(text || '')
    .split(/\r?\n/)
    .forEach(function (line) {
      var section = /^\s*\[([^\]]+)\]\s*$/.exec(line);
      if (section) {
        current = { uuid: section[1].trim() };
        hosts.push(current);
        return;
      }
      var pair = /^\s*([^=]+?)\s*=\s*(.*?)\s*$/.exec(line);
      if (current && pair) current[pair[1].toLowerCase()] = pair[2];
    });
  return hosts;
}

function normMac(mac) {
  return String(mac || '')
    .replace(/[^0-9a-f]/gi, '')
    .toLowerCase();
}

/** The host that is this PC: same network card first, then same name, then same address. */
function pickHost(hosts, pc) {
  var macs = (pc.macs || []).map(normMac).filter(Boolean);
  var name = String(pc.name || '').toLowerCase();
  var ip = String(pc.ip || '');
  var tests = [
    function (h) {
      return h.mac && macs.indexOf(normMac(h.mac)) >= 0;
    },
    function (h) {
      return name && String(h.hostname || '').toLowerCase() === name;
    },
    function (h) {
      return ip && String(h.address || '').split(':')[0] === ip;
    }
  ];
  for (var t = 0; t < tests.length; t++) {
    for (var i = 0; i < hosts.length; i++) if (tests[t](hosts[i])) return hosts[i];
  }
  return null;
}

function get(lib, options, done) {
  var finished = false;
  function finish(error, body) {
    if (finished) return;
    finished = true;
    done(error, body);
  }
  var req = lib.get(options, function (res) {
    var body = '';
    res.setEncoding('utf8');
    res.on('data', function (chunk) {
      body += chunk;
    });
    res.on('end', function () {
      finish(res.statusCode === 200 ? null : new Error('HTTP ' + res.statusCode), body);
    });
  });
  req.on('error', finish);
  req.setTimeout(TIMEOUT_MS, function () {
    req.abort();
    finish(new Error('timeout'));
  });
}

function tag(xml, name) {
  var m = new RegExp('<' + name + '>([^<]*)</' + name + '>').exec(xml || '');
  return m ? m[1] : null;
}

function unescapeXml(text) {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** The host's apps, asked the way Moonlight asks: serverinfo (http) for the https port, then applist. */
function listApps(dir, host, done) {
  var key = readFile(path.join(dir, 'conf', 'key', 'key.pem'));
  var cert = readFile(path.join(dir, 'conf', 'key', 'client.pem'));
  var uniqueId = (readFile(path.join(dir, 'conf', 'key', 'uniqueid.dat')) || '0123456789ABCDEF').trim();
  if (!key || !cert) return done(new Error('Moonlight is not paired'));
  var hostPart = String(host.address || '').split(':');
  var address = hostPart[0];
  var httpPort = Number(hostPart[1]) || 47989;
  if (!address) return done(new Error('no address for the host'));
  var query = '?uniqueid=' + encodeURIComponent(uniqueId) + '&uuid=' + Date.now().toString(16);
  get(http, { host: address, port: httpPort, path: '/serverinfo' + query }, function (error, info) {
    var httpsPort = Number(tag(info, 'HttpsPort')) || httpPort - 5;
    get(
      https,
      { host: address, port: httpsPort, path: '/applist' + query, key: key, cert: cert, rejectUnauthorized: false },
      function (error2, xml) {
        if (error2) return done(error2);
        var apps = [];
        var re = /<App>([\s\S]*?)<\/App>/g;
        var m;
        while ((m = re.exec(xml))) {
          var id = Number(tag(m[1], 'ID'));
          var title = tag(m[1], 'AppTitle');
          if (id && title) apps.push({ id: id, title: unescapeXml(title) });
        }
        done(null, apps);
      }
    );
  });
}

/** pc: {macs, name, ip, appId}: appId is the streaming app to read, Moonlight by default. done(error, {hostUuid, hostName, apps:[{id, title}]}) */
function target(pc, done) {
  var dir = moonlightDir(pc && pc.appId);
  if (!dir) return done(new Error('Moonlight hosts not readable (not installed, or the service is not elevated)'));
  var host = pickHost(parseHosts(readFile(path.join(dir, 'conf', 'hosts.ini'))), pc || {});
  if (!host) return done(new Error('this PC is not paired in Moonlight'));
  // Sunshine sometimes refuses a request while a game is starting (TLS "internal error"): once more
  function attempt(left, cb) {
    listApps(dir, host, function (error, apps) {
      if (error && left > 0) {
        setTimeout(function () {
          attempt(left - 1, cb);
        }, 1200);
        return;
      }
      cb(error, apps);
    });
  }
  attempt(2, function (error, apps) {
    // the host alone is still useful: Moonlight opens on its app grid
    done(null, { hostUuid: host.uuid, hostName: host.hostname || '', apps: apps || [], appsError: error ? error.message : null });
  });
}

module.exports = { target: target, installed: installed, parseHosts: parseHosts, pickHost: pickHost };
