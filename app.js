/* ==========================================================
   U-VALUE CALC — Kalkulator nilai U Heat Exchanger (metode LMTD)
   ========================================================== */

/* ---------- 1. DATA KELOMPOK (EDIT DI SINI) ---------- */
const TEAM = [
  { name: 'Tosy Bima Asadulloh Mustofa', nim: '101042400013' },
  { name: 'Azka Khairunnisa', nim: '101042400053' },
  { name: 'Nayla Maylva', nim: '101042400078' },
];

/* ---------- 2. CONTOH KASUS ---------- */
const PRESETS = [
  { t: 'Air → Air', mode: 'counter',
    v: { rhoH: 983, cpH: 4.18, vH: 10, thIn: 70, rhoC: 998, cpC: 4.18, vC: 8, tcIn: 25, tcOut: 45, area: 0.5 } },
  { t: 'Air → Air', mode: 'parallel',
    v: { rhoH: 983, cpH: 4.18, vH: 10, thIn: 70, rhoC: 998, cpC: 4.18, vC: 8, tcIn: 25, tcOut: 45, area: 0.5 } },
  { t: 'Oli → Air', mode: 'counter',
    v: { rhoH: 870, cpH: 2.0, vH: 20, thIn: 110, rhoC: 997, cpC: 4.18, vC: 6, tcIn: 20, tcOut: 40, area: 1.2 } },
  { t: 'Glikol → Air', mode: 'parallel',
    v: { rhoH: 1040, cpH: 3.6, vH: 15, thIn: 85, rhoC: 998, cpC: 4.18, vC: 12, tcIn: 15, tcOut: 35, area: 2.0 } },
  { t: 'Kondensat → Air', mode: 'counter',
    v: { rhoH: 965, cpH: 4.2, vH: 30, thIn: 95, rhoC: 999, cpC: 4.19, vC: 25, tcIn: 18, tcOut: 50, area: 3.5 } },
];

const FIELDS = ['rhoH', 'cpH', 'vH', 'thIn', 'rhoC', 'cpC', 'vC', 'tcIn', 'tcOut', 'area'];
const $ = (id) => document.getElementById(id);
let mode = 'counter';
let last = null; // hasil perhitungan terakhir

/* ---------- 3. FORMAT ANGKA ---------- */
function fmt(x, d = 2) {
  if (!isFinite(x)) return '—';
  const [i, f] = Math.abs(x).toFixed(d).split('.');
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (x < 0 ? '−' : '') + g + (f ? '.' + f : '');
}
// angka untuk langkah manual: 6 angka penting
const fx = (x) => {
  const s = String(Number(x.toPrecision(6)));
  return x < 0 ? '−' + s.slice(1) : s;
};
// angka untuk TeX: 6 angka penting, negatif dalam kurung
const N = (x) => String(Number(x.toPrecision(6)));
const P = (x) => (x < 0 ? `(${N(x)})` : N(x));

/* ---------- render persamaan (KaTeX) ---------- */
const MACROS = {
  '\\Thi': 'T_{h,\\mathrm{in}}', '\\Tho': 'T_{h,\\mathrm{out}}',
  '\\Tci': 'T_{c,\\mathrm{in}}', '\\Tco': 'T_{c,\\mathrm{out}}',
  '\\degC': '\\ {}^{\\circ}\\mathrm{C}',
};
function K(tex, display = false) {
  if (!window.katex) return `<code>${tex}</code>`;
  return katex.renderToString(tex, { throwOnError: false, displayMode: display, macros: { ...MACROS } });
}
function renderStaticTex() {
  document.querySelectorAll('[data-tex]').forEach((el) => {
    el.innerHTML = K(el.dataset.tex, el.classList.contains('d'));
  });
}

/* ==========================================================
   4. INTI PERHITUNGAN
   ========================================================== */
function compute(p, mode) {
  const errs = [];
  const missing = FIELDS.filter((k) => !isFinite(p[k]));
  if (missing.length) return { ok: false, missing, errs: ['Lengkapi semua input untuk melihat hasil.'] };

  ['rhoH', 'cpH', 'vH', 'rhoC', 'cpC', 'vC', 'area'].forEach((k) => {
    if (p[k] <= 0) errs.push(k);
  });
  if (errs.length) return { ok: false, bad: errs, errs: ['Massa jenis, kalor jenis, laju alir, dan luas harus bernilai > 0.'] };
  if (p.tcOut <= p.tcIn) return { ok: false, bad: ['tcOut'], errs: ['T<sub>c,out</sub> harus lebih besar dari T<sub>c,in</sub> karena fluida dingin menerima kalor.'] };
  if (p.thIn <= p.tcIn) return { ok: false, bad: ['thIn'], errs: ['T<sub>h,in</sub> harus lebih besar dari T<sub>c,in</sub>.'] };

  // (a) konversi satuan
  const VH = p.vH / 60000;            // L/min → m³/s
  const VC = p.vC / 60000;
  const cpH = p.cpH * 1000;           // kJ/kg·K → J/kg·K
  const cpC = p.cpC * 1000;
  // (b) laju massa & kapasitas kalor
  const mH = p.rhoH * VH;             // kg/s
  const mC = p.rhoC * VC;
  const CH = mH * cpH;                // W/K
  const CC = mC * cpC;
  // (c) laju perpindahan panas dari fluida dingin
  const Q = CC * (p.tcOut - p.tcIn);  // W
  // (d) temperatur keluar fluida panas dari neraca energi
  const thOut = p.thIn - Q / CH;
  // (e) beda temperatur di kedua ujung
  let dT1, dT2;
  if (mode === 'counter') {
    dT1 = p.thIn - p.tcOut;
    dT2 = thOut - p.tcIn;
  } else {
    dT1 = p.thIn - p.tcIn;
    dT2 = thOut - p.tcOut;
  }
  const base = { VH, VC, cpHJ: cpH, cpCJ: cpC, mH, mC, CH, CC, Q, thOut, dT1, dT2 };
  if (dT1 <= 0 || dT2 <= 0) {
    const msg = mode === 'parallel'
      ? `Tidak mungkin pada parallel-flow: T<sub>h,out</sub> = ${fmt(thOut)} °C harus lebih besar dari T<sub>c,out</sub> = ${fmt(p.tcOut)} °C. Coba perbesar laju alir panas atau pakai counter-flow.`
      : `Terjadi temperature cross (ΔT₁ = ${fmt(dT1)} °C, ΔT₂ = ${fmt(dT2)} °C). T<sub>h,out</sub> = ${fmt(thOut)} °C tidak memungkinkan. Periksa input.`;
    return { ok: false, partial: base, errs: [msg] };
  }
  // (f) LMTD
  const same = Math.abs(dT1 - dT2) < 1e-9;
  const lmtd = same ? dT1 : (dT1 - dT2) / Math.log(dT1 / dT2);
  // (g) nilai U
  const U = Q / (p.area * lmtd);
  // (h) output tambahan
  const Cmin = Math.min(CH, CC), Cmax = Math.max(CH, CC);
  const Qmax = Cmin * (p.thIn - p.tcIn);
  const eff = Q / Qmax;
  const NTU = (U * p.area) / Cmin;
  return { ok: true, ...base, same, lmtd, U, Cmin, Cmax, Qmax, eff, NTU };
}

/* ==========================================================
   5. UI
   ========================================================== */
function readInputs() {
  const p = {};
  FIELDS.forEach((k) => {
    const raw = $(k).value.trim();
    p[k] = raw === '' ? NaN : parseFloat(raw);
  });
  return p;
}

function update() {
  const p = readInputs();
  const r = compute(p, mode);
  last = { p, r, mode };

  // tandai input bermasalah
  FIELDS.forEach((k) => $(k).parentElement.classList.toggle('bad', !!(r.bad && r.bad.includes(k))));

  // hasil utama
  const alert = $('alert');
  document.querySelectorAll('.res').forEach((el) => el.classList.toggle('err', !r.ok));
  if (r.ok) {
    alert.hidden = true;
    $('rQ').textContent = fmt(r.Q, 2);
    $('rL').textContent = fmt(r.lmtd, 3);
    $('rU').textContent = fmt(r.U, 2);
    $('rQk').innerHTML = K(`Q = C_c(\\Tco - \\Tci) = ${(r.Q / 1000).toFixed(3)}\\ \\mathrm{kW}`);
    $('rLk').innerHTML = K(`\\Delta T_1 = ${r.dT1.toFixed(2)},\\ \\Delta T_2 = ${r.dT2.toFixed(2)}`);
  } else {
    alert.hidden = false;
    alert.innerHTML = r.errs.join('<br>');
    ['rQ', 'rL', 'rU'].forEach((id) => ($(id).textContent = '—'));
    $('rQk').innerHTML = K('Q = \\dot m_c\\,c_{p,c}\\,(\\Tco - \\Tci)');
    $('rLk').innerHTML = K('\\Delta T_{lm} = \\dfrac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)}');
  }

  renderDetails(r);
  renderSchematic(p, r);
  renderChart(p, r);
  renderSteps(p, r);
  save();
}

function renderDetails(r) {
  const d = r.ok ? r : r.partial;
  const kv = (k, v, u) => `<div class="kv"><span>${k}</span><b>${v}<small>${u}</small></b></div>`;
  if (!d) { $('details').innerHTML = kv('Status', 'Menunggu input', ''); return; }
  $('details').innerHTML = [
    kv('ṁ<sub>h</sub> laju massa panas', fmt(d.mH, 4), 'kg/s'),
    kv('ṁ<sub>c</sub> laju massa dingin', fmt(d.mC, 4), 'kg/s'),
    kv('C<sub>h</sub> = ṁ<sub>h</sub>c<sub>p,h</sub>', fmt(d.CH, 2), 'W/K'),
    kv('C<sub>c</sub> = ṁ<sub>c</sub>c<sub>p,c</sub>', fmt(d.CC, 2), 'W/K'),
    kv('T<sub>h,out</sub>', fmt(d.thOut, 2), '°C'),
    kv('ΔT₁', fmt(d.dT1, 2), '°C'),
    kv('ΔT₂', fmt(d.dT2, 2), '°C'),
    kv('Efektivitas ε', r.ok ? fmt(r.eff * 100, 1) : '—', '%'),
    kv('NTU', r.ok ? fmt(r.NTU, 3) : '—', ''),
    kv('UA', r.ok ? fmt(r.U * last.p.area, 2) : '—', 'W/K'),
  ].join('');
}

/* ---------- skema ---------- */
function renderSchematic(p, r) {
  const T = (v) => (isFinite(v) ? fmt(v, 1) + ' °C' : '—');
  const thOut = r.ok ? r.thOut : r.partial ? r.partial.thOut : NaN;
  $('sThIn').textContent = T(p.thIn);
  $('sThOut').textContent = T(thOut);
  $('sArea').textContent = 'A = ' + (isFinite(p.area) ? fmt(p.area, 2) + ' m²' : '—');

  // Parallel: cold masuk di nozzle kiri-bawah, keluar di kanan-atas (searah fluida panas).
  // Counter : cold masuk di nozzle kanan-atas, keluar di kiri-bawah (berlawanan arah).
  const counter = mode === 'counter';
  $('sLk').textContent = counter ? 'Cold out' : 'Cold in';
  $('sRk').textContent = counter ? 'Cold in' : 'Cold out';
  $('sLv').textContent = T(counter ? p.tcOut : p.tcIn);
  $('sRv').textContent = T(counter ? p.tcIn : p.tcOut);

  // arah aliran dingin di dalam shell
  ['cf1', 'cf2'].forEach((id) => {
    const el = $(id);
    el.setAttribute('x1', counter ? 440 : 200);
    el.setAttribute('x2', counter ? 200 : 440);
    el.setAttribute('marker-end', 'url(#arI)');
  });
  // panah nozzle kiri-bawah: masuk = naik ke shell, keluar = turun
  const L = $('nzL');
  L.setAttribute('y1', counter ? 262 : 294);
  L.setAttribute('y2', counter ? 290 : 264);
  L.setAttribute('marker-end', 'url(#arC)');
  // panah nozzle kanan-atas: masuk = turun ke shell, keluar = naik
  const R = $('nzR');
  R.setAttribute('y1', counter ? 6 : 38);
  R.setAttribute('y2', counter ? 34 : 10);
  R.setAttribute('marker-end', 'url(#arC)');
}

/* ---------- grafik profil temperatur ---------- */
function renderChart(p, r) {
  const svg = $('chart');
  const W = 640, H = 250, L = 46, R = 70, Tp = 16, B = 34;
  const pw = W - L - R, ph = H - Tp - B;
  if (!r.ok) {
    svg.innerHTML = `<rect x="${L}" y="${Tp}" width="${pw}" height="${ph}" fill="none" class="ax" stroke-dasharray="4 6"/>
      <text x="${L + pw / 2}" y="${Tp + ph / 2}" text-anchor="middle">Grafik muncul setelah input valid</text>`;
    return;
  }
  const { dT1, dT2, thOut, same } = r;
  const N = 48;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const x = i / N;
    // ΔT(x) berubah eksponensial sepanjang luas: ΔT = ΔT₁·(ΔT₂/ΔT₁)^x
    const f = same ? x : (dT1 - dT1 * Math.pow(dT2 / dT1, x)) / (dT1 - dT2);
    const th = p.thIn - f * (p.thIn - thOut);
    const tc = mode === 'counter' ? p.tcOut - f * (p.tcOut - p.tcIn) : p.tcIn + f * (p.tcOut - p.tcIn);
    pts.push([x, th, tc]);
  }
  const lo = Math.floor((p.tcIn - 2) / 5) * 5;
  const hi = Math.ceil((p.thIn + 2) / 5) * 5;
  const X = (x) => L + x * pw;
  const Y = (t) => Tp + ph - ((t - lo) / (hi - lo)) * ph;
  const path = (k) => pts.map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[k]).toFixed(1)).join('');

  let g = '';
  const step = niceStep((hi - lo) / 5);
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) {
    g += `<line class="gr" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${+t.toFixed(1)}</text>`;
  }
  [0, 0.25, 0.5, 0.75, 1].forEach((x) => {
    g += `<text x="${X(x)}" y="${H - 12}" text-anchor="middle">${x}</text>`;
  });
  g += `<line class="ax" x1="${L}" x2="${L}" y1="${Tp}" y2="${Tp + ph}"/><line class="ax" x1="${L}" x2="${L + pw}" y1="${Tp + ph}" y2="${Tp + ph}"/>`;
  g += `<text x="${L - 8}" y="${Tp - 4}" text-anchor="end">°C</text><text x="${L + pw}" y="${H - 12}" text-anchor="end" dx="44">x / L</text>`;

  // garis ΔT₁ & ΔT₂
  const a = pts[0], b = pts[N];
  g += `<line class="dt" x1="${X(0)}" x2="${X(0)}" y1="${Y(a[1])}" y2="${Y(a[2])}"/>`;
  g += `<line class="dt" x1="${X(1)}" x2="${X(1)}" y1="${Y(b[1])}" y2="${Y(b[2])}"/>`;
  g += `<text class="dtl" x="${X(0) + 8}" y="${(Y(a[1]) + Y(a[2])) / 2 + 4}">ΔT₁ = ${fmt(dT1, 1)}</text>`;
  g += `<text class="dtl" x="${X(1) - 8}" y="${(Y(b[1]) + Y(b[2])) / 2 + 4}" text-anchor="end">ΔT₂ = ${fmt(dT2, 1)}</text>`;

  g += `<path class="lh" d="${path(1)}"/><path class="lc" d="${path(2)}"/>`;
  g += `<text class="end" x="${X(1) + 8}" y="${Y(b[1]) + 4}" fill="#2F4D63">${fmt(b[1], 1)}</text>`;
  g += `<text class="end" x="${X(1) + 8}" y="${Y(b[2]) + 4}" fill="#5E97A8">${fmt(b[2], 1)}</text>`;
  svg.innerHTML = g;
}
function niceStep(s) {
  const p = Math.pow(10, Math.floor(Math.log10(s)));
  const n = s / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/* ---------- langkah manual ---------- */
function renderSteps(p, r) {
  const el = $('steps');
  if (r.missing) {
    el.innerHTML = `<li><div><h3>Input belum lengkap</h3><p class="eq">Isi semua input di halaman Kalkulator terlebih dahulu.</p></div></li>`;
    return;
  }
  const d = r.ok ? r : r.partial;
  if (!d) {
    el.innerHTML = `<li><div><h3>Input tidak valid</h3><p class="eq bad">${r.errs.join('<br>')}</p></div></li>`;
    return;
  }
  const counter = mode === 'counter';
  // S(judul, [persamaan TeX...], hasil TeX opsional)
  const S = (title, eqs, res) =>
    `<li><div><h3>${title}</h3>${eqs.map((e) => `<div class="eq">${K(e, true)}</div>`).join('')}` +
    (res ? `<div class="eq res-line">${K(res)}</div>` : '') + `</div></li>`;
  const u = (s) => `\\ \\mathrm{${s}}`;
  let h = '';
  h += S('Konversi laju alir volume ke m³/s', [
    `\\dot V\\,[\\mathrm{m^3/s}] = \\dot V\\,[\\mathrm{L/min}] \\times \\frac{1\\ \\mathrm{m^3}}{1000\\ \\mathrm{L}} \\times \\frac{1\\ \\mathrm{min}}{60\\ \\mathrm{s}} = \\frac{\\dot V}{60\\,000}`,
    `\\dot V_h = \\frac{${N(p.vH)}}{60\\,000} = ${N(d.VH)}${u('m^3/s')}`,
    `\\dot V_c = \\frac{${N(p.vC)}}{60\\,000} = ${N(d.VC)}${u('m^3/s')}`,
  ]);
  h += S('Laju aliran massa', [
    `\\dot m = \\rho\\,\\dot V`,
    `\\dot m_h = ${N(p.rhoH)} \\times ${N(d.VH)} = ${N(d.mH)}${u('kg/s')}`,
    `\\dot m_c = ${N(p.rhoC)} \\times ${N(d.VC)} = ${N(d.mC)}${u('kg/s')}`,
  ]);
  h += S('Kapasitas laju kalor', [
    `C = \\dot m\\,c_p \\qquad \\left(c_p\\,[\\mathrm{J/kg\\cdot K}] = c_p\\,[\\mathrm{kJ/kg\\cdot K}] \\times 1000\\right)`,
    `C_h = ${N(d.mH)} \\times ${N(d.cpHJ)} = ${N(d.CH)}${u('W/K')}`,
    `C_c = ${N(d.mC)} \\times ${N(d.cpCJ)} = ${N(d.CC)}${u('W/K')}`,
  ]);
  h += S('Laju perpindahan panas (dari fluida dingin)', [
    `Q = \\dot m_c\\,c_{p,c}\\,(\\Tco - \\Tci)`,
    `Q = ${N(d.CC)} \\times (${N(p.tcOut)} - ${P(p.tcIn)}) = ${N(d.CC)} \\times ${N(p.tcOut - p.tcIn)}`,
  ], `Q = ${d.Q.toFixed(2)}${u('W')} = ${(d.Q / 1000).toFixed(4)}${u('kW')}`);
  h += S('Temperatur keluar fluida panas', [
    `Q = C_h\\,(\\Thi - \\Tho) \\;\\Rightarrow\\; \\Tho = \\Thi - \\frac{Q}{C_h}`,
    `\\Tho = ${N(p.thIn)} - \\frac{${N(d.Q)}}{${N(d.CH)}} = ${N(p.thIn)} - ${P(d.Q / d.CH)}`,
  ], `\\Tho = ${N(d.thOut)}\\degC`);
  h += S(`Beda temperatur ujung (${counter ? 'counter-flow' : 'parallel-flow'})`, counter ? [
    `\\Delta T_1 = \\Thi - \\Tco = ${N(p.thIn)} - ${P(p.tcOut)} = ${N(d.dT1)}\\degC`,
    `\\Delta T_2 = \\Tho - \\Tci = ${N(d.thOut)} - ${P(p.tcIn)} = ${N(d.dT2)}\\degC`,
  ] : [
    `\\Delta T_1 = \\Thi - \\Tci = ${N(p.thIn)} - ${P(p.tcIn)} = ${N(d.dT1)}\\degC`,
    `\\Delta T_2 = \\Tho - \\Tco = ${N(d.thOut)} - ${P(p.tcOut)} = ${N(d.dT2)}\\degC`,
  ]);
  if (!r.ok) {
    el.innerHTML = h + `<li><div><h3>Perhitungan berhenti</h3><p class="eq bad">${r.errs.join('<br>')}</p></div></li>`;
    return;
  }
  h += S('Log Mean Temperature Difference', r.same ? [
    `\\Delta T_1 = \\Delta T_2 \\;\\Rightarrow\\; \\Delta T_{lm} = \\lim_{\\Delta T_2 \\to \\Delta T_1} \\frac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)} = \\Delta T_1`,
  ] : [
    `\\Delta T_{lm} = \\frac{\\Delta T_1 - \\Delta T_2}{\\ln\\left(\\dfrac{\\Delta T_1}{\\Delta T_2}\\right)}`,
    `\\Delta T_{lm} = \\frac{${N(r.dT1)} - ${P(r.dT2)}}{\\ln\\left(\\dfrac{${N(r.dT1)}}{${N(r.dT2)}}\\right)} = \\frac{${N(r.dT1 - r.dT2)}}{\\ln(${N(r.dT1 / r.dT2)})} = \\frac{${N(r.dT1 - r.dT2)}}{${N(Math.log(r.dT1 / r.dT2))}}`,
  ], `\\Delta T_{lm} = ${r.lmtd.toFixed(4)}\\degC`);
  h += S('Koefisien perpindahan panas menyeluruh U', [
    `Q = U\\,A\\,\\Delta T_{lm} \\;\\Rightarrow\\; U = \\frac{Q}{A\\,\\Delta T_{lm}}`,
    `U = \\frac{${N(r.Q)}}{${N(p.area)} \\times ${N(r.lmtd)}} = \\frac{${N(r.Q)}}{${N(p.area * r.lmtd)}}`,
  ], `U = ${r.U.toFixed(3)}${u('W/m^2\\cdot K')}`);
  const Qh = r.CH * (p.thIn - r.thOut);
  h += S('Pengecekan', [
    `Q_h = C_h\\,(\\Thi - \\Tho) = ${N(r.CH)} \\times ${N(p.thIn - r.thOut)} = ${N(Qh)}${u('W')} = Q_c \\;\\checkmark`,
    `C_{min} = ${N(r.Cmin)}${u('W/K')} \\qquad Q_{max} = C_{min}\\,(\\Thi - \\Tci) = ${N(r.Qmax)}${u('W')}`,
    `\\varepsilon = \\frac{Q}{Q_{max}} = \\frac{${N(r.Q)}}{${N(r.Qmax)}} = ${N(r.eff)} \\qquad \\mathrm{NTU} = \\frac{UA}{C_{min}} = \\frac{${N(r.U * p.area)}}{${N(r.Cmin)}} = ${N(r.NTU)}`,
  ]);
  el.innerHTML = h;
}

/* ---------- mode ---------- */
function setMode(m) {
  mode = m;
  const seg = document.querySelector('.seg');
  seg.dataset.mode = m;
  document.querySelectorAll('.seg-btn').forEach((b) => {
    const on = b.dataset.mode === m;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
  const label = m === 'counter' ? 'COUNTER-FLOW' : 'PARALLEL-FLOW';
  $('stageTitle').textContent = label;
  update();
}

/* ---------- presets ---------- */
function renderPresets() {
  $('track').innerHTML = PRESETS.map((pr, i) => `
    <button type="button" class="pv" data-i="${i}">
      <span class="no">${String(i + 1).padStart(2, '0')}</span>
      <span class="t">${pr.t}</span>
      <span class="m">${pr.mode === 'counter' ? 'Counter' : 'Parallel'}-flow · A = ${pr.v.area} m²</span>
    </button>`).join('');
  $('track').addEventListener('click', (e) => {
    const b = e.target.closest('.pv');
    if (b) loadPreset(+b.dataset.i);
  });
  const scroll = (dir) => $('track').scrollBy({ left: dir * ($('track').clientWidth * 0.8), behavior: 'smooth' });
  $('pvPrev').onclick = () => scroll(-1);
  $('pvNext').onclick = () => scroll(1);
}
function loadPreset(i) {
  const pr = PRESETS[i];
  FIELDS.forEach((k) => ($(k).value = pr.v[k]));
  document.querySelectorAll('.pv').forEach((b) => b.classList.toggle('active', +b.dataset.i === i));
  setMode(pr.mode);
}
function markPreset() {
  const p = readInputs();
  document.querySelectorAll('.pv').forEach((b) => {
    const pr = PRESETS[+b.dataset.i];
    b.classList.toggle('active', pr.mode === mode && FIELDS.every((k) => pr.v[k] === p[k]));
  });
}

/* ---------- simpan ke browser ---------- */
function save() {
  try {
    const v = {};
    FIELDS.forEach((k) => (v[k] = $(k).value));
    localStorage.setItem('uvalcalc', JSON.stringify({ mode, v }));
  } catch (e) {}
}
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem('uvalcalc'));
    if (!s) return false;
    FIELDS.forEach((k) => ($(k).value = s.v[k] ?? ''));
    mode = s.mode === 'parallel' ? 'parallel' : 'counter';
    return true;
  } catch (e) { return false; }
}

/* ---------- navigasi ---------- */
function showView(v) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + v));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  history.replaceState(null, '', '#' + v);
}

/* ---------- jam ---------- */
function tick() {
  const n = new Date();
  $('clkDate').textContent = n.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  $('clkTime').textContent = n.toLocaleTimeString('id-ID', { hour12: false }).replace(/\./g, ':');
}

/* ---------- kelompok ---------- */
function renderTeam() {
  $('teamList').innerHTML = TEAM.map((m) => `<li><b>${m.name}</b><span>NIM ${m.nim}</span></li>`).join('');
}

/* ==========================================================
   6. LOADER: + − × : → orbit → zoom ke tile ×
   ========================================================== */
function runLoader() {
  const loader = $('loader');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DUR = reduce ? 150 : 2500;
  const phases = ['MENYIAPKAN FLUIDA', 'MENGHITUNG LMTD', 'MENCARI NILAI U'];
  const t0 = performance.now();
  document.body.classList.add('loading');
  (function frame(t) {
    const k = Math.min(1, (t - t0) / DUR);
    const e = 1 - Math.pow(1 - k, 3);
    $('ldBar').style.width = e * 100 + '%';
    $('ldPct').textContent = Math.round(e * 100);
    $('ldText').textContent = phases[Math.min(2, Math.floor(k * 3))];
    if (k < 1) return requestAnimationFrame(frame);
    loader.classList.add('zoom');
    setTimeout(() => {
      document.body.classList.add('ready');
      loader.classList.add('done');
      document.body.classList.remove('loading');
      setTimeout(() => loader.remove(), 600);
    }, reduce ? 50 : 720);
  })(t0);
}

/* ==========================================================
   7. INIT
   ========================================================== */
document.addEventListener('DOMContentLoaded', () => {
  runLoader();
  renderTeam();
  renderStaticTex();
  renderPresets();

  FIELDS.forEach((k) => $(k).addEventListener('input', () => { update(); markPreset(); }));
  document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.mode); markPreset(); }));
  document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $('btnReset').onclick = () => loadPreset(0);
  $('btnClear').onclick = () => { FIELDS.forEach((k) => ($(k).value = '')); update(); markPreset(); };

  if (restore()) setMode(mode); else loadPreset(0);
  markPreset();

  const h = location.hash.slice(1);
  if (['calc', 'steps', 'algo'].includes(h)) showView(h);

  tick();
  setInterval(tick, 1000);
});
