// Draws the sales map and the saves chart from the page's own data files, and runs the page's small behaviours.
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var el = function (tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  // ───────── Scroll: the progress hairline and the line down the fifty steps ─────────
  var progress = $('#progress');
  var spine = $('#spine');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    if (progress) progress.style.transform = 'scaleX(' + (max > 0 ? clamp(window.scrollY / max, 0, 1) : 0) + ')';
    if (spine && !reduce) {
      var r = spine.getBoundingClientRect();
      spine.style.setProperty('--p', clamp((window.innerHeight * 0.72 - r.top) / r.height, 0, 1).toFixed(4));
    }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  // ───────── Small generated marks: step pips and the 32-dot rows ─────────
  $$('[data-pips]').forEach(function (box) {
    for (var i = 0; i < +box.dataset.pips; i++) box.appendChild(el('i'));
  });
  $$('.dots[data-on]').forEach(function (box) {
    var on = +box.dataset.on;
    for (var i = 0; i < 32; i++) {
      var dot = el('i', i < on ? 'f' : '');
      dot.style.setProperty('--i', i);
      box.appendChild(dot);
    }
  });

  // ───────── Arrival: play an entrance once, just before an element scrolls into view ─────────
  var arrivals = [];
  function onArrive(node, fn) { arrivals.push([node, fn]); if (io) io.observe(node); }
  var io = null;
  if ('IntersectionObserver' in window && !reduce) {
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        arrivals.forEach(function (pair) { if (pair[0] === entry.target) pair[1](entry.target); });
      });
    }, { rootMargin: '0px 0px 14% 0px' });
  }
  $$('.rv').forEach(function (node) {
    onArrive(node, function (n) { n.classList.add('in'); });
  });
  $$('[data-count]').forEach(function (node) {
    onArrive(node, function (n) {
      var target = +n.dataset.count;
      var t0 = performance.now();
      var ms = 1700;
      (function step(now) {
        var p = clamp((now - t0) / ms, 0, 1);
        n.textContent = fmt(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(step); else n.textContent = fmt(target);
      })(t0);
    });
  });

  // ───────── The sales record ─────────
  var EPOCH = Date.UTC(2007, 0, 1);
  var FIRST_YEAR = 2007;
  var LAST_YEAR = 2026;
  var KX = Math.cos(42.185 * Math.PI / 180);
  var YEAR_START = [];
  for (var yy = FIRST_YEAR; yy <= LAST_YEAR + 1; yy++) YEAR_START.push(Math.round((Date.UTC(yy, 0, 1) - EPOCH) / 864e5));

  // Two file shapes. "day,price_k,lat,lng" is one row per sale as recorded. "day,band,lat,lng" is the public
  // shape: the price is one of four ranges, the day keeps only the year, and the place is within a block.
  var BAND_PRICE = [500, 1500, 2500, 3500];
  var BAND_TEXT = ['Under $1 million', '$1 million to $2 million', '$2 million to $3 million', '$3 million and up'];
  function parseSales(text) {
    var lines = text.split('\n');
    var n = 0;
    var i;
    for (i = 1; i < lines.length; i++) if (lines[i]) n++;
    var banded = lines[0].split(',')[1] === 'band';
    var d = {
      n: n,
      banded: banded,
      day: new Uint16Array(n), price: new Uint16Array(n), cls: new Uint8Array(n),
      x: new Float32Array(n), y: new Float32Array(n),
      pre: [new Uint16Array(n + 1), new Uint16Array(n + 1), new Uint16Array(n + 1), new Uint16Array(n + 1)],
      end: []
    };
    var lat = new Uint16Array(n);
    var lng = new Uint16Array(n);
    var k = 0;
    var loLat = 1e9, hiLat = -1e9, loLng = 1e9, hiLng = -1e9;
    for (i = 1; i < lines.length; i++) {
      if (!lines[i]) continue;
      var f = lines[i].split(',');
      d.day[k] = +f[0];
      d.price[k] = banded ? BAND_PRICE[+f[1]] : +f[1];
      lat[k] = +f[2];
      lng[k] = +f[3];
      if (lat[k] < loLat) loLat = lat[k];
      if (lat[k] > hiLat) hiLat = lat[k];
      if (lng[k] < loLng) loLng = lng[k];
      if (lng[k] > hiLng) hiLng = lng[k];
      k++;
    }
    d.box = { loLat: loLat, hiLat: hiLat, loLng: loLng, hiLng: hiLng };
    d.aspect = ((hiLng - loLng) * KX) / (hiLat - loLat);
    for (i = 0; i < n; i++) {
      d.x[i] = (lng[i] - loLng) / (hiLng - loLng);
      d.y[i] = (hiLat - lat[i]) / (hiLat - loLat);
      var c = d.price[i] < 1000 ? 0 : d.price[i] < 2000 ? 1 : d.price[i] < 3000 ? 2 : 3;
      d.cls[i] = c;
      for (var q = 0; q < 4; q++) d.pre[q][i + 1] = d.pre[q][i] + (q === c ? 1 : 0);
    }
    // Rows are in date order, so "through the end of year Y" is a prefix of the file.
    var j = 0;
    for (var y = 0; y <= LAST_YEAR - FIRST_YEAR; y++) {
      while (j < n && d.day[j] < YEAR_START[y + 1]) j++;
      d.end.push(j);
    }
    return d;
  }

  function yearOfDay(day) {
    var y = 0;
    while (y < YEAR_START.length - 2 && day >= YEAR_START[y + 1]) y++;
    return FIRST_YEAR + y;
  }
  function upperBound(arr, n, value) {
    var lo = 0, hi = n;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (arr[mid] <= value) lo = mid + 1; else hi = mid; }
    return lo;
  }

  var VILLAGES = [
    ['Lake Bluff', 42.283, -87.826, ''],
    ['Lake Forest', 42.243, -87.806, ''],
    ['Highland Park', 42.186, -87.776, ''],
    ['Glencoe', 42.137, -87.787, 'r'],
    ['Winnetka', 42.108, -87.763, 'r'],
    ['Kenilworth', 42.0885, -87.771, 'r'],
    ['Wilmette', 42.071, -87.769, 'r'],
    ['Lake Michigan', 42.226, -87.727, 'lake']
  ];
  // Fill, radius at a 390px-wide map, in price order so the costliest sales draw last and sit on top.
  var DOT = [
    ['rgba(68,104,159,.62)', 0.82],
    ['rgba(100,153,232,.8)', 1.02],
    ['rgba(198,215,242,.94)', 1.28],
    ['rgba(240,208,134,1)', 1.55]
  ];
  var PAD = 0.045;

  function MapView(root, d) {
    this.root = root;
    this.d = d;
    this.stage = $('[data-stage]', root);
    this.base = $('canvas[data-base]', root);
    this.top = $('canvas[data-top]', root);
    this.end = d.n;
    this.cls = -1;
    this.raf = 0;
    this.stage.style.aspectRatio = d.aspect.toFixed(4);
    this.placeLabels();
    this.resize();
  }
  MapView.prototype.placeLabels = function () {
    var box = $('[data-labels]', this.root);
    var b = this.d.box;
    VILLAGES.forEach(function (v) {
      var nx = ((v[2] + 87.94) * 20000 - b.loLng) / (b.hiLng - b.loLng);
      var ny = (b.hiLat - (v[1] - 42.04) * 20000) / (b.hiLat - b.loLat);
      var s = el('span', v[3], v[0]);
      s.style.left = ((PAD + nx * (1 - 2 * PAD)) * 100).toFixed(2) + '%';
      s.style.top = ((PAD + ny * (1 - 2 * PAD)) * 100).toFixed(2) + '%';
      box.appendChild(s);
    });
  };
  MapView.prototype.resize = function () {
    var r = this.stage.getBoundingClientRect();
    if (!r.width) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = r.width;
    this.h = r.height;
    this.k = clamp(r.width / 390, 0.85, 1.5);
    var self = this;
    [this.base, this.top].forEach(function (c) {
      c.width = Math.round(self.w * dpr);
      c.height = Math.round(self.h * dpr);
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    this.draw();
  };
  MapView.prototype.px = function (i) { return this.w * (PAD + this.d.x[i] * (1 - 2 * PAD)); };
  MapView.prototype.py = function (i) { return this.h * (PAD + this.d.y[i] * (1 - 2 * PAD)); };
  MapView.prototype.clear = function () {
    this.base.getContext('2d').clearRect(0, 0, this.w, this.h);
    this.top.getContext('2d').clearRect(0, 0, this.w, this.h);
  };
  MapView.prototype.paint = function (c, from, to) {
    if (this.cls !== -1 && this.cls !== c) return;
    var d = this.d;
    var ctx = (c === 3 ? this.top : this.base).getContext('2d');
    var r = DOT[c][1] * this.k;
    var i;
    if (c === 3) {
      // The story marks: a soft gilt halo under each sale of $3 million and up.
      ctx.fillStyle = 'rgba(232,199,122,.07)';
      for (i = from; i < to; i++) {
        if (d.cls[i] !== 3) continue;
        ctx.beginPath(); ctx.arc(this.px(i), this.py(i), r * 2.7, 0, 6.2832); ctx.fill();
      }
    }
    ctx.fillStyle = DOT[c][0];
    for (i = from; i < to; i++) {
      if (d.cls[i] !== c) continue;
      ctx.beginPath(); ctx.arc(this.px(i), this.py(i), r, 0, 6.2832); ctx.fill();
    }
  };
  MapView.prototype.draw = function () {
    this.clear();
    for (var c = 0; c < 4; c++) this.paint(c, 0, this.end);
  };
  MapView.prototype.count = function (idx) {
    return this.cls === -1 ? idx : this.d.pre[this.cls][idx];
  };
  MapView.prototype.stop = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  };
  // Draw the sales in the order they closed; each year takes the same time.
  MapView.prototype.play = function (ms, onTick, onDone) {
    var self = this;
    var d = this.d;
    var lastDay = d.day[d.n - 1];
    var drawn = 0;
    var t0 = 0;
    this.stop();
    this.end = 0;
    this.clear();
    function frame(now) {
      if (!t0) t0 = now;
      var p = clamp((now - t0) / ms, 0, 1);
      var idx = p >= 1 ? d.n : upperBound(d.day, d.n, p * lastDay);
      if (idx > drawn) {
        for (var c = 0; c < 4; c++) self.paint(c, drawn, idx);
        drawn = idx;
        self.end = idx;
      }
      onTick(idx, yearOfDay(p * lastDay));
      if (p < 1) { self.raf = requestAnimationFrame(frame); return; }
      self.raf = 0;
      self.draw();
      if (onDone) onDone();
    }
    this.raf = requestAnimationFrame(frame);
  };
  MapView.prototype.hit = function (mx, my) {
    var best = -1;
    var bd = 20 * 20;
    for (var i = 0; i < this.end; i++) {
      if (this.cls !== -1 && this.d.cls[i] !== this.cls) continue;
      var dx = this.px(i) - mx;
      var dy = this.py(i) - my;
      var dist = dx * dx + dy * dy - this.d.cls[i] * 14;
      if (dist < bd) { bd = dist; best = i; }
    }
    return best;
  };

  function priceText(k) {
    if (k >= 1000) return '$' + (k / 1000).toFixed(2) + ' million';
    return '$' + fmt(Math.round(k / 10) * 10000);
  }
  function monthText(day) {
    return new Date(EPOCH + day * 864e5).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  function placeTip(tip, stage, x, y) {
    tip.hidden = false;
    var w = stage.clientWidth;
    var half = tip.offsetWidth / 2 + 6;
    tip.style.left = clamp(x, half, w - half) + 'px';
    tip.style.top = y + 'px';
    tip.style.transform = y < tip.offsetHeight + 24 ? 'translate(-50%, 16px)' : '';
  }

  function startMaps(d) {
    var heroRoot = $('#hero-map');
    var labRoot = $('#lab-map');
    var hero = new MapView(heroRoot, d);
    var lab = new MapView(labRoot, d);
    var heroYear = $('[data-year]', heroRoot);
    var heroN = $('[data-n]', heroRoot);
    if (!reduce) {
      hero.play(8200, function (idx, year) {
        heroYear.textContent = year;
        heroN.textContent = fmt(idx);
      }, function () {
        heroYear.textContent = LAST_YEAR;
        heroN.textContent = fmt(d.n);
      });
    }

    // The interactive map.
    var yearEl = $('[data-year]', labRoot);
    var nEl = $('[data-n]', labRoot);
    var nLabel = $('[data-nlabel]', labRoot);
    var range = $('#year-range');
    var bars = $('[data-bars]', labRoot);
    var playBtn = $('#play-years');
    var tip = $('[data-tip]', labRoot);
    var ring = $('[data-ring]', labRoot);
    var LABELS = ['sales under $1M', 'sales, $1M to $2M', 'sales, $2M to $3M', 'sales at $3M and up'];
    var maxYear = 0;
    var y;
    for (y = 0; y < d.end.length; y++) maxYear = Math.max(maxYear, d.end[y] - (y ? d.end[y - 1] : 0));
    for (y = 0; y < d.end.length; y++) {
      var bar = el('span', 'on');
      bar.style.height = (((d.end[y] - (y ? d.end[y - 1] : 0)) / maxYear) * 100).toFixed(1) + '%';
      bars.appendChild(bar);
    }
    function clearPick() { tip.hidden = true; ring.hidden = true; }
    function readout(idx, year) {
      yearEl.textContent = year;
      nEl.textContent = fmt(lab.count(idx));
      nLabel.textContent = lab.cls === -1 ? 'sales on record' : LABELS[lab.cls];
      $$('span', bars).forEach(function (b, k) { b.classList.toggle('on', FIRST_YEAR + k <= year); });
    }
    function setYear(year) {
      lab.stop();
      playBtn.disabled = false;
      lab.end = d.end[year - FIRST_YEAR];
      lab.draw();
      range.value = year;
      range.setAttribute('aria-valuetext', 'Through ' + year);
      readout(lab.end, year);
      clearPick();
    }
    range.addEventListener('input', function () { setYear(+range.value); });
    $$('.chip[data-cls]', labRoot).forEach(function (chip) {
      chip.addEventListener('click', function () {
        lab.cls = +chip.dataset.cls;
        $$('.chip[data-cls]', labRoot).forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('on', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (lab.raf) return; // a running replay picks the new filter up on its next frame
        lab.draw();
        readout(lab.end, +range.value);
        clearPick();
      });
    });
    playBtn.addEventListener('click', function () {
      clearPick();
      if (reduce) { setYear(LAST_YEAR); return; }
      playBtn.disabled = true;
      lab.play(9000, function (idx, year) {
        range.value = year;
        readout(idx, year);
      }, function () {
        playBtn.disabled = false;
        setYear(LAST_YEAR);
      });
    });
    function pick(ev) {
      var r = lab.stage.getBoundingClientRect();
      var i = lab.hit(ev.clientX - r.left, ev.clientY - r.top);
      if (i < 0) { clearPick(); return; }
      var x = lab.px(i), yPos = lab.py(i);
      ring.hidden = false;
      ring.style.left = x + 'px';
      ring.style.top = yPos + 'px';
      tip.textContent = d.banded
        ? BAND_TEXT[d.cls[i]] + ' · ' + yearOfDay(d.day[i])
        : priceText(d.price[i]) + ' · ' + monthText(d.day[i]);
      placeTip(tip, lab.stage, x, yPos);
    }
    lab.stage.addEventListener('click', pick);
    lab.stage.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse') pick(ev); });
    lab.stage.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') clearPick(); });

    // The same record as a table.
    var table = el('table');
    var head = el('tr');
    ['Year', 'All sales', '$1M and up', '$3M and up'].forEach(function (t) { head.appendChild(el('th', '', t)); });
    table.appendChild(head);
    for (y = 0; y < d.end.length; y++) {
      var a = y ? d.end[y - 1] : 0, b = d.end[y];
      var row = el('tr');
      [String(FIRST_YEAR + y), fmt(b - a),
        fmt((d.pre[1][b] + d.pre[2][b] + d.pre[3][b]) - (d.pre[1][a] + d.pre[2][a] + d.pre[3][a])),
        fmt(d.pre[3][b] - d.pre[3][a])].forEach(function (t) { row.appendChild(el('td', '', t)); });
      table.appendChild(row);
    }
    $('[data-table]', labRoot).appendChild(table);

    var resizeTimer = 0;
    var lastW = window.innerWidth;
    window.addEventListener('resize', function () {
      if (window.innerWidth === lastW) return; // phones fire resize when the address bar hides; the map does not change
      lastW = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        hero.stop(); hero.end = d.n; heroYear.textContent = LAST_YEAR; heroN.textContent = fmt(d.n); hero.resize();
        lab.resize();
        clearPick();
      }, 150);
    });
    window.__pres = { sales: d };
  }

  var dataVersion = document.querySelector('meta[name="pres:v"]');
  var dataBase = document.querySelector('meta[name="pres:base"]');
  fetch((dataBase ? dataBase.content : '') + 'data/sales.csv' + (dataVersion ? '?v=' + encodeURIComponent(dataVersion.content) : ''))
    .then(function (r) { if (!r.ok) throw new Error('sales ' + r.status); return r.text(); })
    .then(function (text) { startMaps(parseSales(text)); })
    .catch(function (err) {
      $$('.map-stage').forEach(function (stage) {
        stage.appendChild(el('p', 'map-msg', 'The sales map could not be loaded. Please reload the page.'));
      });
      if (window.console) console.error(err);
    });

  // ───────── The signal: saves by day on market ─────────
  function parseListings(raw) {
    return raw.split('|').filter(Boolean).map(function (rec) {
      return {
        flag: rec.charAt(0),
        pts: rec.slice(1).split('.').filter(Boolean).map(function (t) { return [parseInt(t.charAt(0), 36), +t.slice(1)]; })
      };
    });
  }
  function median(values) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function SavesChart(root, listings) {
    this.root = root;
    this.plot = $('[data-plot]', root);
    this.canvas = $('canvas', this.plot);
    this.axes = $('[data-axes]', this.plot);
    this.tip = $('[data-tip]', this.plot);
    this.all = listings;
    this.group = 'all';
    this.pick = null;
    this.wipe = 1;
    // Medians by day for each group, where at least eight listings have a reading that day.
    // The quick group is defined by its first 14 days, so its median stops there.
    var byDay = { '1': {}, '0': {} };
    listings.forEach(function (l) {
      if (!byDay[l.flag]) return;
      l.pts.forEach(function (p) { (byDay[l.flag][p[0]] = byDay[l.flag][p[0]] || []).push(p[1]); });
    });
    this.med = { '1': [], '0': [] };
    this.n = { '1': {}, '0': {} };
    for (var g in byDay) {
      for (var day = 1; day <= 30; day++) {
        var v = byDay[g][day] || [];
        this.n[g][day] = v.length;
        if (v.length >= 8 && (g === '0' || day <= 14)) this.med[g].push([day, median(v)]);
      }
    }
    this.resize();
  }
  SavesChart.prototype.resize = function () {
    var r = this.plot.getBoundingClientRect();
    if (!r.width) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = r.width; this.h = r.height;
    this.m = { l: 40, r: 8, t: 22, b: 26 };
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.labels();
    this.draw();
  };
  SavesChart.prototype.x = function (day) { return this.m.l + ((day - 1) / 29) * (this.w - this.m.l - this.m.r); };
  SavesChart.prototype.y = function (v) {
    return this.m.t + (1 - Math.log(Math.max(v, 1)) / Math.log(1000)) * (this.h - this.m.t - this.m.b);
  };
  SavesChart.prototype.labels = function () {
    var self = this;
    this.axes.textContent = '';
    [1, 10, 100, 1000].forEach(function (v) {
      var s = el('span', 'y', fmt(v));
      s.style.left = self.m.l + 'px';
      s.style.top = self.y(v) + 'px';
      self.axes.appendChild(s);
    });
    [[1, 'Day 1'], [7, '7'], [14, '14'], [21, '21'], [30, '30']].forEach(function (t) {
      var s = el('span', 'x' + (t[0] === 1 ? ' first' : ''), t[1]);
      s.style.left = self.x(t[0]) + 'px';
      s.style.top = (self.h - self.m.b + 9) + 'px';
      self.axes.appendChild(s);
    });
    var title = el('span', 't', 'Saves on Zillow');
    title.style.left = '0px';
    title.style.top = '0px';
    this.axes.appendChild(title);
  };
  SavesChart.prototype.trace = function (l) {
    var ctx = this.ctx;
    var prev = -1;
    var run = 0;
    ctx.beginPath();
    for (var i = 0; i < l.pts.length; i++) {
      var p = l.pts[i];
      var X = this.x(p[0]), Y = this.y(p[1]);
      // A relisting resets the public count; start a new stroke there instead of drawing a cliff.
      if (i === 0 || p[1] < prev * 0.7) {
        if (run === 1) this.dotAt(l.pts[i - 1]);
        ctx.moveTo(X, Y);
        run = 1;
      } else {
        ctx.lineTo(X, Y);
        run++;
      }
      prev = p[1];
    }
    if (run === 1) this.dotAt(l.pts[l.pts.length - 1]);
    ctx.stroke();
  };
  SavesChart.prototype.dotAt = function (p) {
    var X = this.x(p[0]), Y = this.y(p[1]);
    this.ctx.moveTo(X - 0.9, Y);
    this.ctx.lineTo(X + 0.9, Y);
  };
  SavesChart.prototype.draw = function () {
    var ctx = this.ctx, self = this, m = this.m;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    // Recessive grid: decades only.
    ctx.lineWidth = 1;
    [1, 10, 100, 1000].forEach(function (v) {
      ctx.strokeStyle = v === 1 ? 'rgba(247,243,234,.3)' : 'rgba(247,243,234,.1)';
      var Y = Math.round(self.y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(m.l, Y); ctx.lineTo(self.w - m.r, Y); ctx.stroke();
    });
    ctx.strokeStyle = 'rgba(247,243,234,.3)';
    [1, 7, 14, 21, 30].forEach(function (day) {
      var X = Math.round(self.x(day)) + 0.5;
      ctx.beginPath(); ctx.moveTo(X, self.h - m.b); ctx.lineTo(X, self.h - m.b + 5); ctx.stroke();
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, m.l + (this.w - m.l - m.r) * this.wipe + 3, this.h);
    ctx.clip();
    var g = this.group;
    // Slower and undecided listings first, the quick ones over them.
    if (g !== '1') {
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(127,144,166,' + (g === '0' ? '.42' : '.3') + ')';
      this.all.forEach(function (l) { if (l.flag === '0' || (l.flag === '-' && g === 'all')) self.trace(l); });
    }
    if (g !== '0') {
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = 'rgba(100,153,232,' + (g === '1' ? '.62' : '.5') + ')';
      this.all.forEach(function (l) { if (l.flag === '1') self.trace(l); });
    }
    // Medians: dashed ivory for the longer group, one gilt line for the quick group.
    function path(pts) {
      var last = -9;
      ctx.beginPath();
      pts.forEach(function (p) {
        if (p[0] === last + 1) ctx.lineTo(self.x(p[0]), self.y(p[1])); else ctx.moveTo(self.x(p[0]), self.y(p[1]));
        last = p[0];
      });
    }
    ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(14,29,49,.75)';
    path(this.med['0']); ctx.stroke();
    path(this.med['1']); ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(247,243,234,.95)'; ctx.setLineDash([6, 5]);
    path(this.med['0']); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.8; ctx.strokeStyle = '#E8C77A';
    ctx.shadowColor = 'rgba(232,199,122,.55)'; ctx.shadowBlur = 12;
    path(this.med['1']); ctx.stroke();
    ctx.shadowBlur = 0;
    if (this.pick) {
      ctx.lineWidth = 2.2; ctx.strokeStyle = '#F7F3EA';
      this.trace(this.pick.l);
      ctx.fillStyle = '#F7F3EA';
      ctx.beginPath(); ctx.arc(this.x(this.pick.p[0]), this.y(this.pick.p[1]), 4, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  };
  SavesChart.prototype.shown = function (l) {
    return this.group === 'all' || l.flag === this.group;
  };
  SavesChart.prototype.hit = function (mx, my) {
    var best = null, bd = 22 * 22, self = this;
    this.all.forEach(function (l) {
      if (!self.shown(l)) return;
      l.pts.forEach(function (p) {
        var dx = self.x(p[0]) - mx, dy = self.y(p[1]) - my;
        var dist = dx * dx + dy * dy;
        if (dist < bd) { bd = dist; best = { l: l, p: p }; }
      });
    });
    return best;
  };
  SavesChart.prototype.playWipe = function () {
    var self = this, t0 = 0;
    this.wipe = 0;
    this.draw();
    requestAnimationFrame(function step(now) {
      if (!t0) t0 = now;
      var p = clamp((now - t0) / 2400, 0, 1);
      self.wipe = 1 - Math.pow(1 - p, 2.2);
      self.draw();
      if (p < 1) requestAnimationFrame(step);
    });
  };

  var savesRoot = $('#saves');
  if (savesRoot && window.ZILLOW) {
    var listings = parseListings(window.ZILLOW);
    var chart = new SavesChart(savesRoot, listings);
    var counts = { all: listings.length, '1': 0, '0': 0 };
    listings.forEach(function (l) { if (counts[l.flag] != null) counts[l.flag]++; });
    $$('[data-gn]', savesRoot).forEach(function (s) { s.textContent = counts[s.dataset.gn]; });
    var dayTwo = { '1': null, '0': null };
    ['1', '0'].forEach(function (g) { chart.med[g].forEach(function (p) { if (p[0] === 2) dayTwo[g] = p[1]; }); });
    if (dayTwo['1'] != null) $('[data-m1]', savesRoot).textContent = fmt(dayTwo['1']);
    if (dayTwo['0'] != null) $('[data-m0]', savesRoot).textContent = fmt(dayTwo['0']);

    $$('.chip[data-g]', savesRoot).forEach(function (chip) {
      chip.addEventListener('click', function () {
        chart.group = chip.dataset.g;
        chart.pick = null;
        chart.tip.hidden = true;
        $$('.chip[data-g]', savesRoot).forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('on', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        chart.draw();
      });
    });
    var OUTCOME = { '1': 'Under contract within 14 days', '0': 'Longer than 14 days', '-': 'Listed too recently to say' };
    var pickSave = function (ev) {
      var r = chart.plot.getBoundingClientRect();
      var found = chart.hit(ev.clientX - r.left, ev.clientY - r.top);
      chart.pick = found;
      chart.draw();
      if (!found) { chart.tip.hidden = true; return; }
      chart.tip.textContent = 'Day ' + found.p[0] + ' · ' + fmt(found.p[1]) + (found.p[1] === 1 ? ' save' : ' saves');
      chart.tip.appendChild(el('small', '', OUTCOME[found.l.flag]));
      placeTip(chart.tip, chart.plot, chart.x(found.p[0]), chart.y(found.p[1]));
    };
    chart.plot.addEventListener('click', pickSave);
    chart.plot.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse') pickSave(ev); });
    chart.plot.addEventListener('pointerleave', function (ev) {
      if (ev.pointerType !== 'mouse') return;
      chart.pick = null; chart.tip.hidden = true; chart.draw();
    });
    onArrive(chart.plot, function () { chart.playWipe(); });

    var mt = el('table');
    var mh = el('tr');
    ['Day', 'Within 14 days', 'Listings', 'Longer', 'Listings'].forEach(function (t) { mh.appendChild(el('th', '', t)); });
    mt.appendChild(mh);
    var slow = {};
    chart.med['0'].forEach(function (p) { slow[p[0]] = p[1]; });
    chart.med['1'].forEach(function (p) {
      if (slow[p[0]] == null) return;
      var row = el('tr');
      [String(p[0]), String(p[1]), String(chart.n['1'][p[0]]), String(slow[p[0]]), String(chart.n['0'][p[0]])]
        .forEach(function (t) { row.appendChild(el('td', '', t)); });
      mt.appendChild(row);
    });
    $('[data-mtable]', savesRoot).appendChild(mt);

    var chartW = window.innerWidth;
    window.addEventListener('resize', function () {
      if (window.innerWidth === chartW) return;
      chartW = window.innerWidth;
      chart.pick = null; chart.tip.hidden = true; chart.wipe = 1;
      chart.resize();
    });
    window.__chart = chart;
  }

  // ───────── Reels: native side-scrollers with Previous, Next and arrow keys ─────────
  $$('[data-reel]').forEach(function (box) {
    var track = $('[data-track]', box);
    var slides = $$(':scope > figure', track);
    var prev = $('[data-prev]', box);
    var next = $('[data-next]', box);
    var pos = $('[data-pos]', box);
    var current = 0;
    function nearest() {
      var mid = track.scrollLeft + track.clientWidth / 2;
      var best = 0, bd = Infinity;
      slides.forEach(function (s, i) {
        var dist = Math.abs(s.offsetLeft + s.offsetWidth / 2 - mid);
        if (dist < bd) { bd = dist; best = i; }
      });
      return best;
    }
    function sync() {
      current = nearest();
      pos.textContent = (current + 1) + ' of ' + slides.length;
      prev.disabled = current === 0;
      next.disabled = current === slides.length - 1;
    }
    function go(i) {
      var s = slides[clamp(i, 0, slides.length - 1)];
      track.scrollTo({ left: s.offsetLeft - (track.clientWidth - s.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    }
    var waiting = false;
    track.addEventListener('scroll', function () {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(function () { waiting = false; sync(); });
    }, { passive: true });
    prev.addEventListener('click', function () { go(current - 1); });
    next.addEventListener('click', function () { go(current + 1); });
    track.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') { ev.preventDefault(); go(current + 1); }
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(current - 1); }
    });
    sync();
  });

  // ───────── A screen at full size ─────────
  var lb = $('#lb');
  var lbImg = $('#lb-img');
  var lbCap = $('#lb-cap');
  function closeLb() { if (lb.open) { if (lb.close) lb.close(); else lb.removeAttribute('open'); } }
  $$('.phone[data-full]').forEach(function (btn) {
    var thumb = $('img', btn);
    btn.setAttribute('aria-label', 'Open at full size: ' + btn.dataset.cap);
    btn.addEventListener('click', function () {
      lbImg.src = btn.dataset.full;
      lbImg.alt = thumb ? thumb.alt : '';
      lbCap.textContent = btn.dataset.cap;
      $('.lb-body', lb).scrollTop = 0;
      if (lb.showModal) lb.showModal(); else lb.setAttribute('open', '');
    });
  });
  $('#lb-x').addEventListener('click', closeLb);
  lb.addEventListener('click', function (ev) { if (ev.target === lb) closeLb(); });
})();
