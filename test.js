'use strict';
/* In-process API smoke test (no network needed) */
const { EventEmitter } = require('node:events');
const { dispatch } = require('./server.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); }
}
function request(method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url; req.destroy = () => {};
    const res = {
      statusCode: 0, chunks: [],
      writeHead(code) { this.statusCode = code; },
      end(d) { if (d !== undefined) this.chunks.push(String(d)); resolve({ code: this.statusCode, body: this.chunks.join('') }); },
    };
    dispatch(req, res).catch((e) => resolve({ code: 500, body: JSON.stringify({ error: String(e && e.message) }) }));
    if (body !== undefined) setTimeout(() => { req.emit('data', JSON.stringify(body)); req.emit('end'); }, 20);
    else setTimeout(() => req.emit('end'), 20);
  });
}
const j = (r) => { try { return JSON.parse(r.body); } catch { return null; } };

(async () => {
  let r = await request('GET', '/api/dashboard');
  check('dashboard 200', r.code === 200 && j(r).total_patients >= 3, r.body.slice(0, 200));

  r = await request('GET', '/api/patients');
  check('patients list', r.code === 200 && j(r).length === 3, r.body.slice(0, 200));

  r = await request('POST', '/api/patients', { last_name: '_test', first_name: 'Temp', gender: 'M', phone: '0900-000-000' });
  check('create patient', r.code === 201 && j(r).mrn, r.body);
  const pid = j(r).id;

  r = await request('PUT', '/api/patients/' + pid, { last_name: '_test2', first_name: 'Temp2', dob: '1990-01-01', gender: 'F', allergies: 'none' });
  check('update patient', r.code === 200 && j(r).last_name === '_test2' && j(r).dob === '1990-01-01', r.body);

  const herbs = j(await request('GET', '/api/herbs'));
  const procs = j(await request('GET', '/api/procedures'));
  check('herb catalog', herbs.length >= 20, herbs.length);
  check('procedure catalog', procs.length >= 8, procs.length);

  r = await request('POST', '/api/visits', {
    patient_id: pid, visit_date: '2026-12-14', chief_complaint: 'test CC', tongue: 'test tongue', pulse: 'test pulse',
    pattern_diff: 'test pattern', treatment_plan: 'test plan',
    procedures: [{ procedure_id: procs[0].id, quantity: 2 }],
    prescriptions: [{ herbs: [{ herb_id: herbs[0].id, grams: 10 }], doses: 3, preparation: 'test prep' }],
  });
  check('create visit w/ procedures+rx', r.code === 201, r.body.slice(0, 300));
  const v = j(r);
  const vid = v.id;
  check('visit procedures saved', v.procedures.length === 1 && v.procedures[0].quantity === 2 && v.procedures[0].unit_price === procs[0].price, v.procedures);
  const expectPerDose = Math.round(10 * herbs[0].price_per_gram * 100) / 100;
  check('rx pricing computed', v.prescriptions.length === 1 && Math.abs(v.prescriptions[0].price_per_dose - expectPerDose) < 0.01 && Math.abs(v.prescriptions[0].total - expectPerDose * 3) < 0.01, v.prescriptions);

  r = await request('GET', '/api/visits/' + vid);
  check('get visit', r.code === 200 && j(r).chief_complaint === 'test CC', r.body.slice(0, 200));

  r = await request('PUT', '/api/visits/' + vid, { visit_date: '2026-12-14', pattern_diff: 'updated pattern', procedures: [], prescriptions: [] });
  check('update visit clears children', r.code === 200 && j(r).procedures.length === 0 && j(r).prescriptions.length === 0, r.body.slice(0, 200));
  // re-add for invoice test
  r = await request('PUT', '/api/visits/' + vid, {
    visit_date: '2026-12-14', pattern_diff: 'updated pattern',
    procedures: [{ procedure_id: procs[0].id, quantity: 1 }],
    prescriptions: [{ herbs: [{ herb_id: herbs[0].id, grams: 10 }], doses: 2 }],
  });
  check('re-add visit children', r.code === 200 && j(r).procedures.length === 1 && j(r).prescriptions.length === 1, r.body.slice(0, 200));

  r = await request('POST', '/api/invoices/from-visit', { visit_id: vid });
  check('invoice from visit', r.code === 201, r.body.slice(0, 300));
  const inv = j(r);
  const iid = inv.id;
  const expectTotal = Math.round((procs[0].price + 2 * expectPerDose) * 100) / 100;
  check('invoice total', Math.abs(inv.total - expectTotal) < 0.01 && inv.items.length === 2, inv);
  check('invoice_no format', /^INV-\d{8}-\d{4}$/.test(inv.invoice_no), inv.invoice_no);

  r = await request('POST', '/api/invoices/from-visit', { visit_id: vid });
  check('duplicate invoice rejected', r.code === 409, r.body);

  r = await request('POST', '/api/invoices/' + iid + '/status', { status: 'paid' });
  check('mark paid', r.code === 200 && j(r).status === 'paid' && j(r).paid_date, r.body.slice(0, 200));

  r = await request('PUT', '/api/invoices/' + iid, { discount: 100 });
  check('invoice discount', r.code === 200 && Math.abs(j(r).total - (expectTotal - 100)) < 0.01, r.body.slice(0, 300));

  r = await request('POST', '/api/invoices', { patient_id: pid, items: [{ kind: 'other', description: 'manual item', quantity: 1, unit_price: 200 }] });
  check('manual invoice', r.code === 201 && j(r).total === 200, r.body.slice(0, 200));
  const mid = j(r).id;

  r = await request('GET', '/api/reports?from=2026-12-01&to=2026-12-31');
  check('reports', r.code === 200 && j(r).totals.visits >= 4 && j(r).by_procedure.length > 0, r.body.slice(0, 300));

  r = await request('GET', '/api/reports.csv?from=2026-12-01&to=2026-12-31');
  check('reports csv', r.code === 200 && r.body.charCodeAt(0) === 0xFEFF && r.body.includes('invoice_no'), r.body.slice(0, 100));

  r = await request('POST', '/api/procedures', { name: '_test proc', category: 'Test', price: 123 });
  const newProc = j(r);
  check('create procedure', r.code === 201 && newProc.price === 123, r.body);
  r = await request('PUT', '/api/procedures/' + newProc.id, { name: '_test proc2', category: 'Test', price: 200 });
  check('update procedure', r.code === 200 && j(r).price === 200, r.body);
  r = await request('DELETE', '/api/procedures/' + newProc.id);
  check('delete procedure', r.code === 200, r.body);

  r = await request('POST', '/api/herbs', { name: '_test herb', price_per_gram: 1.5 });
  const newHerb = j(r);
  check('create herb', r.code === 201, r.body);
  r = await request('PUT', '/api/herbs/' + newHerb.id, { name: '_test herb2', price_per_gram: 2.5 });
  check('update herb', r.code === 200 && j(r).price_per_gram === 2.5, r.body);
  r = await request('DELETE', '/api/herbs/' + newHerb.id);
  check('delete herb', r.code === 200, r.body);

  r = await request('POST', '/api/visits', {});
  check('validation 400', r.code === 400, r.body);
  r = await request('GET', '/api/nope');
  check('404 api', r.code === 404, r.body);

  r = await request('DELETE', '/api/invoices/' + mid);
  check('delete manual invoice', r.code === 200, r.body);
  r = await request('DELETE', '/api/visits/' + vid);
  check('delete visit', r.code === 200, r.body);
  r = await request('DELETE', '/api/patients/' + pid);
  check('delete patient', r.code === 200, r.body);
  r = await request('GET', '/api/visits/' + vid);
  check('deleted visit 404', r.code === 404, r.body);

  console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
