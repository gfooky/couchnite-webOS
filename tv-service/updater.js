/* Updates from the GitHub releases (the same .ipk people download by hand).
 *
 * latest(done)            the newest release: {version, ipkUrl, pageUrl, notes}
 * install(url, done)      downloads the .ipk and starts a detached root script that installs it,
 *                         elevates the new service again (like tools/install-tv.ps1) and
 *                         relaunches the app. done(error) answers once the script is running:
 *                         the install replaces this service, so nobody would get the result.
 *
 * Needs the service to be elevated (root): the install and the elevation are system calls.
 * Written for old Node: var, callbacks.
 */
'use strict';

var https = require('https');
var fs = require('fs');
var urlLib = require('url');
var childProcess = require('child_process');

var REPO = 'gfooky/couchnite-webOS';
var APP_ID = 'com.playnitewebos.app';
var IPK_PATH = '/tmp/couchnite-update.ipk';
var SCRIPT_PATH = '/tmp/couchnite-update.sh';
var LOG_PATH = '/tmp/couchnite-update.log';
var ELEVATE = '/media/developer/apps/usr/palm/services/org.webosbrew.hbchannel.service/elevate-service';

function get(url, redirects, done) {
  var options = urlLib.parse(url);
  options.headers = { 'User-Agent': 'CouchNite-TV', Accept: 'application/vnd.github+json' };
  var req = https.get(options, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      if (redirects <= 0) return done(new Error('too many redirects'));
      return get(urlLib.resolve(url, res.headers.location), redirects - 1, done);
    }
    if (res.statusCode !== 200) {
      res.resume();
      return done(new Error('HTTP ' + res.statusCode + ' from ' + options.hostname));
    }
    done(null, res);
  });
  req.setTimeout(30000, function () {
    req.abort();
  });
  req.on('error', function (error) {
    // the TV's clock can be years off, which breaks every certificate
    if (/certificate|CERT_/i.test(error.message)) error.message += ' (is the TV clock right?)';
    done(error);
  });
}

function latest(done) {
  get('https://api.github.com/repos/' + REPO + '/releases/latest', 3, function (error, res) {
    if (error) return done(error);
    var body = '';
    res.setEncoding('utf8');
    res.on('data', function (chunk) {
      body += chunk;
    });
    res.on('end', function () {
      var release;
      try {
        release = JSON.parse(body);
      } catch (e) {
        return done(new Error('unreadable answer from GitHub'));
      }
      var ipk = (release.assets || []).filter(function (a) {
        return /_all\.ipk$/.test(a.name || '');
      })[0];
      done(null, {
        version: String(release.tag_name || '').replace(/^v/, ''),
        ipkUrl: ipk ? ipk.browser_download_url : null,
        pageUrl: release.html_url || null,
        notes: String(release.body || '').slice(0, 2000)
      });
    });
    res.on('error', done);
  });
}

function download(url, path, done) {
  get(url, 5, function (error, res) {
    if (error) return done(error);
    var file = fs.createWriteStream(path);
    res.pipe(file);
    file.on('finish', function () {
      file.close(function () {
        done(null);
      });
    });
    file.on('error', done);
    res.on('error', done);
  });
}

/* Runs outside this service (setsid): the install stops the app and replaces this service. */
var SCRIPT = [
  '#!/bin/sh',
  'IPK=' + IPK_PATH,
  'LOG=' + LOG_PATH,
  'echo "$(date) installing" > $LOG.status',
  // same install the LG developer tools use; "-i" needs its stdin open, or it quits at once
  'sleep 300 | luna-send -i -f luna://com.webos.appInstallService/dev/install \'{"id":"com.ares.defaultName","ipkUrl":"\'$IPK\'","subscribe":true}\' > $LOG 2>&1 &',
  'P=$!',
  'for i in $(seq 1 120); do sleep 1; if grep -qE \'"state": ?"(installed|install failed)"|errorText\' $LOG; then break; fi; done',
  'kill $P 2>/dev/null',
  'if grep -q \'"installed"\' $LOG; then',
  '  echo "$(date) installed" >> $LOG.status',
  // the new service is not elevated yet: without it, it can't hold the TV screensaver or update
  '  [ -x ' + ELEVATE + ' ] && ' + ELEVATE + ' ' + APP_ID + '.service >> $LOG.status 2>&1',
  '  sleep 2 | luna-send -i luna://com.webos.applicationManager/launch \'{"id":"' + APP_ID + '"}\' >> $LOG.status 2>&1',
  'else',
  '  echo "$(date) install failed" >> $LOG.status',
  '  grep -E \'"state"|errorText\' $LOG | tail -2 >> $LOG.status',
  'fi',
  'rm -f $IPK'
].join('\n');

function install(url, done) {
  if (typeof process.getuid === 'function' && process.getuid() !== 0) {
    return done(new Error('the service is not elevated (reinstall with tools/install-tv.ps1 or Homebrew Channel)'));
  }
  if (!/^https:\/\/github\.com\//.test(String(url || ''))) return done(new Error('not a GitHub release URL'));
  download(url, IPK_PATH, function (error) {
    if (error) return done(error);
    try {
      fs.writeFileSync(SCRIPT_PATH, SCRIPT + '\n');
      var setsid = fs.existsSync('/usr/bin/setsid') || fs.existsSync('/bin/setsid');
      var child = setsid
        ? childProcess.spawn('setsid', ['sh', SCRIPT_PATH], { detached: true, stdio: 'ignore' })
        : childProcess.spawn('sh', [SCRIPT_PATH], { detached: true, stdio: 'ignore' });
      child.unref();
    } catch (e) {
      return done(e);
    }
    done(null);
  });
}

/** What the last update did (written by the script), for debugging. */
function lastLog() {
  try {
    return fs.readFileSync(LOG_PATH + '.status', 'utf8');
  } catch (e) {
    return '';
  }
}

module.exports = { latest: latest, install: install, lastLog: lastLog };
