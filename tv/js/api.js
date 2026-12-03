/* Client for the CouchNite extension API (docs/API.md). */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});
  var DEFAULT_PORT = 7380;

  function ApiError(status, code, message) {
    var error = new Error(message || code || 'Error ' + status);
    error.status = status;
    error.code = code;
    return error;
  }

  function fetchJson(url, options, timeoutMs) {
    options = options || {};
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      options.signal = controller.signal;
      timer = setTimeout(function () {
        controller.abort();
      }, timeoutMs || 10000);
    }
    return fetch(url, options)
      .then(
        function (response) {
          return response.text().then(function (text) {
            var data = null;
            try {
              data = text ? JSON.parse(text) : null;
            } catch (e) {
              data = null;
            }
            if (!response.ok) {
              throw ApiError(response.status, data && data.error, data && data.message);
            }
            return data;
          });
        },
        function (error) {
          if (error && error.name === 'AbortError') throw ApiError(0, 'timeout', 'The PC did not answer in time.');
          throw ApiError(0, 'network', 'Could not reach the PC.');
        }
      )
      .then(
        function (data) {
          if (timer) clearTimeout(timer);
          return data;
        },
        function (error) {
          if (timer) clearTimeout(timer);
          throw error;
        }
      );
  }

  /** "192.168.0.10" -> "http://192.168.0.10:7380" */
  function normalizeBaseUrl(input) {
    var text = String(input || '').trim().replace(/\/+$/, '');
    if (!text) return null;
    if (!/^https?:\/\//i.test(text)) text = 'http://' + text;
    if (!/:\d+$/.test(text.replace(/^https?:\/\//i, ''))) text += ':' + DEFAULT_PORT;
    return text;
  }

  function Api(baseUrl, token) {
    this.baseUrl = baseUrl;
    this.token = token || null;
    this.eventSource = null;
  }

  Api.prototype.request = function (method, path, body, timeoutMs) {
    var headers = {};
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    var options = { method: method, headers: headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetchJson(this.baseUrl + path, options, timeoutMs);
  };

  Api.prototype.info = function (timeoutMs) {
    return this.request('GET', '/api/info', undefined, timeoutMs);
  };
  Api.prototype.pairRequest = function (deviceName) {
    return this.request('POST', '/api/pair/request', { deviceName: deviceName });
  };
  Api.prototype.pairConfirm = function (requestId, code) {
    return this.request('POST', '/api/pair/confirm', { requestId: requestId, code: code });
  };
  Api.prototype.games = function (includeHidden) {
    return this.request('GET', '/api/games' + (includeHidden ? '?hidden=1' : ''), undefined, 30000);
  };
  Api.prototype.game = function (id) {
    return this.request('GET', '/api/games/' + encodeURIComponent(id));
  };
  /** options.backdrop: the PC shows the game's artwork instead of its desktop around the game. */
  Api.prototype.launch = function (id, options) {
    return this.request('POST', '/api/games/' + encodeURIComponent(id) + '/launch', options || {}, 20000);
  };
  Api.prototype.status = function () {
    return this.request('GET', '/api/status');
  };

  /** Image URLs carry the token in the query string: <img> can't send headers. */
  Api.prototype.imageUrl = function (game, kind, width) {
    var version = game && game[kind];
    if (!version) return null;
    return (
      this.baseUrl +
      '/api/games/' +
      encodeURIComponent(game.id) +
      '/' +
      kind +
      '?w=' +
      (width || 0) +
      '&v=' +
      encodeURIComponent(version) +
      '&token=' +
      encodeURIComponent(this.token || '')
    );
  };

  /** Trailer URL, or null. preferShort picks the micro-trailer when the game has one. */
  Api.prototype.trailerUrl = function (game, preferShort) {
    if (!game) return null;
    var kind = preferShort && game.microtrailer ? 'microtrailer' : game.trailer ? 'trailer' : game.microtrailer ? 'microtrailer' : null;
    if (!kind) return null;
    return (
      this.baseUrl +
      '/api/games/' +
      encodeURIComponent(game.id) +
      '/' +
      kind +
      '?v=' +
      encodeURIComponent(game[kind]) +
      '&token=' +
      encodeURIComponent(this.token || '')
    );
  };

  Api.prototype.listen = function (handlers) {
    this.stopListening();
    if (typeof EventSource === 'undefined') return;
    var source = new EventSource(this.baseUrl + '/api/events?token=' + encodeURIComponent(this.token || ''));
    Object.keys(handlers).forEach(function (name) {
      source.addEventListener(name, function (event) {
        var data = null;
        try {
          data = JSON.parse(event.data);
        } catch (e) {
          data = null;
        }
        handlers[name](data);
      });
    });
    this.eventSource = source;
  };

  Api.prototype.stopListening = function () {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  };

  /** Probes every host of a /24 network for the extension. Calls onFound as servers answer. */
  Api.scan = function (prefix, onFound, onProgress) {
    var hosts = [];
    for (var i = 1; i < 255; i++) hosts.push(prefix + '.' + i);
    return Api.probeMany(hosts, onFound, onProgress);
  };

  Api.probeMany = function (hosts, onFound, onProgress) {
    var queue = hosts.slice();
    var done = 0;
    var found = [];
    function worker() {
      var host = queue.shift();
      if (!host) return Promise.resolve();
      var base = normalizeBaseUrl(host);
      return new Api(base)
        .info(1500)
        .then(function (info) {
          if (info && info.app === 'playnite-webos') {
            var server = { url: base, name: info.name, host: host };
            found.push(server);
            if (onFound) onFound(server);
          }
        })
        .catch(function () {})
        .then(function () {
          done++;
          if (onProgress) onProgress(done, hosts.length);
          return worker();
        });
    }
    var workers = [];
    for (var w = 0; w < 32; w++) workers.push(worker());
    return Promise.all(workers).then(function () {
      return found;
    });
  };

  Api.normalizeBaseUrl = normalizeBaseUrl;
  Api.DEFAULT_PORT = DEFAULT_PORT;
  PW.Api = Api;
})();
