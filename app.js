/* ==========================================================
   HEAT EXCHANGER CALC — Kalkulator nilai U Heat Exchanger (metode LMTD)
   ========================================================== */

/* ---------- 1. DATA KELOMPOK (EDIT DI SINI) ---------- */
const TEAM = [
  { name: 'Tosy Bima Asadulloh Mustofa', nim: '101042400013' },
  { name: 'Azka Khairunnisa', nim: '101042400053' },
  { name: 'Nayla Maylva', nim: '101042400078' },
];

/* ---------- 2. CONTOH KASUS ---------- */
const PRESETS = [
  // Contoh Materi 12, slide 17 & 20: air dingin 20→80 °C, 1.2 kg/s, cp 4.18 kJ/kgK;
  // air geotermal 160 °C, 2 kg/s, cp 4.31 kJ/kgK; D = 1.5 cm, L = 60 m → As = πDL = 2.8274 m².
  // ρ diambil 1000 kg/m³ sehingga 1.2 kg/s = 72 L/min dan 2 kg/s = 120 L/min.
  { t: 'Contoh materi (slide 20)', mode: 'counter',
    v: { rhoH: 1000, cpH: 4.31, vH: 120, thIn: 160, rhoC: 1000, cpC: 4.18, vC: 72, tcIn: 20, tcOut: 80, area: 2.8274 } },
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

  // Referensi: Materi 12 "Penukar Kalor" (Tri Ayodha), slide 16 & 19 — metode LMTD
  // (a) konversi satuan
  const VH = p.vH / 60000;            // L/min → m³/s
  const VC = p.vC / 60000;
  const cpH = p.cpH * 1000;           // kJ/kg·K → J/kg·K
  const cpC = p.cpC * 1000;
  // (b) laju aliran massa  ṁ = ρ·V̇
  const mH = p.rhoH * VH;             // kg/s
  const mC = p.rhoC * VC;
  // (c) kesetimbangan energi fluida dingin  Q̇ = ṁc·cp,c·(Tc,out − Tc,in)
  const Q = mC * cpC * (p.tcOut - p.tcIn);  // W
  // (d) kesetimbangan energi fluida panas  Q̇ = ṁh·cp,h·(Th,in − Th,out)
  const thOut = p.thIn - Q / (mH * cpH);
  // (e) beda temperatur di kedua ujung (slide 16)
  let dT1, dT2;
  if (mode === 'counter') {
    dT1 = p.thIn - p.tcOut;
    dT2 = thOut - p.tcIn;
  } else {
    dT1 = p.thIn - p.tcIn;
    dT2 = thOut - p.tcOut;
  }
  const base = { VH, VC, cpHJ: cpH, cpCJ: cpC, mH, mC, Q, thOut, dT1, dT2 };
  if (dT1 <= 0 || dT2 <= 0) {
    const msg = mode === 'parallel'
      ? `Tidak mungkin pada parallel-flow: T<sub>h,out</sub> = ${fmt(thOut)} °C harus lebih besar dari T<sub>c,out</sub> = ${fmt(p.tcOut)} °C. Coba perbesar laju alir panas atau pakai counter-flow.`
      : `Terjadi temperature cross (ΔT₁ = ${fmt(dT1)} °C, ΔT₂ = ${fmt(dT2)} °C). T<sub>h,out</sub> = ${fmt(thOut)} °C tidak memungkinkan. Periksa input.`;
    return { ok: false, partial: base, errs: [msg] };
  }
  // (f) LMTD  ΔTlm = (ΔT1 − ΔT2) / ln(ΔT1/ΔT2)  (slide 16)
  const same = Math.abs(dT1 - dT2) < 1e-9;
  const lmtd = same ? dT1 : (dT1 - dT2) / Math.log(dT1 / dT2);
  // (g) nilai U dari  Q̇ = U·As·ΔTlm  →  U = Q̇ / (As·ΔTlm)  (slide 16)
  const U = Q / (p.area * lmtd);
  return { ok: true, ...base, same, lmtd, U };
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

  // tandai input bermasalah + petunjuk di bawah input
  const POS = ['rhoH', 'cpH', 'vH', 'rhoC', 'cpC', 'vC', 'area'];
  FIELDS.forEach((k) => {
    const bad = !!(r.bad && r.bad.includes(k));
    $(k).parentElement.classList.toggle('bad', bad);
    let msg = '', warn = false;
    if (bad) msg = POS.includes(k) ? 'Nilai harus > 0' : 'Harus lebih besar dari T<sub>c,in</sub>';
    else if ((k === 'cpH' || k === 'cpC') && p[k] > 100) {
      msg = `Satuan kJ/kg·K. Maksudnya ${+(p[k] / 1000).toPrecision(4)}?`; warn = true;
    }
    const hint = $('h-' + k);
    hint.innerHTML = msg;
    hint.className = 'hint' + (msg ? ' on' : '') + (warn ? ' warn' : '');
  });

  // hasil utama
  const alert = $('alert');
  document.querySelectorAll('.res').forEach((el) => el.classList.toggle('err', !r.ok));
  if (r.ok) {
    alert.hidden = true;
    $('rQ').textContent = fmt(r.Q, 2);
    $('rL').textContent = fmt(r.lmtd, 3);
    $('rU').textContent = fmt(r.U, 2);
    $('rQk').innerHTML = K(`\\dot Q = ${(r.Q / 1000).toFixed(3)}\\ \\mathrm{kW}`);
    $('rLk').innerHTML = K('\\Delta T_{\\mathrm{lm}} = \\dfrac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)}');
  } else {
    alert.hidden = false;
    alert.innerHTML = r.errs.join('<br>');
    ['rQ', 'rL', 'rU'].forEach((id) => ($(id).textContent = '—'));
    $('rQk').innerHTML = K('\\dot Q = \\dot m_c\\,c_{p,c}\\,(\\Tco - \\Tci)');
    $('rLk').innerHTML = K('\\Delta T_{\\mathrm{lm}} = \\dfrac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)}');
  }

  renderDetails(r);
  renderSchematic(p, r);
  renderChart(p, r);
  renderSteps(p, r);
  save();
}

function renderDetails(r) {
  // kotak hasil antara — gaya sama dengan kotak Q̇ & LMTD
  const d = r.ok ? r : r.partial || {};
  const v = (x, n) => (isFinite(x) ? fmt(x, n) : '—');
  const counter = mode === 'counter';
  const card = (label, val, unit, tex) =>
    `<div class="res${r.ok ? '' : ' err'}"><p class="label">${label}</p>` +
    `<div class="big"><span>${val}</span><small>${unit}</small></div>` +
    `<p class="sub">${K(tex)}</p></div>`;
  $('details').innerHTML = [
    card('Temp. keluar fluida panas', v(d.thOut, 2), '°C', '\\Tho = \\Thi - \\dfrac{\\dot Q}{\\dot m_h\\,c_{p,h}}'),
    card('Laju massa fluida panas', v(d.mH, 4), 'kg/s', '\\dot m_h = \\rho_h\\,\\dot V_h'),
    card('Laju massa fluida dingin', v(d.mC, 4), 'kg/s', '\\dot m_c = \\rho_c\\,\\dot V_c'),
    card('Beda temperatur ΔT₁', v(d.dT1, 2), '°C', counter ? '\\Delta T_1 = \\Thi - \\Tco' : '\\Delta T_1 = \\Thi - \\Tci'),
    card('Beda temperatur ΔT₂', v(d.dT2, 2), '°C', counter ? '\\Delta T_2 = \\Tho - \\Tci' : '\\Delta T_2 = \\Tho - \\Tco'),
  ].join('');
}

/* ---------- skema ---------- */
function renderSchematic(p, r) {
  const T = (v) => (isFinite(v) ? fmt(v, 1) + ' °C' : '—');
  const thOut = r.ok ? r.thOut : r.partial ? r.partial.thOut : NaN;
  $('sThIn').textContent = T(p.thIn);
  $('sThOut').textContent = T(thOut);
  $('sArea').textContent = 'As = ' +(isFinite(p.area) ? fmt(p.area, 2) + ' m²' : '—');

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
  // S(judul, [persamaan TeX...], hasil TeX opsional, sumber opsional)
  const S = (title, eqs, res, src) =>
    `<li><div><h3>${title}</h3>${eqs.map((e) => `<div class="eq">${K(e, true)}</div>`).join('')}` +
    (res ? `<div class="eq res-line">${K(res)}</div>` : '') +
    (src ? `<p class="src">Sumber: ${src}</p>` : '') + `</div></li>`;
  const REF = 'Materi 12 Penukar Kalor';
  const u = (s) => `\\ \\mathrm{${s}}`;
  let h = `<li><div><h3>Ringkasan data input</h3>
    <p class="eq">Tipe aliran: <b>${counter ? 'Counter-flow (berlawanan arah)' : 'Parallel-flow (searah)'}</b></p>
    ${inputTable(p)}</div></li>`;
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
  h += S('Laju perpindahan panas (kesetimbangan energi fluida dingin)', [
    `\\dot Q = \\dot m_c\\,c_{p,c}\\,(\\Tco - \\Tci) \\qquad \\left(c_p\\,[\\mathrm{J/kg\\cdot K}] = c_p\\,[\\mathrm{kJ/kg\\cdot K}] \\times 1000\\right)`,
    `\\dot Q = ${N(d.mC)} \\times ${N(d.cpCJ)} \\times (${N(p.tcOut)} - ${P(p.tcIn)}) = ${N(d.mC)} \\times ${N(d.cpCJ)} \\times ${N(p.tcOut - p.tcIn)}`,
  ], `\\dot Q = ${d.Q.toFixed(2)}${u('W')} = ${(d.Q / 1000).toFixed(4)}${u('kW')}`,
  `${REF}, slide 19 (tentukan temperatur masuk & keluar dengan kesetimbangan energi)`);
  h += S('Temperatur keluar fluida panas (kesetimbangan energi fluida panas)', [
    `\\dot Q = \\dot m_h\\,c_{p,h}\\,(\\Thi - \\Tho) \\;\\Rightarrow\\; \\Tho = \\Thi - \\frac{\\dot Q}{\\dot m_h\\,c_{p,h}}`,
    `\\Tho = ${N(p.thIn)} - \\frac{${N(d.Q)}}{${N(d.mH)} \\times ${N(d.cpHJ)}} = ${N(p.thIn)} - ${P(d.Q / (d.mH * d.cpHJ))}`,
  ], `\\Tho = ${N(d.thOut)}\\degC`,
  `${REF}, slide 19 — kalor yang dilepas fluida panas = kalor yang diterima fluida dingin`);
  h += S(`Beda temperatur ujung (${counter ? 'counter-flow' : 'parallel-flow'})`, counter ? [
    `\\Delta T_1 = \\Thi - \\Tco = ${N(p.thIn)} - ${P(p.tcOut)} = ${N(d.dT1)}\\degC`,
    `\\Delta T_2 = \\Tho - \\Tci = ${N(d.thOut)} - ${P(p.tcIn)} = ${N(d.dT2)}\\degC`,
  ] : [
    `\\Delta T_1 = \\Thi - \\Tci = ${N(p.thIn)} - ${P(p.tcIn)} = ${N(d.dT1)}\\degC`,
    `\\Delta T_2 = \\Tho - \\Tco = ${N(d.thOut)} - ${P(p.tcOut)} = ${N(d.dT2)}\\degC`,
  ], null, `${REF}, slide 16 — gambar (${counter ? 'b) Counter-flow' : 'a) Parallel-flow'} heat exchangers`);
  if (!r.ok) {
    el.innerHTML = h + `<li><div><h3>Perhitungan berhenti</h3><p class="eq bad">${r.errs.join('<br>')}</p></div></li>`;
    return;
  }
  h += S('Log Mean Temperature Difference', r.same ? [
    `\\Delta T_1 = \\Delta T_2 \\;\\Rightarrow\\; \\Delta T_{\\mathrm{lm}} = \\Delta T_1 \\quad (\\text{limit rumus LMTD})`,
  ] : [
    `\\Delta T_{\\mathrm{lm}} = \\frac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)}`,
    `\\Delta T_{\\mathrm{lm}} = \\frac{${N(r.dT1)} - ${P(r.dT2)}}{\\ln(${N(r.dT1)}/${N(r.dT2)})} = \\frac{${N(r.dT1 - r.dT2)}}{\\ln(${N(r.dT1 / r.dT2)})} = \\frac{${N(r.dT1 - r.dT2)}}{${N(Math.log(r.dT1 / r.dT2))}}`,
  ], `\\Delta T_{\\mathrm{lm}} = ${r.lmtd.toFixed(4)}\\degC`, `${REF}, slide 16`);
  h += S('Koefisien perpindahan kalor keseluruhan (U-value)', [
    `\\dot Q = U A_s\\,\\Delta T_{\\mathrm{lm}} \\;\\Rightarrow\\; U = \\frac{\\dot Q}{A_s\\,\\Delta T_{\\mathrm{lm}}}`,
    `U = \\frac{${N(r.Q)}}{${N(p.area)} \\times ${N(r.lmtd)}} = \\frac{${N(r.Q)}}{${N(p.area * r.lmtd)}}`,
  ], `U = ${r.U.toFixed(3)}${u('W/m^2\\cdot K')}`, `${REF}, slide 16 (persamaan dibalik untuk mencari U)`);
  const Qh = r.mH * r.cpHJ * (p.thIn - r.thOut);
  h += S('Pengecekan kesetimbangan energi', [
    `\\dot Q_h = \\dot m_h\\,c_{p,h}\\,(\\Thi - \\Tho) = ${N(r.mH)} \\times ${N(r.cpHJ)} \\times ${N(p.thIn - r.thOut)} = ${N(Qh)}${u('W')} = \\dot Q_c \\;\\checkmark`,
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
      <span class="m">${pr.mode === 'counter' ? 'Counter' : 'Parallel'}-flow · A<sub>s</sub> = ${pr.v.area} m²</span>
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

/* ---------- tabel data input (dipakai di Langkah & laporan) ---------- */
const INPUT_ROWS = [
  ['Massa jenis fluida panas', '\\rho_h', 'rhoH', 'kg/m³'],
  ['Kalor jenis fluida panas', 'c_{p,h}', 'cpH', 'kJ/kg·K'],
  ['Laju alir fluida panas', '\\dot V_h', 'vH', 'L/min'],
  ['Temperatur masuk fluida panas', '\\Thi', 'thIn', '°C'],
  ['Massa jenis fluida dingin', '\\rho_c', 'rhoC', 'kg/m³'],
  ['Kalor jenis fluida dingin', 'c_{p,c}', 'cpC', 'kJ/kg·K'],
  ['Laju alir fluida dingin', '\\dot V_c', 'vC', 'L/min'],
  ['Temperatur masuk fluida dingin', '\\Tci', 'tcIn', '°C'],
  ['Temperatur keluar fluida dingin', '\\Tco', 'tcOut', '°C'],
  ['Luas kontak efektif', 'A_s', 'area', 'm²'],
];
function inputTable(p) {
  return `<table class="tbl in-tbl"><tr><th>Parameter</th><th>Simbol</th><th>Nilai</th><th>Satuan</th></tr>` +
    INPUT_ROWS.map(([n, s, k, un]) => `<tr><td>${n}</td><td>${K(s)}</td><td>${N(p[k])}</td><td>${un}</td></tr>`).join('') +
    `</table>`;
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ==========================================================
   RIWAYAT PERHITUNGAN (disimpan di browser / localStorage)
   ========================================================== */
const HKEY = 'uvalcalc-hist';
const getHist = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch (e) { return []; } };
const setHist = (h) => { try { localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 30))); } catch (e) {} };
const modeName = (m) => (m === 'counter' ? 'Counter-flow' : 'Parallel-flow');

function addHistory(silent) {
  if (!last || !last.r.ok) { toast('Input belum valid, tidak bisa disimpan'); return false; }
  const h = getHist();
  const e = { t: Date.now(), mode: last.mode, p: { ...last.p }, Q: last.r.Q, L: last.r.lmtd, U: last.r.U };
  const top = h[0];
  if (top && top.mode === e.mode && FIELDS.every((k) => top.p[k] === e.p[k])) {
    if (!silent) toast('Sudah ada di riwayat');
    return true;
  }
  h.unshift(e);
  setHist(h);
  renderHistory();
  if (!silent) toast('Tersimpan ke riwayat');
  return true;
}

function renderHistory() {
  const h = getHist();
  $('btnHistClear').hidden = !h.length;
  if (!h.length) {
    $('hist').innerHTML = `<li class="empty">Belum ada riwayat. Tekan <b>Simpan ke riwayat</b> untuk menyimpan hasil perhitungan.</li>`;
    return;
  }
  $('hist').innerHTML = h.map((e, i) => {
    const d = new Date(e.t);
    const when = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) + ' · ' +
      d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
    return `<li>
      <span class="hn">#${h.length - i}</span>
      <div class="hm"><b>${modeName(e.mode)}</b><span>${when}</span></div>
      <div class="hv">
        <span><i>Q</i>${fmt(e.Q, 2)} W</span>
        <span><i>LMTD</i>${fmt(e.L, 3)} °C</span>
        <span><i>U</i>${fmt(e.U, 2)} W/m²·K</span>
      </div>
      <div class="ha">
        <button type="button" class="ghost" data-load="${i}">Muat</button>
        <button type="button" class="ghost x" data-del="${i}" aria-label="Hapus entri">×</button>
      </div>
    </li>`;
  }).join('');
}

function initHistory() {
  $('hist').addEventListener('click', (ev) => {
    const h = getHist();
    const ld = ev.target.closest('[data-load]');
    const dl = ev.target.closest('[data-del]');
    if (ld) {
      const e = h[+ld.dataset.load];
      FIELDS.forEach((k) => ($(k).value = isFinite(e.p[k]) ? e.p[k] : ''));
      setMode(e.mode);
      markPreset();
      toast('Data riwayat dimuat');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (dl) {
      h.splice(+dl.dataset.del, 1);
      setHist(h);
      renderHistory();
    }
  });
  $('btnHistClear').onclick = () => {
    if (confirm('Hapus semua riwayat perhitungan?')) { setHist([]); renderHistory(); }
  };
  renderHistory();
}

/* ==========================================================
   LAPORAN: PDF & CETAK
   ========================================================== */
function buildReport(figs) {
  // figs (opsional): { schem, chart } berupa gambar PNG untuk PDF
  const { p, r, mode: m } = last;
  const when = new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });
  // salin SVG dengan id unik supaya marker panah tetap muncul
  const svg = (id) => $(id).outerHTML
    .replace(/id="([\w-]+)"/g, 'id="rp-$1"')
    .replace(/url\(#([\w-]+)\)/g, 'url(#rp-$1)');
  const box = (l, v, un, loud) => `<div class="rp-box${loud ? ' loud' : ''}"><span>${l}</span><b>${v}</b><small>${un}</small></div>`;
  const row = (n, s, v, un) => `<tr><td>${n}</td><td>${K(s)}</td><td>${v}</td><td>${un}</td></tr>`;
  return `
  <header class="rp-head">
    <div>
      <p class="rp-k">Laporan perhitungan</p>
      <h1>NILAI U <span>HEAT EXCHANGER</span></h1>
      <p class="rp-sub">Perpindahan Panas · Tugas Besar · Metode LMTD</p>
    </div>
    <div class="rp-meta"><span>Dihitung pada</span><b>${when}</b></div>
  </header>

  <section class="rp-sec">
    <h2>Anggota kelompok</h2>
    <table class="tbl"><tr><th>No</th><th>Nama</th><th>NIM</th></tr>
      ${TEAM.map((t, i) => `<tr><td>${i + 1}</td><td>${t.name}</td><td>${t.nim}</td></tr>`).join('')}
    </table>
  </section>

  <section class="rp-sec">
    <h2>1. Data input</h2>
    <p>Tipe aliran: <b>${m === 'counter' ? 'Counter-flow (berlawanan arah)' : 'Parallel-flow (searah)'}</b></p>
    ${inputTable(p)}
  </section>

  <section class="rp-sec">
    <h2>2. Hasil utama</h2>
    <div class="rp-boxes">
      ${box('Laju perpindahan panas Q̇', fmt(r.Q, 2), 'W')}
      ${box('LMTD ΔT<sub>lm</sub>', fmt(r.lmtd, 3), '°C')}
      ${box('Nilai U', fmt(r.U, 2), 'W/m²·K', true)}
    </div>
  </section>

  <section class="rp-sec">
    <h2>3. Parameter antara</h2>
    <table class="tbl"><tr><th>Besaran</th><th>Simbol</th><th>Nilai</th><th>Satuan</th></tr>
      ${row('Laju massa fluida panas', '\\dot m_h', N(r.mH), 'kg/s')}
      ${row('Laju massa fluida dingin', '\\dot m_c', N(r.mC), 'kg/s')}
      ${row('Temperatur keluar fluida panas', '\\Tho', N(r.thOut), '°C')}
      ${row('Beda temperatur ujung 1', '\\Delta T_1', N(r.dT1), '°C')}
      ${row('Beda temperatur ujung 2', '\\Delta T_2', N(r.dT2), '°C')}
    </table>
  </section>

  <section class="rp-sec rp-figs">
    <h2>4. Skema aliran &amp; profil temperatur</h2>
    <div class="rp-fig">${figs ? `<img src="${figs.schem}" alt="Skema aliran">` : svg('schem')}</div>
    <div class="rp-fig">${figs ? `<img src="${figs.chart}" alt="Profil temperatur">` : svg('chart')}</div>
  </section>

  <section class="rp-sec">
    <h2>5. Langkah perhitungan</h2>
    <ol class="steps">${[...$('steps').children].slice(1).map((li) => li.outerHTML).join('')}</ol>
  </section>

  <footer class="rp-foot">Referensi rumus: Materi 12 "Penukar Kalor" (Tri Ayodha), slide 16 (metode LMTD) &amp; slide 19 (langkah analisis LMTD).<br>Dibuat dengan Heat Exchanger Calc${location.host ? ' · ' + location.host : ''}</footer>`;
}

function reportReady() {
  if (!last || !last.r.ok) { toast('Lengkapi input yang valid dulu'); return false; }
  addHistory(true);
  return true;
}

function printReport() {
  if (!reportReady()) return;
  $('report').innerHTML = buildReport();
  window.print();
}

function loadScript(src, globalName) {
  return new Promise((res, rej) => {
    if (window[globalName]) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
}

// Ubah SVG (skema / grafik) menjadi PNG dengan gaya CSS yang di-inline,
// karena gaya dari stylesheet tidak ikut terbawa saat SVG dijadikan gambar.
function svgToPng(svg, scale = 3) {
  return new Promise((res, rej) => {
    const clone = svg.cloneNode(true);
    const props = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
      'font-size', 'font-family', 'font-weight', 'letter-spacing', 'opacity'];
    const src = svg.querySelectorAll('*'), dst = clone.querySelectorAll('*');
    src.forEach((el, i) => {
      const cs = getComputedStyle(el);
      props.forEach((pr) => dst[i].style.setProperty(pr, cs.getPropertyValue(pr)));
      dst[i].style.setProperty('animation', 'none');
    });
    const vb = svg.viewBox.baseVal;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', vb.width);
    clone.setAttribute('height', vb.height);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = vb.width * scale; c.height = vb.height * scale;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/png'));
    };
    img.onerror = rej;
    img.src = url;
  });
}

/* PDF dibuat sendiri:
   1) laporan dirender sekali pada lebar tetap (190 mm = 718 px),
   2) dijadikan satu gambar dengan html2canvas,
   3) dipotong per halaman A4 HANYA di antara blok (bagian, baris tabel, langkah),
      sehingga tidak ada teks / rumus yang terpotong. */
async function downloadPdf() {
  if (!reportReady()) return;
  const btn = $('btnPdf'), label = btn.querySelector('span');
  btn.disabled = true; label.textContent = 'Menyiapkan…';
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.innerHTML = '<div class="ld-grid mini"><span class="t1"><b>+</b></span><span class="t2"><b>−</b></span><span class="t3"><b>×</b></span><span class="t4"><b>:</b></span></div><p>Menyiapkan PDF…</p>';
  document.body.appendChild(busy);
  const sy = window.scrollY;
  const box = document.createElement('div');
  try {
    await Promise.all([
      loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas'),
      loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf'),
    ]);
    const [schem, chart] = await Promise.all([svgToPng($('schem')), svgToPng($('chart'))]);

    box.className = 'report pdf';
    box.innerHTML = buildReport({ schem, chart });
    document.body.appendChild(box);
    window.scrollTo(0, 0);
    await Promise.all([...box.querySelectorAll('img')].map((im) => im.decode().catch(() => {})));
    if (document.fonts) await document.fonts.ready;

    // titik potong halaman yang aman (bagian atas tiap blok)
    const top0 = box.getBoundingClientRect().top;
    // (tabel kecil tidak dipotong; hanya tabel data input yang panjang boleh terbagi antar-baris)
    const tops = [...box.querySelectorAll('.rp-sec, .rp-foot, .steps > li:not(:first-child), .in-tbl tr:nth-child(n+4)')]
      .map((el) => el.getBoundingClientRect().top - top0 - 6)
      .sort((x, y) => x - y);
    const total = box.scrollHeight;

    const canvas = await html2canvas(box, { scale: 2, backgroundColor: '#ffffff', useCORS: true, scrollX: 0, scrollY: 0 });
    const s = canvas.width / box.offsetWidth;   // px kanvas per px CSS
    const W = 190, M = 10, TOP = 12, CONTENT_H = 270;  // mm
    const k = W / box.offsetWidth;                // mm per px CSS
    const maxPx = CONTENT_H / k;

    const pages = [];
    let start = 0;
    while (total - start > maxPx) {
      const ok = tops.filter((t) => t > start + 40 && t <= start + maxPx);
      const brk = ok.length ? ok[ok.length - 1] : start + maxPx;
      pages.push([start, brk]);
      start = brk;
    }
    pages.push([start, total]);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    pages.forEach(([a, b], i) => {
      if (i) pdf.addPage();
      const c = document.createElement('canvas');
      c.width = canvas.width;
      c.height = Math.ceil((b - a) * s);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(canvas, 0, Math.round(a * s), canvas.width, c.height, 0, 0, canvas.width, c.height);
      pdf.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', M, TOP, W, (b - a) * k);
      pdf.setFontSize(8);
      pdf.setTextColor(94, 151, 168);
      pdf.text(`Heat Exchanger Calc  ·  Halaman ${i + 1} / ${pages.length}`, 105, 290, { align: 'center' });
    });

    const d = new Date();
    const stamp = d.toISOString().slice(0, 10) + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    pdf.save(`Laporan-Nilai-U-${last.mode}-${stamp}.pdf`);
    toast('PDF diunduh');
  } catch (e) {
    console.error(e);
    toast('Gagal membuat PDF, membuka dialog cetak');
    printReport();
  } finally {
    box.remove();
    busy.remove();
    window.scrollTo(0, sy);
    btn.disabled = false; label.textContent = 'Unduh PDF';
  }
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
  FIELDS.forEach((k) => $(k).closest('.fld').insertAdjacentHTML('beforeend', `<small class="hint" id="h-${k}"></small>`));
  initHistory();
  $('btnSave').onclick = () => addHistory(false);
  $('btnPdf').onclick = downloadPdf;
  $('btnPrint').onclick = printReport;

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
