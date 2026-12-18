#!/usr/bin/env node
'use strict';
/* TCM Clinic Management App — zero-dependency server (Node >= 22, built-in node:sqlite) */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'clinic.db');
const PUBLIC_DIR = path.join(__dirname, 'public');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mrn TEXT UNIQUE,
  last_name TEXT DEFAULT '',
  first_name TEXT DEFAULT '',
  dob TEXT,
  gender TEXT,
  ic_number TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  allergies TEXT,
  medical_history TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS procedures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT DEFAULT '',
  price REAL DEFAULT 0,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS herbs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  latin_name TEXT DEFAULT '',
  category TEXT DEFAULT '',
  price_per_gram REAL DEFAULT 0,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_date TEXT NOT NULL,
  chief_complaint TEXT,
  history_present TEXT,
  four_exams TEXT,
  tongue TEXT,
  pulse TEXT,
  pattern_diff TEXT,
  treatment_plan TEXT,
  clinical_notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS visit_procedures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  procedure_id INTEGER REFERENCES procedures(id) ON DELETE SET NULL,
  name TEXT,
  quantity REAL DEFAULT 1,
  unit_price REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS prescriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  herbs TEXT NOT NULL,
  doses INTEGER DEFAULT 7,
  preparation TEXT DEFAULT 'Decoction',
  notes TEXT,
  price_per_dose REAL DEFAULT 0,
  total REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT UNIQUE,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id INTEGER REFERENCES visits(id) ON DELETE SET NULL,
  issue_date TEXT NOT NULL,
  status TEXT DEFAULT 'unpaid',
  subtotal REAL DEFAULT 0,
  discount REAL DEFAULT 0,
  tax REAL DEFAULT 0,
  total REAL DEFAULT 0,
  paid_date TEXT,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  kind TEXT DEFAULT 'other',
  description TEXT,
  quantity REAL DEFAULT 1,
  unit_price REAL DEFAULT 0,
  amount REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_visits_patient ON visits(patient_id);
CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date);
CREATE INDEX IF NOT EXISTS idx_inv_patient ON invoices(patient_id);
CREATE INDEX IF NOT EXISTS idx_inv_date ON invoices(issue_date);
`);

const patCols = db.prepare('PRAGMA table_info(patients)').all().map((c) => c.name);
if (!patCols.includes('ic_number')) db.exec('ALTER TABLE patients ADD COLUMN ic_number TEXT');

/* ---------------- seed ---------------- */
function seedIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) AS c FROM procedures').get().c;
  if (n > 0) return;
  console.log('Seeding demo data...');
  const insP = db.prepare('INSERT INTO procedures (name, category, price) VALUES (?,?,?)');
  [
    ['針灸 Acupuncture', 'Acupuncture', 450],
    ['電針 Electro-acupuncture', 'Acupuncture', 550],
    ['温灸 Warm-needle moxibustion', 'Moxibustion', 350],
    ['艾灸盒 Moxa-box therapy', 'Moxibustion', 300],
    ['拔罐 Cupping', 'Cupping', 250],
    ['刮痧 Gua sha', 'Manual therapy', 250],
    ['推拿 Tui Na massage', 'Manual therapy', 500],
    ['耳穴壓豆 Ear seeds', 'Other', 200],
  ].forEach((p) => insP.run(...p));

  const insH = db.prepare('INSERT INTO herbs (name, latin_name, category, price_per_gram) VALUES (?,?,?,?)');
  [
    ['黃耆', 'Astragali Radix', 'Tonics', 0.35], ['黨參', 'Codonopsis Radix', 'Tonics', 0.60],
    ['白朮', 'Atractylodis Macrocephalae Rhizoma', 'Tonics', 0.45], ['茯苓', 'Poria', 'Water-draining', 0.35],
    ['甘草', 'Glycyrrhizae Radix', 'Tonics', 0.20], ['當歸', 'Angelicae Sinensis Radix', 'Blood', 0.90],
    ['川芎', 'Chuanxiong Rhizoma', 'Blood', 0.55], ['白芍', 'Paeoniae Radix Alba', 'Blood', 0.50],
    ['熟地黃', 'Rehmanniae Radix Praeparata', 'Blood', 0.55], ['人參', 'Ginseng Radix', 'Tonics', 3.00],
    ['柴胡', 'Bupleuri Radix', 'Interior wind', 0.80], ['香附', 'Cyperi Rhizoma', 'Qi-regulating', 0.40],
    ['陳皮', 'Citri Reticulatae Pericarpium', 'Qi-regulating', 0.30], ['半夏', 'Pinelliae Rhizoma', 'Phlegm', 0.50],
    ['黃芩', 'Scutellariae Radix', 'Heat-clearing', 0.45], ['薄荷', 'Menthae Haplocalycis Herba', 'Exterior wind', 0.25],
    ['桔梗', 'Platycodi Radix', 'Phlegm', 0.35], ['枳殼', 'Aurantii Fructus Immaturus', 'Qi-regulating', 0.40],
    ['防風', 'Saposhnikovia Radix', 'Exterior wind', 0.50], ['桂枝', 'Cinnamomi Ramulus', 'Exterior wind', 0.35],
    ['白芷', 'Angelicae Dahuricae Radix', 'Exterior wind', 0.30], ['生薑', 'Zingiberis Rhizoma Recens', 'Exterior wind', 0.15],
    ['大棗', 'Jujubae Fructus', 'Tonics', 0.20], ['獨活', 'Angelicae Pubescentis Radix', 'Wind-damp', 0.50],
    ['桑寄生', 'Taxilli Herba', 'Wind-damp', 0.45], ['杜仲', 'Eucommiae Cortex', 'Tonics', 0.50],
  ].forEach((h) => insH.run(...h));

  const herbId = (name) => db.prepare('SELECT id FROM herbs WHERE name=?').get(name).id;
  const insPat = db.prepare('INSERT INTO patients (mrn, last_name, first_name, dob, gender, phone, address, allergies, medical_history) VALUES (?,?,?,?,?,?,?,?,?)');
  const p1 = Number(insPat.run('MRN-0001', '陳', '美玲', '1965-03-12', 'F', '0912-345-678', '台北市大安區和平東路一段100號', '青黴素过敏', '高血壓、胃食道逆流').lastInsertRowid);
  const p2 = Number(insPat.run('MRN-0002', '林', '大衛', '1978-09-04', 'M', '0922-111-222', '新北市板橋區文化路二段50號', '無', '健康').lastInsertRowid);
  const p3 = Number(insPat.run('MRN-0003', '張', '小華', '1992-11-20', 'F', '0933-888-999', '台中市西屯區台灣大道三段800號', '無', '輕微貧血').lastInsertRowid);

  const insV = db.prepare('INSERT INTO visits (patient_id, visit_date, chief_complaint, history_present, four_exams, tongue, pulse, pattern_diff, treatment_plan, clinical_notes) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const v1 = Number(insV.run(p1, '2026-12-01', '兩脅脹痛、易怒、月經不調 3 個月', '患者近三月因工作壓力致情志抑鬱,胸脅脹滿,善嘆息,食慾減退,睡眠淺。', '神色暗淡,形体中等,語聲低微', '舌淡紅、苔薄白', '脈弦細', '肝鬱脾虛', '疏肝解鬱、健脾養血,取穴:太衝、期門、三陰交、足三里', '首次針灸治療,留針30分鐘。').lastInsertRowid);
  const v2 = Number(insV.run(p2, '2026-12-05', '鼻塞流清涕、畏寒輕身痛 2 天', '昨日受涼,今晨開始惡寒輕身痛,鼻塞流清涕,無發熱。', '精神稍倦,鼻黏膜水腫', '舌淡紅、苔薄白', '脈浮緊', '風寒束表', '辛溫解表、宣肺通竅,取穴:風池、列缺、合谷、迎香', '加拔風門、肺俞。').lastInsertRowid);
  const v3 = Number(insV.run(p3, '2026-12-10', '頭暈乏力、面色蒼白、心悸', '病後氣血未復,動則心悸氣短,納差,眠淺多夢。', '面色蒼白,唇甲色淡', '舌淡、苔薄白', '脈細弱', '氣血兩虛', '補益氣血,取穴:氣海、血海、足三里、三陰交,配艾灸', '開八珍湯加味。').lastInsertRowid);

  const insVP = db.prepare('INSERT INTO visit_procedures (visit_id, procedure_id, name, quantity, unit_price) VALUES (?,?,?,?,?)');
  const proc = (name) => db.prepare('SELECT id, price FROM procedures WHERE name=?').get(name);
  let pr = proc('針灸 Acupuncture'); insVP.run(v1, pr.id, '針灸 Acupuncture', 1, pr.price);
  pr = proc('拔罐 Cupping'); insVP.run(v1, pr.id, '拔罐 Cupping', 1, pr.price);
  pr = proc('針灸 Acupuncture'); insVP.run(v2, pr.id, '針灸 Acupuncture', 1, pr.price);
  pr = proc('温灸 Warm-needle moxibustion'); insVP.run(v3, pr.id, '温灸 Warm-needle moxibustion', 1, pr.price);

  const insPr = db.prepare('INSERT INTO prescriptions (visit_id, herbs, doses, preparation, notes, price_per_dose, total) VALUES (?,?,?,?,?,?,?)');
  const mkPresc = (visitId, herbs, doses, prep) => {
    const perDose = herbs.reduce((s, h) => s + (h.grams || 0) * (db.prepare('SELECT price_per_gram FROM herbs WHERE id=?').get(h.herb_id).price_per_gram), 0);
    insPr.run(visitId, JSON.stringify(herbs), doses, prep, '', Math.round(perDose * 100) / 100, Math.round(perDose * doses * 100) / 100);
  };
  mkPresc(v1, [
    { herb_id: herbId('柴胡'), grams: 12 }, { herb_id: herbId('當歸'), grams: 12 }, { herb_id: herbId('白芍'), grams: 12 },
    { herb_id: herbId('白朮'), grams: 12 }, { herb_id: herbId('茯苓'), grams: 12 }, { herb_id: herbId('甘草'), grams: 6 },
    { herb_id: herbId('薄荷'), grams: 4 }, { herb_id: herbId('生薑'), grams: 3 }, { herb_id: herbId('大棗'), grams: 4 },
  ], 7, 'Decoction 湯劑 (逍遥散加減)');
  mkPresc(v3, [
    { herb_id: herbId('人參'), grams: 6 }, { herb_id: herbId('黃耆'), grams: 15 }, { herb_id: herbId('白朮'), grams: 10 },
    { herb_id: herbId('茯苓'), grams: 10 }, { herb_id: herbId('當歸'), grams: 10 }, { herb_id: herbId('川芎'), grams: 8 },
    { herb_id: herbId('白芍'), grams: 10 }, { herb_id: herbId('熟地黃'), grams: 12 }, { herb_id: herbId('甘草'), grams: 5 },
  ], 7, 'Decoction 湯劑 (八珍湯加減)');

  const insInv = db.prepare('INSERT INTO invoices (invoice_no, patient_id, visit_id, issue_date, status, subtotal, discount, tax, total, paid_date, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const insII = db.prepare('INSERT INTO invoice_items (invoice_id, kind, description, quantity, unit_price, amount) VALUES (?,?,?,?,?,?)');
  const inv1 = Number(insInv.run('INV-20261201-0001', p1, v1, '2026-12-01', 'paid', 1491, 0, 0, 1491, '2026-12-01', '').lastInsertRowid);
  insII.run(inv1, 'procedure', '針灸 Acupuncture', 1, 450, 450);
  insII.run(inv1, 'procedure', '拔罐 Cupping', 1, 250, 250);
  insII.run(inv1, 'prescription', '中藥處方 7 劑 湯劑 (逍遥散加減)', 7, 113, 791);
  const inv2 = Number(insInv.run('INV-20261210-0001', p3, v3, '2026-12-10', 'unpaid', 1102.5, 0, 0, 1102.5, '', '').lastInsertRowid);
  insII.run(inv2, 'procedure', '温灸 Warm-needle moxibustion', 1, 350, 350);
  insII.run(inv2, 'prescription', '中藥處方 7 劑 湯劑 (八珍湯加減)', 7, 107.5, 752.5);
  console.log('Demo data ready.');
}
seedIfEmpty();

/* ---------------- helpers ---------------- */
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5e6) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('invalid JSON')); } });
    req.on('error', reject);
  });
}
const routes = [];
function route(method, pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
}
function getVisit(id) {
  const v = db.prepare('SELECT v.*, p.last_name, p.first_name, p.mrn FROM visits v JOIN patients p ON p.id=v.patient_id WHERE v.id=?').get(id);
  if (!v) return null;
  v.procedures = db.prepare('SELECT vp.*, pr.category FROM visit_procedures vp LEFT JOIN procedures pr ON pr.id=vp.procedure_id WHERE vp.visit_id=?').all(id);
  v.prescriptions = db.prepare('SELECT * FROM prescriptions WHERE visit_id=?').all(id).map((r) => ({ ...r, herbs: JSON.parse(r.herbs) }));
  v.invoice = db.prepare('SELECT id, invoice_no, status, total FROM invoices WHERE visit_id=?').get(id) || null;
  return v;
}
function priceHerbs(herbs) {
  let perDose = 0;
  for (const h of herbs || []) {
    if (!h.herb_id) continue;
    const row = db.prepare('SELECT price_per_gram FROM herbs WHERE id=?').get(Number(h.herb_id));
    if (row) perDose += (Number(h.grams) || 0) * row.price_per_gram;
  }
  return round2(perDose);
}
function setVisitChildren(visitId, body) {
  db.prepare('DELETE FROM visit_procedures WHERE visit_id=?').run(visitId);
  for (const p of body.procedures || []) {
    const cat = p.procedure_id ? db.prepare('SELECT name, price FROM procedures WHERE id=?').get(Number(p.procedure_id)) : null;
    const qty = Math.max(1, Number(p.quantity) || 1);
    const price = cat ? cat.price : round2(p.unit_price);
    db.prepare('INSERT INTO visit_procedures (visit_id, procedure_id, name, quantity, unit_price) VALUES (?,?,?,?,?)')
      .run(visitId, p.procedure_id ? Number(p.procedure_id) : null, cat ? cat.name : (p.name || ''), qty, price);
  }
  db.prepare('DELETE FROM prescriptions WHERE visit_id=?').run(visitId);
  for (const rx of body.prescriptions || []) {
    const doses = Math.max(1, Number(rx.doses) || 1);
    const perDose = priceHerbs(rx.herbs);
    db.prepare('INSERT INTO prescriptions (visit_id, herbs, doses, preparation, notes, price_per_dose, total) VALUES (?,?,?,?,?,?,?)')
      .run(visitId, JSON.stringify(rx.herbs || []), doses, rx.preparation || 'Decoction', rx.notes || '', perDose, round2(perDose * doses));
  }
}
function nextInvoiceNo(date) {
  const stamp = (date || '').replace(/-/g, '');
  const n = db.prepare('SELECT COUNT(*) AS c FROM invoices WHERE issue_date=? AND invoice_no LIKE ?').get(date, 'INV-' + stamp + '-%').c;
  return 'INV-' + stamp + '-' + String(n + 1).padStart(4, '0');
}
function recomputeInvoice(invId) {
  const items = db.prepare('SELECT quantity, unit_price FROM invoice_items WHERE invoice_id=?').all(invId);
  const inv = db.prepare('SELECT * FROM invoices WHERE id=?').get(invId);
  const subtotal = round2(items.reduce((s, i) => s + i.quantity * i.unit_price, 0));
  const total = round2(subtotal - (inv.discount || 0) + (inv.tax || 0));
  db.prepare('UPDATE invoices SET subtotal=?, total=? WHERE id=?').run(subtotal, total, invId);
  return total;
}
function setInvoiceItems(invId, items) {
  db.prepare('DELETE FROM invoice_items WHERE invoice_id=?').run(invId);
  for (const it of items || []) {
    const qty = Number(it.quantity) || 1;
    const price = round2(it.unit_price);
    db.prepare('INSERT INTO invoice_items (invoice_id, kind, description, quantity, unit_price, amount) VALUES (?,?,?,?,?,?)')
      .run(invId, it.kind || 'other', it.description || '', qty, price, round2(qty * price));
  }
  return recomputeInvoice(invId);
}
function getInvoice(id) {
  const inv = db.prepare('SELECT i.*, p.last_name, p.first_name, p.mrn FROM invoices i JOIN patients p ON p.id=i.patient_id WHERE i.id=?').get(id);
  if (!inv) return null;
  inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY id').all(id);
  return inv;
}

/* ---------------- routes: patients ---------------- */
route('GET', '/api/patients', (req, res, p, q) => {
  let sql = 'SELECT * FROM patients';
  const args = [];
  if (q.q) {
    sql += ' WHERE mrn LIKE ? OR last_name LIKE ? OR first_name LIKE ? OR phone LIKE ?';
    const like = '%' + q.q + '%';
    args.push(like, like, like, like);
  }
  sql += ' ORDER BY id DESC LIMIT 500';
  const rows = db.prepare(sql).all(...args);
  for (const r of rows) r.visit_count = db.prepare('SELECT COUNT(*) AS c FROM visits WHERE patient_id=?').get(r.id).c;
  json(res, 200, rows);
});
route('POST', '/api/patients', async (req, res, p, q, body) => {
  if (!body.last_name && !body.first_name) return json(res, 400, { error: '姓名至少填一项' });
  const mrn = body.mrn || ('MRN-' + String(db.prepare('SELECT COUNT(*) AS c FROM patients').get().c + 1).padStart(4, '0'));
  const r = db.prepare('INSERT INTO patients (mrn, last_name, first_name, dob, gender, ic_number, phone, email, address, allergies, medical_history, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(mrn, body.last_name || '', body.first_name || '', body.dob || null, body.gender || null, body.ic_number || null, body.phone || null, body.email || null, body.address || null, body.allergies || null, body.medical_history || null, body.notes || null);
  json(res, 201, db.prepare('SELECT * FROM patients WHERE id=?').get(Number(r.lastInsertRowid)));
});
route('GET', '/api/patients/:id', (req, res, p) => {
  const pat = db.prepare('SELECT * FROM patients WHERE id=?').get(Number(p.id));
  if (!pat) return json(res, 404, { error: '找不到病人' });
  pat.visits = db.prepare('SELECT * FROM visits WHERE patient_id=? ORDER BY visit_date DESC, id DESC').all(pat.id);
  json(res, 200, pat);
});
route('PUT', '/api/patients/:id', async (req, res, p, q, body) => {
  const ex = db.prepare('SELECT id FROM patients WHERE id=?').get(Number(p.id));
  if (!ex) return json(res, 404, { error: '找不到病人' });
  db.prepare('UPDATE patients SET last_name=?, first_name=?, dob=?, gender=?, ic_number=?, phone=?, email=?, address=?, allergies=?, medical_history=?, notes=? WHERE id=?')
    .run(body.last_name ?? '', body.first_name ?? '', body.dob ?? null, body.gender ?? null, body.ic_number ?? null, body.phone ?? null, body.email ?? null, body.address ?? null, body.allergies ?? null, body.medical_history ?? null, body.notes ?? null, Number(p.id));
  json(res, 200, db.prepare('SELECT * FROM patients WHERE id=?').get(Number(p.id)));
});
route('DELETE', '/api/patients/:id', (req, res, p) => {
  db.prepare('DELETE FROM patients WHERE id=?').run(Number(p.id));
  json(res, 200, { ok: true });
});

/* ---------------- routes: visits (case notes) ---------------- */
route('GET', '/api/visits', (req, res, p, q) => {
  let sql = 'SELECT v.*, p.last_name, p.first_name, p.mrn FROM visits v JOIN patients p ON p.id=v.patient_id WHERE 1=1';
  const args = [];
  if (q.patient_id) { sql += ' AND v.patient_id=?'; args.push(Number(q.patient_id)); }
  if (q.from) { sql += ' AND v.visit_date>=?'; args.push(q.from); }
  if (q.to) { sql += ' AND v.visit_date<=?'; args.push(q.to); }
  if (q.q) { sql += ' AND (p.last_name LIKE ? OR p.first_name LIKE ? OR p.mrn LIKE ? OR v.pattern_diff LIKE ?)'; const l = '%' + q.q + '%'; args.push(l, l, l, l); }
  sql += ' ORDER BY v.visit_date DESC, v.id DESC LIMIT 500';
  json(res, 200, db.prepare(sql).all(...args));
});
route('POST', '/api/visits', async (req, res, p, q, body) => {
  if (!body.patient_id || !body.visit_date) return json(res, 400, { error: 'patient_id 與 visit_date 為必填' });
  const r = db.prepare('INSERT INTO visits (patient_id, visit_date, chief_complaint, history_present, four_exams, tongue, pulse, pattern_diff, treatment_plan, clinical_notes) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(Number(body.patient_id), body.visit_date, body.chief_complaint || null, body.history_present || null, body.four_exams || null, body.tongue || null, body.pulse || null, body.pattern_diff || null, body.treatment_plan || null, body.clinical_notes || null);
  const id = Number(r.lastInsertRowid);
  setVisitChildren(id, body);
  json(res, 201, getVisit(id));
});
route('GET', '/api/visits/:id', (req, res, p) => {
  const v = getVisit(Number(p.id));
  if (!v) return json(res, 404, { error: '找不到病歷紀錄' });
  json(res, 200, v);
});
route('PUT', '/api/visits/:id', async (req, res, p, q, body) => {
  const ex = db.prepare('SELECT id FROM visits WHERE id=?').get(Number(p.id));
  if (!ex) return json(res, 404, { error: '找不到病歷紀錄' });
  db.prepare('UPDATE visits SET visit_date=?, chief_complaint=?, history_present=?, four_exams=?, tongue=?, pulse=?, pattern_diff=?, treatment_plan=?, clinical_notes=? WHERE id=?')
    .run(body.visit_date, body.chief_complaint || null, body.history_present || null, body.four_exams || null, body.tongue || null, body.pulse || null, body.pattern_diff || null, body.treatment_plan || null, body.clinical_notes || null, Number(p.id));
  setVisitChildren(Number(p.id), body);
  json(res, 200, getVisit(Number(p.id)));
});
route('DELETE', '/api/visits/:id', (req, res, p) => {
  db.prepare('DELETE FROM visits WHERE id=?').run(Number(p.id));
  json(res, 200, { ok: true });
});

/* ---------------- routes: procedures & herbs catalogs ---------------- */
route('GET', '/api/procedures', (req, res, p, q) => {
  json(res, 200, db.prepare('SELECT * FROM procedures' + (q.all ? '' : ' WHERE active=1') + ' ORDER BY category, name').all());
});
route('POST', '/api/procedures', async (req, res, p, q, body) => {
  if (!body.name) return json(res, 400, { error: 'name 為必填' });
  const r = db.prepare('INSERT INTO procedures (name, category, price, active) VALUES (?,?,?,?)')
    .run(body.name, body.category || '', round2(body.price), body.active === 0 ? 0 : 1);
  json(res, 201, db.prepare('SELECT * FROM procedures WHERE id=?').get(Number(r.lastInsertRowid)));
});
route('PUT', '/api/procedures/:id', async (req, res, p, q, body) => {
  db.prepare('UPDATE procedures SET name=?, category=?, price=?, active=? WHERE id=?')
    .run(body.name, body.category || '', round2(body.price), body.active === 0 ? 0 : 1, Number(p.id));
  json(res, 200, db.prepare('SELECT * FROM procedures WHERE id=?').get(Number(p.id)));
});
route('DELETE', '/api/procedures/:id', (req, res, p) => {
  db.prepare('DELETE FROM procedures WHERE id=?').run(Number(p.id));
  json(res, 200, { ok: true });
});
route('GET', '/api/herbs', (req, res, p, q) => {
  json(res, 200, db.prepare('SELECT * FROM herbs' + (q.all ? '' : ' WHERE active=1') + ' ORDER BY category, name').all());
});
route('POST', '/api/herbs', async (req, res, p, q, body) => {
  if (!body.name) return json(res, 400, { error: 'name 為必填' });
  const r = db.prepare('INSERT INTO herbs (name, latin_name, category, price_per_gram, active) VALUES (?,?,?,?,?)')
    .run(body.name, body.latin_name || '', body.category || '', round2(body.price_per_gram), body.active === 0 ? 0 : 1);
  json(res, 201, db.prepare('SELECT * FROM herbs WHERE id=?').get(Number(r.lastInsertRowid)));
});
route('PUT', '/api/herbs/:id', async (req, res, p, q, body) => {
  db.prepare('UPDATE herbs SET name=?, latin_name=?, category=?, price_per_gram=?, active=? WHERE id=?')
    .run(body.name, body.latin_name || '', body.category || '', round2(body.price_per_gram), body.active === 0 ? 0 : 1, Number(p.id));
  json(res, 200, db.prepare('SELECT * FROM herbs WHERE id=?').get(Number(p.id)));
});
route('DELETE', '/api/herbs/:id', (req, res, p) => {
  db.prepare('DELETE FROM herbs WHERE id=?').run(Number(p.id));
  json(res, 200, { ok: true });
});

/* ---------------- routes: invoices ---------------- */
route('GET', '/api/invoices', (req, res, p, q) => {
  let sql = 'SELECT i.*, p.last_name, p.first_name, p.mrn FROM invoices i JOIN patients p ON p.id=i.patient_id WHERE 1=1';
  const args = [];
  if (q.status) { sql += ' AND i.status=?'; args.push(q.status); }
  if (q.from) { sql += ' AND i.issue_date>=?'; args.push(q.from); }
  if (q.to) { sql += ' AND i.issue_date<=?'; args.push(q.to); }
  if (q.patient_id) { sql += ' AND i.patient_id=?'; args.push(Number(q.patient_id)); }
  sql += ' ORDER BY i.issue_date DESC, i.id DESC LIMIT 500';
  json(res, 200, db.prepare(sql).all(...args));
});
route('POST', '/api/invoices', async (req, res, p, q, body) => {
  if (!body.patient_id) return json(res, 400, { error: 'patient_id 為必填' });
  const date = body.issue_date || new Date().toISOString().slice(0, 10);
  const r = db.prepare('INSERT INTO invoices (invoice_no, patient_id, visit_id, issue_date, status, discount, tax, notes) VALUES (?,?,?,?,?,?,?,?)')
    .run('TMP-' + Date.now(), Number(body.patient_id), body.visit_id || null, date, body.status || 'unpaid', round2(body.discount), round2(body.tax), body.notes || '');
  const id = Number(r.lastInsertRowid);
  db.prepare('UPDATE invoices SET invoice_no=? WHERE id=?').run(nextInvoiceNo(date), id);
  setInvoiceItems(id, body.items);
  json(res, 201, getInvoice(id));
});
route('POST', '/api/invoices/from-visit', async (req, res, p, q, body) => {
  const v = getVisit(Number(body.visit_id));
  if (!v) return json(res, 404, { error: '找不到病歷紀錄' });
  const dup = db.prepare('SELECT id FROM invoices WHERE visit_id=?').get(v.id);
  if (dup) return json(res, 409, { error: '此就诊已開立發票', invoice_id: dup.id });
  const date = body.issue_date || new Date().toISOString().slice(0, 10);
  const items = [];
  for (const pr of v.procedures) items.push({ kind: 'procedure', description: pr.name, quantity: pr.quantity, unit_price: pr.unit_price });
  for (const rx of v.prescriptions) items.push({ kind: 'prescription', description: '中藥處方 ' + rx.doses + ' 劑 ' + rx.preparation, quantity: rx.doses, unit_price: rx.price_per_dose });
  const r = db.prepare('INSERT INTO invoices (invoice_no, patient_id, visit_id, issue_date, status, discount, tax, notes) VALUES (?,?,?,?,?,?,?,?)')
    .run('TMP-' + Date.now(), v.patient_id, v.id, date, 'unpaid', round2(body.discount), 0, body.notes || '');
  const id = Number(r.lastInsertRowid);
  db.prepare('UPDATE invoices SET invoice_no=? WHERE id=?').run(nextInvoiceNo(date), id);
  setInvoiceItems(id, items);
  json(res, 201, getInvoice(id));
});
route('GET', '/api/invoices/:id', (req, res, p) => {
  const inv = getInvoice(Number(p.id));
  if (!inv) return json(res, 404, { error: '找不到發票' });
  json(res, 200, inv);
});
route('PUT', '/api/invoices/:id', async (req, res, p, q, body) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE id=?').get(Number(p.id));
  if (!inv) return json(res, 404, { error: '找不到發票' });
  db.prepare('UPDATE invoices SET issue_date=?, discount=?, tax=?, notes=? WHERE id=?')
    .run(body.issue_date || inv.issue_date, round2(body.discount ?? inv.discount), round2(body.tax ?? inv.tax), body.notes ?? inv.notes, inv.id);
  if (Array.isArray(body.items)) setInvoiceItems(inv.id, body.items); else recomputeInvoice(inv.id);
  json(res, 200, getInvoice(inv.id));
});
route('POST', '/api/invoices/:id/status', async (req, res, p, q, body) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE id=?').get(Number(p.id));
  if (!inv) return json(res, 404, { error: '找不到發票' });
  if (!['unpaid', 'paid', 'void'].includes(body.status)) return json(res, 400, { error: 'status 必須為 unpaid/paid/void' });
  db.prepare('UPDATE invoices SET status=?, paid_date=? WHERE id=?').run(body.status, body.status === 'paid' ? (body.paid_date || new Date().toISOString().slice(0, 10)) : null, inv.id);
  json(res, 200, getInvoice(inv.id));
});
route('DELETE', '/api/invoices/:id', (req, res, p) => {
  db.prepare('DELETE FROM invoices WHERE id=?').run(Number(p.id));
  json(res, 200, { ok: true });
});

/* ---------------- routes: dashboard & reports ---------------- */
route('GET', '/api/dashboard', (req, res, p, q) => {
  const today = q.date || new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  json(res, 200, {
    date: today,
    today_visits: db.prepare('SELECT COUNT(*) AS c FROM visits WHERE visit_date=?').get(today).c,
    month_visits: db.prepare('SELECT COUNT(*) AS c FROM visits WHERE substr(visit_date,1,7)=?').get(month).c,
    total_patients: db.prepare('SELECT COUNT(*) AS c FROM patients').get().c,
    month_revenue: round2(db.prepare("SELECT COALESCE(SUM(total),0) AS s FROM invoices WHERE status='paid' AND substr(issue_date,1,7)=?").get(month).s),
    outstanding: round2(db.prepare("SELECT COALESCE(SUM(total),0) AS s FROM invoices WHERE status='unpaid'").get().s),
    today_list: db.prepare('SELECT v.*, p.last_name, p.first_name, p.mrn FROM visits v JOIN patients p ON p.id=v.patient_id WHERE v.visit_date=? ORDER BY v.id DESC').all(today),
    recent_visits: db.prepare('SELECT v.*, p.last_name, p.first_name, p.mrn FROM visits v JOIN patients p ON p.id=v.patient_id ORDER BY v.visit_date DESC, v.id DESC LIMIT 8').all(),
  });
});
function reportData(from, to) {
  const visits = db.prepare('SELECT * FROM visits WHERE visit_date BETWEEN ? AND ?').all(from, to);
  const patientsSeen = db.prepare('SELECT COUNT(DISTINCT patient_id) AS c FROM visits WHERE visit_date BETWEEN ? AND ?').get(from, to).c;
  const newPatients = db.prepare('SELECT COUNT(*) AS c FROM patients WHERE date(created_at) BETWEEN ? AND ?').get(from, to).c;
  const paidRows = db.prepare("SELECT COALESCE(SUM(total),0) AS total FROM invoices WHERE status='paid' AND issue_date BETWEEN ? AND ?").get(from, to);
  const outstanding = round2(db.prepare("SELECT COALESCE(SUM(total),0) AS s FROM invoices WHERE status='unpaid'").get().s);
  const byProcedure = db.prepare('SELECT vp.name, COUNT(*) AS times, round(SUM(vp.quantity*vp.unit_price), 2) AS revenue FROM visit_procedures vp JOIN visits v ON v.id=vp.visit_id WHERE v.visit_date BETWEEN ? AND ? GROUP BY vp.name ORDER BY revenue DESC').all(from, to);
  const patternCounts = {};
  for (const v of visits) if (v.pattern_diff) patternCounts[v.pattern_diff] = (patternCounts[v.pattern_diff] || 0) + 1;
  const byPattern = Object.entries(patternCounts).map(([pattern, times]) => ({ pattern, times })).sort((a, b) => b.times - a.times).slice(0, 10);
  const herbCounts = {};
  const herbNames = {};
  for (const h of db.prepare('SELECT id, name FROM herbs').all()) herbNames[h.id] = h.name;
  const rxs = db.prepare('SELECT p.herbs FROM prescriptions p JOIN visits v ON v.id=p.visit_id WHERE v.visit_date BETWEEN ? AND ?').all(from, to);
  for (const rx of rxs) for (const h of JSON.parse(rx.herbs)) {
    const key = herbNames[Number(h.herb_id)] || h.name || ('#' + h.herb_id);
    herbCounts[key] = (herbCounts[key] || 0) + 1;
  }
  const topHerbs = Object.entries(herbCounts).map(([name, times]) => ({ name, times })).sort((a, b) => b.times - a.times).slice(0, 10);
  const monthly = db.prepare("SELECT substr(issue_date,1,7) AS month, round(SUM(CASE WHEN status='paid' THEN total ELSE 0 END), 2) AS paid, round(SUM(CASE WHEN status='unpaid' THEN total ELSE 0 END), 2) AS unpaid FROM invoices GROUP BY month ORDER BY month DESC LIMIT 6").all().reverse();
  return {
    from, to,
    totals: { visits: visits.length, patients_seen: patientsSeen, new_patients: newPatients, revenue_paid: round2(paidRows.total), outstanding },
    by_procedure: byProcedure, by_pattern: byPattern, top_herbs: topHerbs, monthly,
  };
}
route('GET', '/api/reports', (req, res, p, q) => {
  const to = q.to || new Date().toISOString().slice(0, 10);
  const from = q.from || to.slice(0, 8) + '01';
  json(res, 200, reportData(from, to));
});
route('GET', '/api/reports.csv', (req, res, p, q) => {
  const to = q.to || new Date().toISOString().slice(0, 10);
  const from = q.from || to.slice(0, 8) + '01';
  const rows = db.prepare('SELECT i.invoice_no, i.issue_date, i.status, p.mrn, p.last_name || p.first_name AS patient, ii.kind, ii.description, ii.quantity, ii.unit_price, ii.amount FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id JOIN patients p ON p.id=i.patient_id WHERE i.issue_date BETWEEN ? AND ? ORDER BY i.issue_date, i.id').all(from, to);
  const esc = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const lines = ['invoice_no,issue_date,status,mrn,patient,kind,description,quantity,unit_price,amount'];
  for (const r of rows) lines.push([r.invoice_no, r.issue_date, r.status, r.mrn, r.patient, r.kind, r.description, r.quantity, r.unit_price, r.amount].map(esc).join(','));
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="report-' + from + '-to-' + to + '.csv"' });
  res.end('\uFEFF' + lines.join('\r\n'));
});

/* ---------------- static + dispatch ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res) {
  let fp = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  fp = fp.replace(/\/[.][.]/g, '');
  const full = path.join(PUBLIC_DIR, fp);
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
}
async function dispatch(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.re);
        if (!m) continue;
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : null;
        return await r.handler(req, res, params, Object.fromEntries(url.searchParams), body);
      }
      return json(res, 404, { error: 'not found' });
    }
    serveStatic(req, res);
  } catch (e) {
    console.error(e);
    json(res, 500, { error: e.message || 'internal error' });
  }
}
const server = http.createServer(dispatch);
if (require.main === module) server.listen(PORT, HOST, () => console.log('TCM Clinic app running at http://' + HOST + ':' + PORT + ' (db: ' + DB_PATH + ')'));

module.exports = { db, dispatch, getVisit, getInvoice, reportData };
