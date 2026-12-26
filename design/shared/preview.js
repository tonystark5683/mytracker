// Shared behaviour for the MyTracker design previews (A, B, D).
// Each page supplies its own markup and CSS; colours for charts come from
// CSS custom properties on the chart element, so this file has no styling.
// All data below is sample data.
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const css = (el, name, fallback) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

  // Tab bars: <nav class="tab" data-on="0">
  const tabs = [
    ['Today', '<path d="M3 11 12 4l9 7v9H3z"/>'],
    ['Health', '<path d="M3 12h4l2-5 4 10 2-5h6"/>'],
    ['Alerts', '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'],
    ['Band', '<rect x="8" y="3" width="8" height="18" rx="3"/>']
  ];
  $$('.tab').forEach(t => {
    t.innerHTML = tabs.map(([n, d], i) => `<span class="${i === +t.dataset.on ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${n}</span>`).join('');
  });

  // Rings: <circle class="rg" data-p="0.78">
  $$('.rg').forEach(c => {
    const len = 2 * Math.PI * c.r.baseVal.value;
    c.style.strokeDasharray = len;
    c.style.strokeDashoffset = len * (1 - c.dataset.p);
    c.style.setProperty('--c', len);
  });

  // Count-up numbers: <span data-n="7812">
  function count() {
    $$('[data-n]').forEach(el => {
      const end = +el.dataset.n;
      if (reduce) { el.textContent = fmt(end); return; }
      const t0 = performance.now();
      const step = t => {
        const k = Math.min(1, (t - t0) / 1000);
        el.textContent = fmt(end * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // Heart-rate chart: <div class="chart" id="hr"><svg height="160"></svg><div class="tip"></div></div>
  // CSS vars on #hr: --line, --fill, --grid, --text, --dot, --dot-ring
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hr = Array.from({ length: 48 }, (_, i) => {
    const h = i / 2;
    let base = h < 7 ? 56 : h < 9 ? 78 : h < 18 ? 74 : 68;
    if (h >= 18 && h < 19) base = 118 + rnd() * 23;
    return { h, v: Math.round(base + (rnd() - 0.5) * 10) };
  });
  const hrBox = $('#hr');
  if (hrBox) {
    const svg = $('svg', hrBox), tip = $('.tip', hrBox);
    const draw = () => {
      const w = svg.clientWidth, h = +svg.getAttribute('height') || 160, pl = 26, pb = 18, pt = 6;
      const line = css(hrBox, '--line', '#111'), fill = css(hrBox, '--fill', 'transparent');
      const grid = css(hrBox, '--grid', '#8884'), text = css(hrBox, '--text', '#888');
      const dot = css(hrBox, '--dot', line), ring = css(hrBox, '--dot-ring', '#fff');
      const x = i => pl + (i / (hr.length - 1)) * (w - pl - 4);
      const y = v => pt + (1 - (v - 40) / (150 - 40)) * (h - pt - pb);
      const d = hr.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      const g = [60, 100, 140].map(v => `<line x1="${pl}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${grid}" stroke-dasharray="3 3"/><text x="0" y="${y(v) + 4}" fill="${text}" font-size="10" font-weight="600">${v}</text>`).join('');
      const xl = [[0, '12am'], [6, '6am'], [12, '12pm'], [18, '6pm']].map(([t, l]) => `<text x="${x(t * 2)}" y="${h - 3}" fill="${text}" font-size="10" font-weight="600" text-anchor="middle">${l}</text>`).join('');
      svg.innerHTML = `${g}${xl}<path d="${d}L${x(hr.length - 1)},${h - pb}L${pl},${h - pb}Z" fill="${fill}"/><path class="line" d="${d}" fill="none" stroke="${line}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><line class="cx" y1="${pt}" y2="${h - pb}" stroke="${text}" stroke-width="1.2" visibility="hidden"/><circle class="cd" r="6" fill="${dot}" stroke="${ring}" stroke-width="2.5" visibility="hidden"/>`;
      const path = $('.line', svg), len = path.getTotalLength();
      path.style.strokeDasharray = len;
      path.style.setProperty('--len', len);
      svg.onpointermove = e => {
        const r = svg.getBoundingClientRect();
        const i = Math.max(0, Math.min(hr.length - 1, Math.round(((e.clientX - r.left - pl) / (w - pl - 4)) * (hr.length - 1))));
        const p = hr[i], cx = $('.cx', svg), cd = $('.cd', svg);
        cx.setAttribute('x1', x(i)); cx.setAttribute('x2', x(i)); cx.setAttribute('visibility', 'visible');
        cd.setAttribute('cx', x(i)); cd.setAttribute('cy', y(p.v)); cd.setAttribute('visibility', 'visible');
        const hh = Math.floor(p.h);
        tip.innerHTML = `<b>${p.v} bpm</b><br>${(hh % 12) || 12}:${p.h % 1 ? '30' : '00'} ${hh < 12 ? 'am' : 'pm'}`;
        tip.style.left = x(i) + 'px'; tip.style.top = y(p.v) + 'px'; tip.style.opacity = 1;
      };
      svg.onpointerleave = () => {
        tip.style.opacity = 0;
        $$('.cx,.cd', svg).forEach(n => n.setAttribute('visibility', 'hidden'));
      };
    };
    const hrRo = new ResizeObserver(draw);
    hrRo.observe(svg);
    document.addEventListener('mt:theme', draw);
  }

  // Step bars: <div class="chart"><div class="bars" id="bars" data-h="100"></div><div class="tip"></div></div>
  const barsEl = $('#bars');
  if (barsEl) {
    const days = [['M', 9120], ['T', 6340], ['W', 8410], ['T', 5230], ['F', 10850], ['S', 4230], ['S', 7812]];
    const full = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const goal = 8000, max = 12000, H = +barsEl.dataset.h || 100, tip = $('.tip', barsEl.parentElement);
    barsEl.innerHTML = days.map(([d, v], i) => `<div data-i="${i}"><em>${v >= goal ? '✓' : ''}</em><i class="${v >= goal ? 'met' : ''}" style="height:${(v / max) * H}px;animation-delay:${i * 70}ms"></i><span>${d}</span></div>`).join('') +
      `<span class="goal" style="bottom:${(+barsEl.dataset.base || 18) + (goal / max) * H}px"><b>8k goal</b></span>`;
    $$('#bars > div').forEach(col => {
      const show = () => {
        const v = days[col.dataset.i][1], bar = $('i', col);
        tip.innerHTML = `<b>${fmt(v)}</b><br>${full[col.dataset.i]}${v >= goal ? ', goal hit' : ''}`;
        tip.style.left = col.offsetLeft + col.offsetWidth / 2 + 'px';
        tip.style.top = bar.offsetTop + 6 + 'px';
        tip.style.opacity = 1;
      };
      col.onpointerenter = show; col.onclick = show;
      col.onpointerleave = () => (tip.style.opacity = 0);
    });
  }

  // Sleep: <div class="hyp" id="hyp" data-colors="#a,#b,#c,#d"> rows Awake, REM, Light, Deep.
  // Each page passes colours validated for its own background.
  const hyp = $('#hyp');
  const drawSleep = () => {
    // Colours: CSS var --stages on #hyp (lets a page switch themes), else data-colors.
    const cols = (css(hyp, '--stages', '') || hyp.dataset.colors).split(',').map(c => c.trim());
    const stages = ['Awake', 'REM', 'Light', 'Deep'].map((n, i) => [n, cols[i]]);
    const segs = [[3, 0, 6], [2, 6, 40], [3, 40, 75], [2, 75, 120], [1, 120, 140], [2, 140, 190], [3, 190, 215], [2, 215, 270], [1, 270, 295], [0, 295, 300], [2, 300, 350], [1, 350, 380], [2, 380, 410], [0, 410, 414], [1, 414, 432]];
    const total = 432;
    const mins = stages.map((_, s) => segs.filter(g => g[0] === s).reduce((a, g) => a + g[2] - g[1], 0));
    hyp.innerHTML = stages.map(([n, c], s) => `<span>${n}</span><div class="tr">${segs.filter(g => g[0] === s).map(g => `<i title="${n} ${g[2] - g[1]} min" style="left:${(g[1] / total) * 100}%;width:${((g[2] - g[1]) / total) * 100}%;background:${c};animation-delay:${(g[1] / total) * 0.7}s"></i>`).join('')}</div>`).join('');
    const order = [3, 2, 1, 0];
    const st = $('#sstack'), lg = $('#sleg');
    if (st) st.innerHTML = order.map(s => `<i style="flex:${mins[s]};background:${stages[s][1]}"></i>`).join('');
    if (lg) lg.innerHTML = order.map(s => `<span><i style="background:${stages[s][1]}"></i>${stages[s][0]} <b>${Math.floor(mins[s] / 60) ? Math.floor(mins[s] / 60) + 'h ' : ''}${mins[s] % 60}m</b></span>`).join('');
  };
  if (hyp) {
    drawSleep();
    document.addEventListener('mt:theme', drawSleep);
  }

  // Toggles and segmented controls
  $$('.tg').forEach(b => b.addEventListener('click', () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
  $$('.seg').forEach(s => $$('button', s).forEach(b => b.addEventListener('click', () => {
    $$('button', s).forEach(x => x.classList.remove('on')); b.classList.add('on');
  })));

  // Replay
  const phones = $('#phones'), rp = $('#replay');
  if (phones && rp) rp.addEventListener('click', () => {
    phones.classList.remove('play');
    void phones.offsetWidth;
    phones.classList.add('play');
    count();
  });
  count();
}
