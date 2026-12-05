/* ═══════════════════════════════════════════════════════════════
   PATRICK MILHAUPT — BRAND CHART SYSTEM   v1.0
   charts/plotly-brand.js   →   the canonical Plotly theme

   ONE chart look for the whole practice. Charts are ALWAYS rendered
   in the dark navy style — on web, in digital marketing, AND when
   embedded inside light / print materials. A data graphic is a
   "lit instrument panel" against navy theatre; it never inverts.

   Visual DNA (mirrors the Lake Forest reference):
   - Deep navy plotting field. Hairline grid. No chart junk.
   - SUPPLY series are translucent filled areas in brand slate, pearl
     and gold — "shaded overlays of different data sets" stacked front
     to back, largest in back.
   - DEMAND series are bright signal LINES (ivory and champagne) that
     ride a secondary right-hand axis.
   - Faint centered Sotheby's wordmark watermark behind the field.
   - Jost for labels and ticks; Cormorant Garamond for display figures.

   USAGE
   ─────
   <script src="https://cdn.plot.ly/plotly-2.35.2.min.js"></script>
   <script src="charts/plotly-brand.js"></script>
   ...
   const C = window.BrandCharts;
   Plotly.newPlot(el,
     [ C.area('Homes For Sale', x, y, 'neutral'),
       C.area('New Listings',  x, y, 'blue'),
       C.area('Under Contract',x, y, 'teal'),
       C.line('Months Supply', x, y, 'yellow', { axis: 'right' }),
       C.line('Shows Per Listing', x, y, 'pink', { axis: 'right' }) ],
     C.layout({
       title: 'Lake Forest Housing Supply & Demand<br><sub>($1,195,000 or Greater)</sub>',
       y:  { title: '', range: [0, 250] },
       y2: { title: '', range: [0, 8] },
       watermark: { src: '../assets/logos/wordmark-white-xl.png' }
     }),
     C.config
   );
   ═══════════════════════════════════════════════════════════════ */

(function () {

  /* ─── TOKENS ─────────────────────────────────────────────────── */
  const TOKEN = {
    paper:    '#0B1626',   /* page behind the plot — deepest navy */
    plot:     '#13273F',   /* the plotting field */
    grid:     'rgba(243,237,226,0.055)',
    gridStrong:'rgba(243,237,226,0.09)',
    zero:     'rgba(243,237,226,0.14)',
    axis:     'rgba(243,237,226,0.14)',
    tick:     '#97A3B8',   /* tick labels */
    title:    '#F3EDE2',
    legend:   '#CDD3DD',
    fontSans: "Jost, 'Helvetica Neue', Arial, sans-serif",
    fontMono: "Jost, sans-serif",
  };

  /* SERIES PALETTE
     Fills are brand-toned (slate / pearl / gold). Lines are the
     two bright SIGNAL colors, ivory and champagne,
     reserved exclusively for demand / ratio series.                  */
  const SERIES = {
    neutral: { line: 'rgba(143,160,186,0.65)', fill: 'rgba(95,118,153,0.22)'  }, /* Homes For Sale */
    blue:    { line: 'rgba(197,206,220,0.9)',  fill: 'rgba(197,206,220,0.16)' }, /* New Listings   */
    teal:    { line: 'rgba(194,162,101,0.95)', fill: 'rgba(160,126,69,0.28)'  }, /* Under Contract (gold; key kept for callers) */
    indigo:  { line: 'rgba(143,160,186,0.9)',  fill: 'rgba(95,118,153,0.26)'  }, /* alt supply     */
    gold:    { line: 'rgba(227,207,159,0.95)', fill: 'rgba(194,162,101,0.22)' }, /* hero highlight */
    /* bright signal LINES (no fill) — demand */
    pink:    { line: '#F7F3EA', fill: 'rgba(247,243,234,0.08)' },                /* Shows Per Listing (ivory) */
    yellow:  { line: '#E3CF9F', fill: 'rgba(227,207,159,0.10)' },                /* Months Supply (champagne) */
  };

  /* ─── TRACE BUILDERS ─────────────────────────────────────────── */

  /* A translucent SUPPLY area, filled to zero. Stack largest first. */
  function area(name, x, y, tone, opts) {
    opts = opts || {};
    const c = SERIES[tone] || SERIES.neutral;
    return Object.assign({
      type: 'scatter', mode: 'lines', name: name,
      x: x, y: y,
      fill: 'tozeroy', fillcolor: c.fill,
      line: { color: c.line, width: opts.width || 1.25, shape: opts.shape || 'spline', smoothing: 1.3 },
      yaxis: opts.axis === 'right' ? 'y2' : 'y',
      hovertemplate: '%{fullData.name}: <b>%{y}</b><extra></extra>',
    }, opts.trace || {});
  }

  /* A bright DEMAND line, no fill. Rides the right axis by default.  */
  function line(name, x, y, tone, opts) {
    opts = opts || {};
    const c = SERIES[tone] || SERIES.pink;
    return Object.assign({
      type: 'scatter', mode: 'lines', name: name,
      x: x, y: y,
      line: { color: c.line, width: opts.width || 3, shape: opts.shape || 'spline', smoothing: 1.3 },
      yaxis: opts.axis === 'left' ? 'y' : 'y2',
      hovertemplate: '%{fullData.name}: <b>%{y}</b><extra></extra>',
    }, opts.trace || {});
  }

  /* Vertical bars (e.g. lead-time, single-axis comparisons).         */
  function bars(name, x, y, tone, opts) {
    opts = opts || {};
    const c = SERIES[tone] || SERIES.blue;
    return Object.assign({
      type: 'bar', name: name, x: x, y: y,
      marker: {
        color: c.fill, line: { color: c.line, width: 1 },
      },
      yaxis: opts.axis === 'right' ? 'y2' : 'y',
      hovertemplate: '%{fullData.name}: <b>%{y}</b><extra></extra>',
    }, opts.trace || {});
  }

  /* ─── WATERMARK ──────────────────────────────────────────────── */
  /* Faint centered wordmark behind the plotting field. Pass a src
     (white wordmark PNG). Returns a layout.images[] entry.           */
  function watermark(o) {
    o = o || {};
    if (!o.src) return null;
    return {
      source: o.src,
      xref: 'paper', yref: 'paper',
      x: 0.5, y: 0.5, sizex: o.sizex || 0.62, sizey: o.sizey || 0.62,
      xanchor: 'center', yanchor: 'middle',
      sizing: 'contain', opacity: o.opacity != null ? o.opacity : 0.05,
      layer: 'below',
    };
  }

  /* ─── AXIS FACTORY ───────────────────────────────────────────── */
  function axis(spec, isRight) {
    spec = spec || {};
    return {
      title: spec.title != null ? { text: spec.title, font: { family: TOKEN.fontSans, size: 12, color: TOKEN.tick } } : undefined,
      range: spec.range,
      showgrid: spec.showgrid != null ? spec.showgrid : !isRight,
      gridcolor: TOKEN.grid, gridwidth: 1,
      zeroline: true, zerolinecolor: TOKEN.zero, zerolinewidth: 1,
      showline: false,
      tickfont: { family: TOKEN.fontMono, size: 11, color: TOKEN.tick },
      tickcolor: TOKEN.axis, ticklen: 4,
      tickformat: spec.tickformat,
      dtick: spec.dtick,
      overlaying: isRight ? 'y' : undefined,
      side: isRight ? 'right' : 'left',
      anchor: isRight ? 'x' : undefined,
      automargin: true,
    };
  }

  /* ─── LAYOUT ─────────────────────────────────────────────────── */
  function layout(o) {
    o = o || {};
    const images = [];
    const wm = watermark(o.watermark);
    if (wm) images.push(wm);

    const L = {
      paper_bgcolor: TOKEN.paper,
      plot_bgcolor:  TOKEN.plot,
      font: { family: TOKEN.fontSans, color: TOKEN.tick, size: 12 },
      title: o.title ? {
        text: o.title,
        font: { family: TOKEN.fontSans, size: 20, color: TOKEN.title, weight: 700 },
        x: 0.5, xanchor: 'center', y: 0.95, yanchor: 'top',
      } : undefined,
      margin: Object.assign({ l: 56, r: 56, t: o.title ? 84 : 28, b: 64 }, o.margin || {}),
      xaxis: {
        showgrid: true, gridcolor: TOKEN.grid, gridwidth: 1,
        zeroline: false, showline: false,
        tickfont: { family: TOKEN.fontSans, size: 11, color: TOKEN.tick },
        tickcolor: TOKEN.axis, ticklen: 4,
        type: o.x && o.x.type ? o.x.type : undefined,
        dtick: o.x && o.x.dtick, tickformat: o.x && o.x.tickformat,
        range: o.x && o.x.range,
        automargin: true,
      },
      yaxis:  axis(o.y, false),
      images: images,
      hovermode: 'x unified',
      hoverlabel: {
        bgcolor: 'rgba(11,22,38,0.94)', bordercolor: 'rgba(227,207,159,0.30)',
        font: { family: TOKEN.fontMono, size: 12, color: '#F3EDE2' },
      },
      legend: {
        orientation: 'h', x: 0.5, xanchor: 'center', y: -0.14, yanchor: 'top',
        font: { family: TOKEN.fontSans, size: 12, color: TOKEN.legend },
        bgcolor: 'rgba(0,0,0,0)',
        itemsizing: 'constant',
      },
      showlegend: o.showlegend !== false,
      barmode: o.barmode,
      bargap: o.bargap,
    };
    if (o.y2) L.yaxis2 = axis(o.y2, true);
    return Object.assign(L, o.layout || {});
  }

  /* ─── CONFIG ─────────────────────────────────────────────────── */
  const config = {
    displayModeBar: false,
    responsive: true,
    scrollZoom: false,
    doubleClick: false,
  };

  /* ─── PUBLIC API ─────────────────────────────────────────────── */
  window.BrandCharts = {
    TOKEN, SERIES,
    area, line, bars, watermark, axis, layout, config,
    /* convenience one-shot */
    draw: function (el, traces, opts) {
      return Plotly.newPlot(el, traces, layout(opts), config);
    },
  };
})();
