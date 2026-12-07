/* QR codes for short links (About: feedback, GitHub, Ko-fi), drawn as SVG.
   Byte mode, error correction level M, versions 1-10 (up to 213 bytes): enough for a URL.
   Follows the QR Code spec (ISO/IEC 18004); structure after Project Nayuki's reference encoder. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  // level M, index = version
  var ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var FORMAT_LEVEL_M = 0;
  var MASK = 2; // any mask is valid; the choice only affects how easy it is to scan, slightly

  function rawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function dataCodewords(ver) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * BLOCKS[ver];
  }

  function alignmentPositions(ver, size) {
    if (ver === 1) return [];
    var numAlign = Math.floor(ver / 7) + 2;
    var step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    var result = [6];
    for (var pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  /* --- Reed-Solomon over GF(2^8), polynomial 0x11D */
  function gfMultiply(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }

  function rsDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (i = 0; i < degree; i++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMultiply(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMultiply(root, 0x02);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    var result = divisor.map(function () {
      return 0;
    });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      for (var i = 0; i < result.length; i++) result[i] ^= gfMultiply(divisor[i], factor);
    });
    return result;
  }

  function utf8Bytes(text) {
    var encoded = unescape(encodeURIComponent(text));
    var bytes = [];
    for (var i = 0; i < encoded.length; i++) bytes.push(encoded.charCodeAt(i));
    return bytes;
  }

  /** The QR code of text as a square matrix of booleans (true = dark), or null if too long. */
  function encode(text) {
    var bytes = utf8Bytes(text);
    var ver;
    for (ver = 1; ver <= 10; ver++) {
      var countBits = ver <= 9 ? 8 : 16;
      if (4 + countBits + bytes.length * 8 <= dataCodewords(ver) * 8) break;
    }
    if (ver > 10) return null;
    var size = ver * 4 + 17;

    // data bits: mode, length, bytes, terminator, padding
    var bits = [];
    function append(value, length) {
      for (var i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
    }
    append(4, 4); // byte mode
    append(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) {
      append(b, 8);
    });
    var capacity = dataCodewords(ver) * 8;
    append(0, Math.min(4, capacity - bits.length));
    append(0, (8 - (bits.length % 8)) % 8);
    for (var pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) append(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data.push(byte);
    }

    // error correction, split in blocks and interleaved
    var numBlocks = BLOCKS[ver];
    var eccLen = ECC_PER_BLOCK[ver];
    var rawCodewords = Math.floor(rawDataModules(ver) / 8);
    var numShort = numBlocks - (rawCodewords % numBlocks);
    var shortLen = Math.floor(rawCodewords / numBlocks);
    var divisor = rsDivisor(eccLen);
    var blocks = [];
    for (i = 0, j = 0; i < numBlocks; i++) {
      var dat = data.slice(j, j + shortLen - eccLen + (i < numShort ? 0 : 1));
      j += dat.length;
      var ecc = rsRemainder(dat, divisor);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var codewords = [];
    for (i = 0; i < blocks[0].length; i++) {
      for (j = 0; j < blocks.length; j++) {
        if (i !== shortLen - eccLen || j >= numShort) codewords.push(blocks[j][i]);
      }
    }

    // matrix
    var modules = [];
    var isFunction = [];
    for (i = 0; i < size; i++) {
      modules.push([]);
      isFunction.push([]);
      for (j = 0; j < size; j++) {
        modules[i].push(false);
        isFunction[i].push(false);
      }
    }
    function setFunction(x, y, dark) {
      modules[y][x] = dark;
      isFunction[y][x] = true;
    }

    for (i = 0; i < size; i++) {
      setFunction(6, i, i % 2 === 0);
      setFunction(i, 6, i % 2 === 0);
    }
    function finder(x, y) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          var xx = x + dx;
          var yy = y + dy;
          if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFunction(xx, yy, dist !== 2 && dist !== 4);
        }
      }
    }
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    var align = alignmentPositions(ver, size);
    var last = align.length - 1;
    for (i = 0; i < align.length; i++) {
      for (j = 0; j < align.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
        for (var ay = -2; ay <= 2; ay++) {
          for (var ax = -2; ax <= 2; ax++) setFunction(align[i] + ax, align[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
        }
      }
    }

    function drawFormat(mask) {
      var value = (FORMAT_LEVEL_M << 3) | mask;
      var rem = value;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var f = ((value << 10) | rem) ^ 0x5412;
      function bit(n) {
        return ((f >>> n) & 1) !== 0;
      }
      for (k = 0; k <= 5; k++) setFunction(8, k, bit(k));
      setFunction(8, 7, bit(6));
      setFunction(8, 8, bit(7));
      setFunction(7, 8, bit(8));
      for (k = 9; k < 15; k++) setFunction(14 - k, 8, bit(k));
      for (k = 0; k < 8; k++) setFunction(size - 1 - k, 8, bit(k));
      for (k = 8; k < 15; k++) setFunction(8, size - 15 + k, bit(k));
      setFunction(8, size - 8, true); // the dark module
    }
    drawFormat(0); // reserves the area; drawn again with the real mask below

    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      var versionBits = (ver << 12) | rem;
      for (i = 0; i < 18; i++) {
        var on = ((versionBits >>> i) & 1) !== 0;
        var a = size - 11 + (i % 3);
        var b = Math.floor(i / 3);
        setFunction(a, b, on);
        setFunction(b, a, on);
      }
    }

    // data, in the zigzag order
    var n = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!isFunction[y][x] && n < codewords.length * 8) {
            modules[y][x] = ((codewords[n >>> 3] >>> (7 - (n & 7))) & 1) !== 0;
            n++;
          }
        }
      }
    }

    // mask (pattern 2: x % 3 == 0)
    for (y = 0; y < size; y++) {
      for (x = 0; x < size; x++) {
        if (!isFunction[y][x] && x % 3 === 0) modules[y][x] = !modules[y][x];
      }
    }
    drawFormat(MASK);
    return modules;
  }

  /** SVG of the QR code (dark modules on white, with the 4-module quiet zone). */
  function svg(text) {
    var modules = encode(text);
    if (!modules) return '';
    var size = modules.length;
    var path = '';
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        if (modules[y][x]) path += 'M' + (x + 4) + ',' + (y + 4) + 'h1v1h-1z';
      }
    }
    var full = size + 8;
    return (
      '<svg class="qr" viewBox="0 0 ' +
      full +
      ' ' +
      full +
      '" shape-rendering="crispEdges" aria-hidden="true"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="' +
      path +
      '"/></svg>'
    );
  }

  PW.QR = { encode: encode, svg: svg };
})();
