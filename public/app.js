'use strict';
/* TCM Clinic frontend — vanilla JS, no dependencies */

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { maximumFractionDigits: 2 });
const todayStr = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };

async function api(path, opts) {
  opts = opts || {};
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const txt = await res.text();
  let data = null;
  try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
  if (!res.ok) throw new Error((data && data.error) || res.statusText);
  return data;
}
function toast(msg, isErr) {
  const el = document.createElement('div');
  el.className = 'toast' + (isErr ? ' err' : '');
  el.textContent = msg;
  document.getElementById('toast-root').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}
function openModal(title, bodyHtml, footHtml, wide) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '<div class="modal' + (wide ? ' wide' : '') + '">' +
    '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="modal-close" data-close>×</button></div>' +
    '<div class="modal-body">' + bodyHtml + '</div>' +
    (footHtml ? '<div class="modal-foot">' + footHtml + '</div>' : '') + '</div>';
  root.querySelector('[data-close]').addEventListener('click', closeModal);
  root.onclick = (e) => { if (e.target === root) closeModal(); };
  return root.querySelector('.modal');
}
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }

const cache = { procedures: null, herbs: null, patients: null };
async function loadCatalogs(force) {
  if (force || !cache.procedures) cache.procedures = await api('/api/procedures');
  if (force || !cache.herbs) cache.herbs = await api('/api/herbs');
}
async function loadPatients() {
  if (!cache.patients) cache.patients = await api('/api/patients');
  return cache.patients;
}
function invalidateCaches() { cache.patients = null; }

const views = {};
views.notfound = (main) => { main.innerHTML = '<div class="card"><h2>頁面不存在</h2></div>'; };

async function render() {
  const hash = (location.hash || '#dashboard').slice(1);
  const parts = hash.split('/');
  const name = parts[0] || 'dashboard';
  const params = parts.slice(1);
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
  const main = document.getElementById('main');
  main.innerHTML = '<div class="loading">載入中…</div>';
  try {
    await (views[name] || views.notfound)(main, params);
  } catch (e) {
    main.innerHTML = '<div class="card"><h2>載入錯誤</h2><p class="muted">' + esc(e.message) + '</p></div>';
  }
}
window.addEventListener('hashchange', render);

/* ================= Dashboard ================= */
views.dashboard = async function (main) {
  const d = await api('/api/dashboard?date=' + todayStr());
  const visitRow = (v) => '<tr><td>' + esc(v.visit_date) + '</td><td><a class="link" href="#visits/' + v.id + '">' + esc(v.last_name + v.first_name) + '</a> <span class="muted small">' + esc(v.mrn) + '</span></td><td>' + esc((v.chief_complaint || '').slice(0, 40)) + '</td><td>' + (v.pattern_diff ? '<span class="badge pattern">' + esc(v.pattern_diff) + '</span>' : '<span class="muted">—</span>') + '</td></tr>';
  main.innerHTML =
    '<div class="page-head"><div><h1>總覽</h1><div class="sub">' + todayStr() + ' · 診所營運一覽</div></div>' +
    '<a class="btn" href="#visits/new">＋ 新建診間病歷</a></div>' +
    '<div class="grid stats">' +
    '<div class="stat"><div class="label">今日就診</div><div class="value">' + d.today_visits + '</div></div>' +
    '<div class="stat"><div class="label">本月就診</div><div class="value">' + d.month_visits + '</div></div>' +
    '<div class="stat"><div class="label">病人總數</div><div class="value">' + d.total_patients + '</div></div>' +
    '<div class="stat"><div class="label">本月收入(已收款)</div><div class="value money">' + money(d.month_revenue) + '</div></div>' +
    '<div class="stat"><div class="label">未收款金額</div><div class="value">' + money(d.outstanding) + '</div></div>' +
    '</div>' +
    '<div class="two-col" style="margin-top:16px">' +
    '<div class="card"><h2>今日就诊日程</h2>' + (d.today_list.length ? '<table class="tbl"><thead><tr><th>日期</th><th>病人</th><th>主訴</th><th>辨证</th></tr></thead><tbody>' + d.today_list.map(visitRow).join('') + '</tbody></table>' : '<div class="empty">今天尚無就诊纪录</div>') + '</div>' +
    '<div class="card"><h2>最近就诊</h2>' + (d.recent_visits.length ? '<table class="tbl"><thead><tr><th>日期</th><th>病人</th><th>主訴</th><th>辨证</th></tr></thead><tbody>' + d.recent_visits.map(visitRow).join('') + '</tbody></table>' : '<div class="empty">尚無病歷紀錄</div>') + '</div>' +
    '</div>';
};

/* ================= Patients ================= */
views.patients = async function (main, params) {
  if (params[0]) return views.patientDetail(main, params[0]);
  main.innerHTML =
    '<div class="page-head"><div><h1>病人管理</h1><div class="sub">Registration & patient records</div></div><button class="btn" id="btn-new-pat">＋ 新增病人</button></div>' +
    '<div class="card"><div class="toolbar"><input type="search" id="pat-search" placeholder="搜尋姓名 / 病歷號 / 電話…"></div><div id="pat-list"></div></div>';
  const paint = async (q) => {
    const rows = await api('/api/patients' + (q ? '?q=' + encodeURIComponent(q) : ''));
    const list = $('#pat-list');
    if (!rows.length) { list.innerHTML = '<div class="empty">找不到病人</div>'; return; }
    list.innerHTML = '<table class="tbl"><thead><tr><th>病歷號</th><th>姓名</th><th>生日</th><th>性别</th><th>電話</th><th class="num">就诊次数</th><th></th></tr></thead><tbody>' +
      rows.map((p) => '<tr><td>' + esc(p.mrn) + '</td><td><a class="link" href="#patients/' + p.id + '">' + esc(p.last_name + p.first_name) + '</a></td><td>' + esc(p.dob || '—') + '</td><td>' + esc(p.gender === 'M' ? '男' : p.gender === 'F' ? '女' : '—') + '</td><td>' + esc(p.phone || '—') + '</td><td class="num">' + p.visit_count + '</td><td><div class="row-actions"><button class="btn ghost small" data-edit="' + p.id + '">編輯</button><button class="btn danger small" data-del="' + p.id + '">删除</button></div></td></tr>').join('') +
      '</tbody></table>';
    $$('[data-edit]', list).forEach((b) => b.addEventListener('click', () => editPatientModal(rows.find((x) => x.id === Number(b.dataset.edit)))));
    $$('[data-del]', list).forEach((b) => b.addEventListener('click', async () => {
      const id = Number(b.dataset.del);
      if (!confirm('确定删除此病人?所有就诊与发票纪录也将删除。')) return;
      try { await api('/api/patients/' + id, { method: 'DELETE' }); invalidateCaches(); toast('已删除'); paint($('#pat-search').value.trim()); } catch (e) { toast(e.message, true); }
    }));
  };
  let t = null;
  $('#pat-search').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => paint(e.target.value.trim()), 250); });
  $('#btn-new-pat').addEventListener('click', () => editPatientModal(null, () => { invalidateCaches(); paint($('#pat-search').value.trim()); }));
  await paint('');
};

function patientFormHtml(p) {
  p = p || {};
  const sel = (v, a, b) => '<option value="' + v + '"' + (p.gender === v ? ' selected' : '') + '>' + a + '</option>' + b;
  return '<div class="form-grid">' +
    '<label class="field"><span>姓 Last name</span><input name="last_name" value="' + esc(p.last_name || '') + '"></label>' +
    '<label class="field"><span>名 First name</span><input name="first_name" value="' + esc(p.first_name || '') + '"></label>' +
    '<label class="field"><span>出生日期 DOB</span><input type="date" name="dob" value="' + esc(p.dob || '') + '"></label>' +
    '<label class="field"><span>性别 Gender</span><select name="gender">' + sel('', '—', sel('M', '男 M', sel('F', '女 F', ''))) + '</select></label>' +
    '<label class="field"><span>IC Number</span><input name="ic_number" value="' + esc(p.ic_number || '') + '"></label>' +
    '<label class="field"><span>電話 Phone</span><input name="phone" value="' + esc(p.phone || '') + '"></label>' +
    '<label class="field"><span>Email</span><input name="email" value="' + esc(p.email || '') + '"></label>' +
    '<label class="field full"><span>地址 Address</span><input name="address" value="' + esc(p.address || '') + '"></label>' +
    '<label class="field full"><span>过敏史 Allergies</span><input name="allergies" value="' + esc(p.allergies || '') + '"></label>' +
    '<label class="field full"><span>病史 Medical history</span><textarea name="medical_history">' + esc(p.medical_history || '') + '</textarea></label>' +
    '<label class="field full"><span>備註 Notes</span><textarea name="notes">' + esc(p.notes || '') + '</textarea></label>' +
    (p.mrn ? '<label class="field"><span>病歷號 MRN</span><input value="' + esc(p.mrn) + '" disabled></label>' : '') +
    '</div>';
}
function editPatientModal(p, onDone) {
  const modal = openModal(p ? '編輯病人 ' + (p.last_name + p.first_name) : '新增病人',
    '<form id="pat-form">' + patientFormHtml(p) + '</form>',
    '<button class="btn ghost" data-close2>取消</button><button class="btn" id="pat-save">儲存</button>');
  modal.querySelector('[data-close2]').addEventListener('click', closeModal);
  modal.querySelector('#pat-save').addEventListener('click', async () => {
    const f = {};
    new FormData(modal.querySelector('#pat-form')).forEach((v, k) => { f[k] = String(v).trim(); });
    try {
      if (p) await api('/api/patients/' + p.id, { method: 'PUT', body: f });
      else await api('/api/patients', { method: 'POST', body: f });
      closeModal(); toast(p ? '已更新' : '病人已建立');
      invalidateCaches();
      if (onDone) onDone(); else render();
    } catch (e) { toast(e.message, true); }
  });
}

views.patientDetail = async function (main, id) {
  const p = await api('/api/patients/' + id);
  const visits = p.visits || [];
  main.innerHTML =
    '<div class="page-head"><div><h1>' + esc(p.last_name + p.first_name) + ' <span class="muted small">' + esc(p.mrn) + '</span></h1><div class="sub">病人資料</div></div>' +
    '<div class="row-actions"><button class="btn ghost" id="btn-edit">編輯</button><a class="btn" href="#visits/new/' + p.id + '">＋ 新就诊</a><a class="btn ghost" href="#patients">← 回列表</a></div></div>' +
    '<div class="two-col"><div class="card"><h2>基本資料</h2><dl class="kv">' +
    '<dt>生日</dt><dd>' + esc(p.dob || '—') + '</dd>' +
    '<dt>IC Number</dt><dd>' + esc(p.ic_number || '—') + '</dd>' +
    '<dt>性别</dt><dd>' + esc(p.gender === 'M' ? '男' : p.gender === 'F' ? '女' : '—') + '</dd>' +
    '<dt>電話</dt><dd>' + esc(p.phone || '—') + '</dd>' +
    '<dt>Email</dt><dd>' + esc(p.email || '—') + '</dd>' +
    '<dt>地址</dt><dd>' + esc(p.address || '—') + '</dd>' +
    '<dt>过敏史</dt><dd>' + (p.allergies ? '<span class="badge unpaid">' + esc(p.allergies) + '</span>' : '—') + '</dd>' +
    '<dt>病史</dt><dd>' + esc(p.medical_history || '—') + '</dd>' +
    '<dt>備註</dt><dd>' + esc(p.notes || '—') + '</dd>' +
    '</dl></div>' +
    '<div class="card"><h2>就诊纪录 (' + visits.length + ')</h2>' + (visits.length ?
      '<table class="tbl"><thead><tr><th>日期</th><th>主訴</th><th>辨证</th><th></th></tr></thead><tbody>' +
      visits.map((v) => '<tr><td>' + esc(v.visit_date) + '</td><td>' + esc((v.chief_complaint || '').slice(0, 30)) + '</td><td>' + (v.pattern_diff ? '<span class="badge pattern">' + esc(v.pattern_diff) + '</span>' : '—') + '</td><td><a class="link" href="#visits/' + v.id + '">開啟</a></td></tr>').join('') +
      '</tbody></table>' : '<div class="empty">尚无就诊纪录</div>') + '</div></div>';
  $('#btn-edit').addEventListener('click', () => editPatientModal(p, () => render()));
};

/* ================= Visits (case notes) ================= */
views.visits = async function (main, params) {
  if (params[0] === 'new') return views.visitEditor(main, null, params[1] ? Number(params[1]) : null);
  if (params[0]) return views.visitEditor(main, Number(params[0]), null);
  main.innerHTML =
    '<div class="page-head"><div><h1>診間病歷 Case Notes</h1><div class="sub">四診、辨證論治、處方與治療紀錄</div></div><a class="btn" href="#visits/new">＋ 新建病歷</a></div>' +
    '<div class="card"><div class="toolbar">' +
    '<input type="search" id="v-q" placeholder="搜尋病人 / 病歷號 / 辨證…">' +
    '<input type="date" id="v-from"><span class="muted">至</span><input type="date" id="v-to">' +
    '<button class="btn ghost small" id="v-clear">清除筛选</button></div><div id="v-list"></div></div>';
  const paint = async () => {
    const ps = [];
    const q = $('#v-q').value.trim(), from = $('#v-from').value, to = $('#v-to').value;
    if (q) ps.push('q=' + encodeURIComponent(q));
    if (from) ps.push('from=' + from);
    if (to) ps.push('to=' + to);
    const rows = await api('/api/visits' + (ps.length ? '?' + ps.join('&') : ''));
    const list = $('#v-list');
    if (!rows.length) { list.innerHTML = '<div class="empty">沒有符合的病歷紀錄</div>'; return; }
    list.innerHTML = '<table class="tbl"><thead><tr><th>日期</th><th>病人</th><th>主訴</th><th>辨證</th><th></th></tr></thead><tbody>' +
      rows.map((v) => '<tr><td>' + esc(v.visit_date) + '</td><td><a class="link" href="#visits/' + v.id + '">' + esc(v.last_name + v.first_name) + '</a><div class="muted small">' + esc(v.mrn) + '</div></td><td>' + esc((v.chief_complaint || '').slice(0, 34)) + '</td><td>' + (v.pattern_diff ? '<span class="badge pattern">' + esc(v.pattern_diff) + '</span>' : '<span class="muted">—</span>') + '</td><td><a class="btn ghost small" href="#visits/' + v.id + '">開啟</a></td></tr>').join('') +
      '</tbody></table>';
  };
  let t = null;
  const repaint = () => { clearTimeout(t); t = setTimeout(paint, 250); };
  $('#v-q').addEventListener('input', repaint);
  $('#v-from').addEventListener('change', paint);
  $('#v-to').addEventListener('change', paint);
  $('#v-clear').addEventListener('click', () => { $('#v-q').value = ''; $('#v-from').value = ''; $('#v-to').value = ''; paint(); });
  await paint();
};

function herbById(id) { return cache.herbs.find((h) => h.id === Number(id)); }
function procById(id) { return cache.procedures.find((p) => p.id === Number(id)); }

views.visitEditor = async function (main, visitId, presetPatientId) {
  await loadCatalogs();
  const patients = await loadPatients();
  const visit = visitId ? await api('/api/visits/' + visitId) : null;
  const ed = {
    procedures: visit ? visit.procedures.map((p) => ({ procedure_id: p.procedure_id, name: p.name, quantity: p.quantity, unit_price: p.unit_price })) : [],
    prescriptions: visit ? visit.prescriptions.map((r) => ({ herbs: r.herbs.map((h) => ({ herb_id: h.herb_id, name: (herbById(h.herb_id) || {}).name || h.name || '', grams: h.grams })), doses: r.doses, preparation: r.preparation, notes: r.notes || '' })) : [],
  };
  const fields = ['chief_complaint', 'history_present', 'four_exams', 'tongue', 'pulse', 'pattern_diff', 'treatment_plan', 'clinical_notes'];
  const fieldLabels = { chief_complaint: '主訴 Chief complaint', history_present: '現病史 History', four_exams: '四診 Four examinations', tongue: '舌診 Tongue', pulse: '脈診 Pulse', pattern_diff: '辨證 Pattern differentiation', treatment_plan: '治療計劃 Treatment plan', clinical_notes: 'clinical notes clinical 紀錄' };
  const fieldRow = (k, rows) => '<label class="field' + (rows > 1 ? ' full' : '') + '"><span>' + fieldLabels[k] + '</span><textarea name="' + k + '" rows="' + rows + '">' + esc(visit ? visit[k] : '') + '</textarea></label>';

  const patOptions = patients.map((p) => '<option value="' + p.id + '"' + ((visit && visit.patient_id === p.id) || (!visit && presetPatientId === p.id) ? ' selected' : '') + '>' + esc(p.mrn + ' · ' + p.last_name + p.first_name) + '</option>').join('');
  const procOptions = cache.procedures.map((p) => '<option value="' + p.id + '">' + esc(p.name + ' — ' + money(p.price)) + '</option>').join('');

  main.innerHTML =
    '<div class="page-head"><div><h1>' + (visit ? '病歷 #' + visit.id : '新建病歷') + '</h1><div class="sub" id="ed-sub"></div></div>' +
    '<div class="row-actions"><a class="btn ghost" href="#visits">← 返回列表</a>' +
    (visit && visit.invoice ? '<a class="btn ghost" href="#invoices/' + visit.invoice.id + '">檢視發票 ' + esc(visit.invoice.invoice_no) + '</a>' : (visit ? '<button class="btn" id="btn-bill">開立發票</button>' : '')) +
    (visit ? '<button class="btn danger" id="btn-del-visit">删除</button>' : '') +
    '<button class="btn" id="btn-save">儲存病歷</button></div></div>' +
    '<div class="card"><div class="form-grid">' +
    '<label class="field"><span>病人 Patient</span><select id="ed-patient"><option value="">— 選擇病人 —</option>' + patOptions + '</select></label>' +
    '<label class="field"><span>就诊日期 Date</span><input type="date" id="ed-date" value="' + esc(visit ? visit.visit_date : todayStr()) + '"></label>' +
    '</div></div>' +
    '<div class="card"><h2>四診與辨證 Examination & Pattern</h2><div class="form-grid">' +
    fieldRow('chief_complaint', 2) + fieldRow('history_present', 2) + fieldRow('four_exams', 2) + fieldRow('tongue', 1) + fieldRow('pulse', 1) + fieldRow('pattern_diff', 1) + fieldRow('treatment_plan', 2) + fieldRow('clinical_notes', 2) +
    '</div></div>' +
    '<div class="card"><h2>執行療法 Procedures</h2><div id="ed-procs"></div>' +
    '<div class="toolbar" style="margin-top:10px"><select id="proc-pick" style="max-width:340px"><option value="">— 選擇療法項目 —</option>' + procOptions + '</select><input type="number" id="proc-qty" value="1" min="1" style="width:70px"><button class="btn ghost small" id="proc-add">＋ 加入</button></div></div>' +
    '<div class="card"><h2>中药处方 Prescriptions</h2><div id="ed-rx"></div>' +
    '<div class="toolbar" style="margin-top:10px"><button class="btn ghost small" id="rx-add">＋ 新增處方</button></div></div>' +
    '<div class="total-line">合計 Total：<b id="ed-total">RM 0</b></div>';

  const renderProcs = () => {
    const box = $('#ed-procs');
    if (!ed.procedures.length) { box.innerHTML = '<div class="empty">尚未加入療法項目</div>'; }
    else {
      box.innerHTML = '<table class="tbl"><thead><tr><th>項目</th><th class="num">数量</th><th class="num">单價</th><th class="num">小计</th><th></th></tr></thead><tbody>' +
        ed.procedures.map((p, i) => {
          const cat = procById(p.procedure_id);
          return '<tr><td>' + esc(cat ? cat.name : p.name) + '</td><td class="num"><input type="number" min="1" value="' + p.quantity + '" data-pq="' + i + '" style="width:64px"></td><td class="num">' + money(p.unit_price) + '</td><td class="num">' + money(p.quantity * p.unit_price) + '</td><td><button class="btn danger small" data-prm="' + i + '">删除</button></td></tr>';
        }).join('') + '</tbody></table>';
      $$('[data-pq]', box).forEach((inp) => inp.addEventListener('change', () => { ed.procedures[Number(inp.dataset.pq)].quantity = Math.max(1, Number(inp.value) || 1); renderProcs(); renderTotal(); }));
      $$('[data-prm]', box).forEach((b) => b.addEventListener('click', () => { ed.procedures.splice(Number(b.dataset.prm), 1); renderProcs(); renderTotal(); }));
    }
    renderTotal();
  };
  $('#proc-add').addEventListener('click', () => {
    const id = Number($('#proc-pick').value);
    if (!id) { toast('請選擇療法項目', true); return; }
    const cat = procById(id);
    ed.procedures.push({ procedure_id: id, name: cat.name, quantity: Math.max(1, Number($('#proc-qty').value) || 1), unit_price: cat.price });
    renderProcs();
  });

  const rxPricePerDose = (rx) => rx.herbs.reduce((s, h) => { const cat = herbById(h.herb_id); return s + (cat ? (Number(h.grams) || 0) * cat.price_per_gram : 0); }, 0);
  const herbOptions = (selectedId) => '<option value="">— 藥材 —</option>' + cache.herbs.map((h) => '<option value="' + h.id + '"' + (Number(selectedId) === h.id ? ' selected' : '') + '>' + esc(h.name + (h.latin_name ? ' (' + h.latin_name + ')' : '')) + '</option>').join('');

  const renderRx = () => {
    const box = $('#ed-rx');
    if (!ed.prescriptions.length) { box.innerHTML = '<div class="empty">尚未開立處方</div>'; renderTotal(); return; }
    box.innerHTML = ed.prescriptions.map((rx, i) => {
      const per = Math.round(rxPricePerDose(rx) * 100) / 100;
      return '<div style="border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:12px">' +
        '<div class="toolbar" style="justify-content:space-between"><b>處方 #' + (i + 1) + '</b><button class="btn danger small" data-rxrm="' + i + '">删除此處方</button></div>' +
        '<table class="rx-table"><thead><tr><th style="width:46%">藥材 Herb</th><th>剂量 (g)</th><th>每劑單價</th><th></th></tr></thead><tbody>' +
        rx.herbs.map((h, j) => {
          const cat = herbById(h.herb_id);
          const line = cat ? Number(h.grams || 0) * cat.price_per_gram : 0;
          return '<tr><td><select data-rxh="' + i + '-' + j + '-id">' + herbOptions(h.herb_id) + '</select></td>' +
            '<td><input type="number" min="0" step="0.5" value="' + esc(h.grams) + '" data-rxh="' + i + '-' + j + '-g"></td>' +
            '<td class="muted">' + (cat ? money(line) + ' <span class="small">(' + money(cat.price_per_gram) + '/g)</span>' : '—') + '</td>' +
            '<td><button class="rm" data-rxh="' + i + '-' + j + '-rm">×</button></td></tr>';
        }).join('') +
        '</tbody></table>' +
        '<div class="toolbar" style="margin-top:8px"><button class="btn ghost small" data-rxadd="' + i + '">＋ 加藥材</button>' +
        '<label class="small" style="display:flex;align-items:center;gap:6px">劑數 <input type="number" min="1" value="' + rx.doses + '" data-rxd="' + i + '" style="width:64px"></label>' +
        '<label class="small" style="display:flex;align-items:center;gap:6px;flex:1">製法 <input value="' + esc(rx.preparation) + '" data-rxp="' + i + '"></label></div>' +
        '<div class="total-line small">每劑 ' + money(per) + ' × ' + rx.doses + ' 劑 = <b>' + money(per * rx.doses) + '</b></div></div>';
    }).join('');
    $$('[data-rxh]', box).forEach((el) => el.addEventListener('change', () => {
      const [i, j, kind] = el.dataset.rxh.split('-');
      const rx = ed.prescriptions[Number(i)];
      if (kind === 'id') { rx.herbs[Number(j)].herb_id = el.value ? Number(el.value) : null; rx.herbs[Number(j)].name = el.value ? (herbById(el.value) || {}).name || '' : ''; }
      else rx.herbs[Number(j)].grams = Number(el.value) || 0;
      renderRx();
    }));
    $$('[data-rxh][data-rxh$="-rm"]', box).forEach((b) => b.addEventListener('click', () => { const [i, j] = b.dataset.rxh.split('-'); ed.prescriptions[Number(i)].herbs.splice(Number(j), 1); renderRx(); }));
    $$('[data-rxadd]', box).forEach((b) => b.addEventListener('click', () => { ed.prescriptions[Number(b.dataset.rxadd)].herbs.push({ herb_id: null, grams: 0 }); renderRx(); }));
    $$('[data-rxd]', box).forEach((el) => el.addEventListener('change', () => { ed.prescriptions[Number(el.dataset.rxd)].doses = Math.max(1, Number(el.value) || 1); renderRx(); }));
    $$('[data-rxp]', box).forEach((el) => el.addEventListener('change', () => { ed.prescriptions[Number(el.dataset.rxp)].preparation = el.value; }));
    $$('[data-rxrm]', box).forEach((b) => b.addEventListener('click', () => { ed.prescriptions.splice(Number(b.dataset.rxrm), 1); renderRx(); }));
    renderTotal();
  };
  $('#rx-add').addEventListener('click', () => { ed.prescriptions.push({ herbs: [], doses: 7, preparation: 'Decoction 湯劑', notes: '' }); renderRx(); });

  const renderTotal = () => {
    const procSum = ed.procedures.reduce((s, p) => s + p.quantity * p.unit_price, 0);
    const rxSum = ed.prescriptions.reduce((s, rx) => s + Math.round(rxPricePerDose(rx) * 100) / 100 * rx.doses, 0);
    const t = Math.round((procSum + rxSum) * 100) / 100;
    const el = $('#ed-total');
    if (el) el.textContent = money(t);
    const sub = $('#ed-sub');
    if (sub) sub.textContent = '療法 ' + money(procSum) + ' + 中藥 ' + money(rxSum);
  };

  $('#btn-save').addEventListener('click', async () => {
    const patientId = Number($('#ed-patient').value);
    const date = $('#ed-date').value;
    if (!patientId) { toast('請選擇病人', true); return; }
    if (!date) { toast('請填就诊日期', true); return; }
    const payload = { patient_id: patientId, visit_date: date, procedures: ed.procedures, prescriptions: ed.prescriptions };
    for (const k of fields) payload[k] = $('[name="' + k + '"]').value;
    try {
      if (visit) { await api('/api/visits/' + visit.id, { method: 'PUT', body: payload }); toast('病歷已更新'); }
      else { const v = await api('/api/visits', { method: 'POST', body: payload }); toast('病歷已建立'); location.hash = '#visits/' + v.id; return; }
      invalidateCaches();
      render();
    } catch (e) { toast(e.message, true); }
  });
  if (visit) {
    const bill = $('#btn-bill');
    if (bill) bill.addEventListener('click', async () => {
      try { const inv = await api('/api/invoices/from-visit', { method: 'POST', body: { visit_id: visit.id } }); toast('發票 ' + inv.invoice_no + ' 已開立'); location.hash = '#invoices/' + inv.id; } catch (e) { toast(e.message, true); }
    });
    $('#btn-del-visit').addEventListener('click', async () => {
      if (!confirm('确定删除此病歷紀錄?')) return;
      try { await api('/api/visits/' + visit.id, { method: 'DELETE' }); toast('已删除'); invalidateCaches(); location.hash = '#visits'; } catch (e) { toast(e.message, true); }
    });
  }
  renderProcs();
  renderRx();
};

/* ================= Procedures catalog ================= */
views.procedures = async function (main) {
  const paint = async () => {
    const rows = await api('/api/procedures?all=1');
    main.innerHTML =
      '<div class="page-head"><div><h1>療法項目 Procedures</h1><div class="sub">针、灸、推拿等治疗项目与定价</div></div><button class="btn" id="btn-new">＋ 新增項目</button></div>' +
      '<div class="card">' + (rows.length ? '<table class="tbl"><thead><tr><th>名稱</th><th>分類</th><th class="num">价格</th><th>状态</th><th></th></tr></thead><tbody>' +
        rows.map((p) => '<tr><td>' + esc(p.name) + '</td><td><span class="badge cat">' + esc(p.category || '—') + '</span></td><td class="num">' + money(p.price) + '</td><td>' + (p.active ? '<span class="badge paid">启用</span>' : '<span class="badge void">停用</span>') + '</td><td><div class="row-actions"><button class="btn ghost small" data-e="' + p.id + '">編輯</button><button class="btn danger small" data-d="' + p.id + '">删除</button></div></td></tr>').join('') +
        '</tbody></table>' : '<div class="empty">尚无療法項目</div>') + '</div>';
    $('#btn-new').addEventListener('click', () => procModal(null, paint));
    $$('[data-e]', main).forEach((b) => b.addEventListener('click', () => procModal(rows.find((x) => x.id === Number(b.dataset.e)), paint)));
    $$('[data-d]', main).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('确定删除? 已开立的病历项目会保留名称与价格。')) return;
      try { await api('/api/procedures/' + b.dataset.d, { method: 'DELETE' }); toast('已删除'); paint(); } catch (e) { toast(e.message, true); }
    }));
  };
  await paint();
};
function procModal(p, onDone) {
  const modal = openModal(p ? '編輯療法項目' : '新增療法項目',
    '<div class="form-grid">' +
    '<label class="field full"><span>名稱 Name</span><input id="pm-name" value="' + esc(p ? p.name : '') + '"></label>' +
    '<label class="field"><span>分類 Category</span><input id="pm-cat" value="' + esc(p ? p.category : '') + '" placeholder="Acupuncture / Moxibustion…"></label>' +
    '<label class="field"><span>价格 Price (RM)</span><input id="pm-price" type="number" min="0" value="' + (p ? p.price : '') + '"></label>' +
    '<label class="field full"><span>狀態</span><select id="pm-active"><option value="1"' + (!p || p.active ? ' selected' : '') + '>启用</option><option value="0"' + (p && !p.active ? ' selected' : '') + '>停用</option></select></label>' +
    '</div>',
    '<button class="btn ghost" data-close2>取消</button><button class="btn" id="pm-save">儲存</button>');
  modal.querySelector('[data-close2]').addEventListener('click', closeModal);
  modal.querySelector('#pm-save').addEventListener('click', async () => {
    const body = { name: $('#pm-name').value.trim(), category: $('#pm-cat').value.trim(), price: Number($('#pm-price').value) || 0, active: Number($('#pm-active').value) };
    if (!body.name) { toast('请填写名称', true); return; }
    try {
      if (p) await api('/api/procedures/' + p.id, { method: 'PUT', body });
      else await api('/api/procedures', { method: 'POST', body });
      closeModal(); cache.procedures = null; toast('已儲存'); onDone();
    } catch (e) { toast(e.message, true); }
  });
}

/* ================= Herbs catalog ================= */
views.herbs = async function (main) {
  const paint = async () => {
    const rows = await api('/api/herbs?all=1');
    main.innerHTML =
      '<div class="page-head"><div><h1>中藥藥材 Herbs</h1><div class="sub">药材库与每克定价,供处方计价</div></div><button class="btn" id="btn-new">＋ 新增藥材</button></div>' +
      '<div class="card"><div class="toolbar"><input type="search" id="hb-search" placeholder="搜尋藥材…"></div><div id="hb-list"></div></div>';
    const drawList = (q) => {
      const rows2 = rows.filter((h) => !q || (h.name + h.latin_name + h.category).toLowerCase().includes(q.toLowerCase()));
      $('#hb-list').innerHTML = rows2.length ? '<table class="tbl"><thead><tr><th>藥名</th><th>拉丁名</th><th>分類</th><th class="num">每克价格</th><th>状态</th><th></th></tr></thead><tbody>' +
        rows2.map((h) => '<tr><td><b>' + esc(h.name) + '</b></td><td class="muted small">' + esc(h.latin_name || '—') + '</td><td><span class="badge cat">' + esc(h.category || '—') + '</span></td><td class="num">' + money(h.price_per_gram) + '</td><td>' + (h.active ? '<span class="badge paid">启用</span>' : '<span class="badge void">停用</span>') + '</td><td><div class="row-actions"><button class="btn ghost small" data-e="' + h.id + '">編輯</button><button class="btn danger small" data-d="' + h.id + '">删除</button></div></td></tr>').join('') +
        '</tbody></table>' : '<div class="empty">找不到藥材</div>';
      $$('[data-e]', $('#hb-list')).forEach((b) => b.addEventListener('click', () => herbModal(rows.find((x) => x.id === Number(b.dataset.e)), paint)));
      $$('[data-d]', $('#hb-list')).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('确定删除此藥材?')) return;
        try { await api('/api/herbs/' + b.dataset.d, { method: 'DELETE' }); toast('已删除'); paint(); } catch (e) { toast(e.message, true); }
      }));
    };
    let t = null;
    $('#hb-search').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => drawList(e.target.value.trim()), 200); });
    $('#btn-new').addEventListener('click', () => herbModal(null, paint));
    drawList('');
  };
  await paint();
};
function herbModal(h, onDone) {
  const modal = openModal(h ? '編輯藥材 ' + h.name : '新增藥材',
    '<div class="form-grid">' +
    '<label class="field"><span>藥名 Name</span><input id="hm-name" value="' + esc(h ? h.name : '') + '"></label>' +
    '<label class="field"><span>拉丁名 Latin</span><input id="hm-latin" value="' + esc(h ? h.latin_name : '') + '"></label>' +
    '<label class="field"><span>分類 Category</span><input id="hm-cat" value="' + esc(h ? h.category : '') + '" placeholder="Tonics / Blood…"></label>' +
    '<label class="field"><span>每克价格 (RM)</span><input id="hm-price" type="number" min="0" step="0.01" value="' + (h ? h.price_per_gram : '') + '"></label>' +
    '<label class="field full"><span>狀態</span><select id="hm-active"><option value="1"' + (!h || h.active ? ' selected' : '') + '>启用</option><option value="0"' + (h && !h.active ? ' selected' : '') + '>停用</option></select></label>' +
    '</div>',
    '<button class="btn ghost" data-close2>取消</button><button class="btn" id="hm-save">儲存</button>');
  modal.querySelector('[data-close2]').addEventListener('click', closeModal);
  modal.querySelector('#hm-save').addEventListener('click', async () => {
    const body = { name: $('#hm-name').value.trim(), latin_name: $('#hm-latin').value.trim(), category: $('#hm-cat').value.trim(), price_per_gram: Number($('#hm-price').value) || 0, active: Number($('#hm-active').value) };
    if (!body.name) { toast('请填写藥名', true); return; }
    try {
      if (h) await api('/api/herbs/' + h.id, { method: 'PUT', body });
      else await api('/api/herbs', { method: 'POST', body });
      closeModal(); cache.herbs = null; toast('已儲存'); onDone();
    } catch (e) { toast(e.message, true); }
  });
}

/* ================= Invoices / billing ================= */
views.invoices = async function (main, params) {
  if (params[0]) return views.invoiceDetail(main, Number(params[0]));
  main.innerHTML =
    '<div class="page-head"><div><h1>帳務 Billing</h1><div class="sub">發票開立、收款與作廢</div></div><button class="btn" id="btn-new-inv">＋ 手動開立發票</button></div>' +
    '<div class="card"><div class="toolbar">' +
    '<select id="iv-status"><option value="">全部狀態</option><option value="unpaid">未付款</option><option value="paid">已付款</option><option value="void">作廢</option></select>' +
    '<input type="date" id="iv-from"><span class="muted">至</span><input type="date" id="iv-to">' +
    '<button class="btn ghost small" id="iv-clear">清除</button></div><div id="iv-list"></div></div>';
  const paint = async () => {
    const ps = [];
    if ($('#iv-status').value) ps.push('status=' + $('#iv-status').value);
    if ($('#iv-from').value) ps.push('from=' + $('#iv-from').value);
    if ($('#iv-to').value) ps.push('to=' + $('#iv-to').value);
    const rows = await api('/api/invoices' + (ps.length ? '?' + ps.join('&') : ''));
    const list = $('#iv-list');
    if (!rows.length) { list.innerHTML = '<div class="empty">没有發票</div>'; return; }
    const badge = { paid: '<span class="badge paid">已付款</span>', unpaid: '<span class="badge unpaid">未付款</span>', void: '<span class="badge void">作廢</span>' };
    list.innerHTML = '<table class="tbl"><thead><tr><th>發票號</th><th>日期</th><th>病人</th><th>狀態</th><th class="num">小計</th><th class="num">折扣</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
      rows.map((iv) => '<tr><td><a class="link" href="#invoices/' + iv.id + '">' + esc(iv.invoice_no) + '</a></td><td>' + esc(iv.issue_date) + '</td><td>' + esc(iv.last_name + iv.first_name) + '<div class="muted small">' + esc(iv.mrn) + '</div></td><td>' + (badge[iv.status] || iv.status) + '</td><td class="num">' + money(iv.subtotal) + '</td><td class="num">' + (iv.discount ? '−' + money(iv.discount) : '—') + '</td><td class="num"><b>' + money(iv.total) + '</b></td><td><a class="btn ghost small" href="#invoices/' + iv.id + '">開啟</a></td></tr>').join('') +
      '</tbody></table>';
  };
  $('#iv-status').addEventListener('change', paint);
  $('#iv-from').addEventListener('change', paint);
  $('#iv-to').addEventListener('change', paint);
  $('#iv-clear').addEventListener('click', () => { $('#iv-status').value = ''; $('#iv-from').value = ''; $('#iv-to').value = ''; paint(); });
  $('#btn-new-inv').addEventListener('click', () => newInvoiceModal(paint));
  await paint();
};

async function newInvoiceModal(onDone) {
  const patients = await loadPatients();
  await loadCatalogs();
  const patOpts = patients.map((p) => '<option value="' + p.id + '">' + esc(p.mrn + ' · ' + p.last_name + p.first_name) + '</option>').join('');
  const kindOpts = '<option value="procedure">療法</option><option value="prescription">中药</option><option value="other">其他</option>';
  let items = [{ kind: 'other', description: '', quantity: 1, unit_price: 0 }];
  const modal = openModal('手動開立發票',
    '<div class="form-grid">' +
    '<label class="field"><span>病人</span><select id="ni-patient"><option value="">— 選擇 —</option>' + patOpts + '</select></label>' +
    '<label class="field"><span>开票日期</span><input type="date" id="ni-date" value="' + todayStr() + '"></label>' +
    '</div>' +
    '<h3 style="margin:14px 0 6px;font-size:13px">品項 Items</h3><div id="ni-items"></div>' +
    '<div class="toolbar"><button class="btn ghost small" id="ni-add">＋ 加品項</button><span style="flex:1"></span>折扣 <input type="number" id="ni-discount" value="0" min="0" style="width:90px"> <span class="muted small">Total: <b id="ni-total">RM 0</b></span></div>' +
    '<label class="field" style="margin-top:8px"><span>備註</span><input id="ni-notes"></label>',
    '<button class="btn ghost" data-close2>取消</button><button class="btn" id="ni-save">開立</button>', true);
  const drawItems = () => {
    $('#ni-items').innerHTML = '<table class="rx-table"><thead><tr><th>類別</th><th style="width:40%">描述</th><th>数量</th><th>单價</th><th class="num">小計</th><th></th></tr></thead><tbody>' +
      items.map((it, i) => '<tr><td><select data-nk="' + i + '">' + kindOpts.replace('value="' + it.kind + '"', 'value="' + it.kind + '" selected') + '</select></td>' +
        '<td><input data-ndesc="' + i + '" value="' + esc(it.description) + '" placeholder="項目描述"></td>' +
        '<td><input type="number" min="1" data-nq="' + i + '" value="' + it.quantity + '"></td>' +
        '<td><input type="number" min="0" step="0.01" data-np="' + i + '" value="' + it.unit_price + '"></td>' +
        '<td class="num">' + money(it.quantity * it.unit_price) + '</td><td><button class="rm" data-nrm="' + i + '">×</button></td></tr>').join('') +
      '</tbody></table>';
    $$('[data-nk]', modal).forEach((el) => el.addEventListener('change', () => { items[Number(el.dataset.nk)].kind = el.value; }));
    $$('[data-ndesc]', modal).forEach((el) => el.addEventListener('change', () => { items[Number(el.dataset.ndesc)].description = el.value; drawTotal(); }));
    $$('[data-nq]', modal).forEach((el) => el.addEventListener('change', () => { items[Number(el.dataset.nq)].quantity = Math.max(1, Number(el.value) || 1); drawItems(); drawTotal(); }));
    $$('[data-np]', modal).forEach((el) => el.addEventListener('change', () => { items[Number(el.dataset.np)].unit_price = Number(el.value) || 0; drawItems(); drawTotal(); }));
    $$('[data-nrm]', modal).forEach((b) => b.addEventListener('click', () => { items.splice(Number(b.dataset.nrm), 1); drawItems(); drawTotal(); }));
  };
  const drawTotal = () => {
    const sub = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
    const dis = Number($('#ni-discount').value) || 0;
    $('#ni-total').textContent = money(Math.max(0, sub - dis));
  };
  $('#ni-discount').addEventListener('input', drawTotal);
  $('#ni-add').addEventListener('click', () => { items.push({ kind: 'other', description: '', quantity: 1, unit_price: 0 }); drawItems(); });
  modal.querySelector('[data-close2]').addEventListener('click', closeModal);
  modal.querySelector('#ni-save').addEventListener('click', async () => {
    const patientId = Number($('#ni-patient').value);
    if (!patientId) { toast('請選擇病人', true); return; }
    if (!items.length || items.some((it) => !it.description.trim())) { toast('請填寫品項描述', true); return; }
    try {
      const inv = await api('/api/invoices', { method: 'POST', body: { patient_id: patientId, issue_date: $('#ni-date').value, discount: Number($('#ni-discount').value) || 0, notes: $('#ni-notes').value, items } });
      closeModal(); toast('發票 ' + inv.invoice_no + ' 已開立'); onDone(); location.hash = '#invoices/' + inv.id;
    } catch (e) { toast(e.message, true); }
  });
  drawItems(); drawTotal();
}

views.invoiceDetail = async function (main, id) {
  const iv = await api('/api/invoices/' + id);
  const badge = { paid: '<span class="badge paid">已付款</span>', unpaid: '<span class="badge unpaid">未付款</span>', void: '<span class="badge void">作廢</span>' };
  const kindLabel = { procedure: '療法', prescription: '中药', other: '其他' };
  main.innerHTML =
    '<div class="page-head"><div><h1>發票 ' + esc(iv.invoice_no) + ' ' + (badge[iv.status] || '') + '</h1><div class="sub">' + esc(iv.issue_date) + ' · <a class="link" href="#patients/' + iv.patient_id + '">' + esc(iv.last_name + iv.first_name) + '</a> (' + esc(iv.mrn) + ')' + (iv.visit_id ? ' · <a class="link" href="#visits/' + iv.visit_id + '">病歷 #' + iv.visit_id + '</a>' : '') + '</div></div>' +
    '<div class="row-actions"><a class="btn ghost" href="#invoices">← 返回</a><button class="btn ghost" id="btn-print">打印</button>' +
    (iv.status !== 'paid' ? '<button class="btn" id="btn-paid">標記已收款</button>' : '<button class="btn ghost" id="btn-unpaid">改回未收款</button>') +
    (iv.status !== 'void' ? '<button class="btn danger" id="btn-void">作廢</button>' : '<button class="btn ghost" id="btn-restore">恢復为未收款</button>') +
    '</div></div>' +
    '<div class="card"><table class="tbl"><thead><tr><th>類別</th><th>描述</th><th class="num">数量</th><th class="num">单價</th><th class="num">小計</th></tr></thead><tbody>' +
    iv.items.map((it) => '<tr><td><span class="badge cat">' + esc(kindLabel[it.kind] || it.kind) + '</span></td><td>' + esc(it.description) + '</td><td class="num">' + it.quantity + '</td><td class="num">' + money(it.unit_price) + '</td><td class="num">' + money(it.amount) + '</td></tr>').join('') +
    '</tbody></table>' +
    '<div style="max-width:320px;margin-left:auto;font-size:14px">' +
    '<div style="display:flex;justify-content:space-between"><span class="muted">小計</span><b>' + money(iv.subtotal) + '</b></div>' +
    '<div style="display:flex;justify-content:space-between"><span class="muted">折扣</span><span>−' + money(iv.discount) + '</span></div>' +
    (iv.tax ? '<div style="display:flex;justify-content:space-between"><span class="muted">税</span><span>' + money(iv.tax) + '</span></div>' : '') +
    '<div style="display:flex;justify-content:space-between;font-size:17px;border-top:2px solid var(--line);margin-top:6px;padding-top:6px"><span>Total</span><b style="color:var(--gold)">' + money(iv.total) + '</b></div>' +
    (iv.paid_date ? '<div class="muted small" style="text-align:right">收款日期 ' + esc(iv.paid_date) + '</div>' : '') +
    '</div></div>' +
    '<div class="card"><h2>調整 Adjust</h2><div class="toolbar">折扣 <input type="number" id="adj-discount" value="' + iv.discount + '" min="0" style="width:110px"> 税 <input type="number" id="adj-tax" value="' + iv.tax + '" min="0" style="width:110px"> <button class="btn ghost small" id="adj-save">更新金額</button></div>' +
    '<label class="field"><span>備註 Notes</span><textarea id="adj-notes" rows="2">' + esc(iv.notes || '') + '</textarea></label>' +
    '<button class="btn ghost small" id="adj-notes-save">儲存備註</button></div>';
  $('#btn-print').addEventListener('click', () => window.print());
  const setStatus = async (status) => { try { await api('/api/invoices/' + id + '/status', { method: 'POST', body: { status } }); toast('已更新狀態'); render(); } catch (e) { toast(e.message, true); } };
  if ($('#btn-paid')) $('#btn-paid').addEventListener('click', () => setStatus('paid'));
  if ($('#btn-unpaid')) $('#btn-unpaid').addEventListener('click', () => setStatus('unpaid'));
  if ($('#btn-void')) $('#btn-void').addEventListener('click', () => { if (confirm('确定作廢此發票?')) setStatus('void'); });
  if ($('#btn-restore')) $('#btn-restore').addEventListener('click', () => setStatus('unpaid'));
  $('#adj-save').addEventListener('click', async () => {
    try { await api('/api/invoices/' + id, { method: 'PUT', body: { discount: Number($('#adj-discount').value) || 0, tax: Number($('#adj-tax').value) || 0 } }); toast('金額已更新'); render(); } catch (e) { toast(e.message, true); }
  });
  $('#adj-notes-save').addEventListener('click', async () => {
    try { await api('/api/invoices/' + id, { method: 'PUT', body: { notes: $('#adj-notes').value } }); toast('備註已更新'); render(); } catch (e) { toast(e.message, true); }
  });
};

/* ================= Reports ================= */
views.reports = async function (main) {
  const monthStart = todayStr().slice(0, 8) + '01';
  main.innerHTML =
    '<div class="page-head"><div><h1>報表 Reports</h1><div class="sub">营收、疗法、辨证与用药统计</div></div>' +
    '<a class="btn ghost" id="csv-link" href="#">导出 CSV</a></div>' +
    '<div class="card"><div class="toolbar">期間 <input type="date" id="rp-from" value="' + monthStart + '"><span class="muted">至</span><input type="date" id="rp-to" value="' + todayStr() + '"><button class="btn ghost small" id="rp-month">本月</button><button class="btn ghost small" id="rp-90">近90天</button><button class="btn ghost small" id="rp-year">今年</button></div><div id="rp-body"></div></div>';
  const paint = async () => {
    const from = $('#rp-from').value, to = $('#rp-to').value;
    $('#csv-link').href = '/api/reports.csv?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
    const d = await api('/api/reports?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to));
    const t = d.totals;
    const maxMonth = Math.max(1, ...d.monthly.map((m) => Math.max(m.paid, m.unpaid)));
    const bar = (m) => {
      const hP = Math.round(m.paid / maxMonth * 110), hU = Math.round(m.unpaid / maxMonth * 110);
      return '<div class="bar-wrap"><div class="bar-value">' + (m.paid || m.unpaid ? money(Math.max(m.paid, m.unpaid)).replace('RM ', '') : '') + '</div>' +
        '<div style="display:flex;align-items:flex-end;gap:3px;height:112px"><div class="bar" style="height:' + Math.max(2, hP) + 'px" title="已收款 ' + money(m.paid) + '"></div>' +
        (m.unpaid > 0 ? '<div class="bar unpaid" style="height:' + Math.max(2, hU) + 'px" title="未收款 ' + money(m.unpaid) + '"></div>' : '') + '</div>' +
        '<div class="bar-label">' + esc(m.month) + '</div></div>';
    };
    const tbl = (title, head, rows) => '<div class="card"><h2>' + title + '</h2>' + (rows.length ? '<table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">无资料</div>') + '</div>';
    $('#rp-body').innerHTML =
      '<div class="grid stats">' +
      '<div class="stat"><div class="label">就诊次数</div><div class="value">' + t.visits + '</div></div>' +
      '<div class="stat"><div class="label">就诊病人数</div><div class="value">' + t.patients_seen + '</div></div>' +
      '<div class="stat"><div class="label">新病人</div><div class="value">' + t.new_patients + '</div></div>' +
      '<div class="stat"><div class="label">已收款营收</div><div class="value money">' + money(t.revenue_paid) + '</div></div>' +
      '<div class="stat"><div class="label">未收款(全部)</div><div class="value">' + money(t.outstanding) + '</div></div>' +
      '</div>' +
      '<div class="card"><h2>月度营收 (深绿=已收, 金=未收)</h2><div class="chart">' + d.monthly.map(bar).join('') + '</div></div>' +
      tbl('疗法项目统计', '<th>項目</th><th class="num">次数</th><th class="num">营收</th>', d.by_procedure.map((p) => '<tr><td>' + esc(p.name) + '</td><td class="num">' + p.times + '</td><td class="num">' + money(p.revenue) + '</td></tr>').join('')) +
      '<div class="two-col">' +
      tbl('辨证型态分布', '<th>辨证</th><th class="num">次数</th>', d.by_pattern.map((p) => '<tr><td><span class="badge pattern">' + esc(p.pattern) + '</span></td><td class="num">' + p.times + '</td></tr>').join('')) +
      tbl('最常使用药味', '<th>藥材</th><th class="num">处方次数</th>', d.top_herbs.map((h) => '<tr><td>' + esc(h.name) + '</td><td class="num">' + h.times + '</td></tr>').join('')) +
      '</div>';
  };
  $('#rp-from').addEventListener('change', paint);
  $('#rp-to').addEventListener('change', paint);
  $('#rp-month').addEventListener('click', () => { $('#rp-from').value = monthStart; $('#rp-to').value = todayStr(); paint(); });
  $('#rp-90').addEventListener('click', () => { const d90 = new Date(); d90.setDate(d90.getDate() - 90); $('#rp-from').value = d90.toISOString().slice(0, 10); $('#rp-to').value = todayStr(); paint(); });
  $('#rp-year').addEventListener('click', () => { $('#rp-from').value = todayStr().slice(0, 4) + '-01-01'; $('#rp-to').value = todayStr(); paint(); });
  await paint();
};

/* ================= init ================= */
if (!location.hash) location.hash = '#dashboard';
render();
