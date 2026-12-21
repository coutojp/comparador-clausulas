// Comparador de cláusulas: lógica da página. Nada aqui grava ou envia o conteúdo dos documentos.
{
const E = Engine, $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TH = id => (E.THEME_BY_ID[id] || E.THEME_BY_ID.outros).l;
const CDN = { pdf: 'lib/pdf.min.js', pdfw: 'lib/pdf.worker.min.js', zip: 'lib/jszip.min.js' };
let DOCS = [], BASE_IDS = new Set(), PU = [], IDX = null, MIN = null, SEL = null, CUR_THEME = null, SHOW_DIFF = false, PER_OP = 1;
const opts = (() => { try { return JSON.parse(localStorage.getItem('cc_opts') || '{}'); } catch (e) { return {}; } })();
SHOW_DIFF = !!opts.diff; PER_OP = opts.per || 1; const HIDE = new Set(opts.hide || []);
// Só preferências de exibição vão para o armazenamento local; nomes de precedentes sigilosos ficam de fora.
const saveOpts = () => { try { localStorage.setItem('cc_opts', JSON.stringify({ diff: SHOW_DIFF, per: PER_OP, hide: [...HIDE].filter(o => DOCS.some(d => !d.tmp && d.op === o)) })); } catch (e) {} };

// ---------- scripts sob demanda ----------
const loaded = {};
function loadScript(u) { return loaded[u] = loaded[u] || new Promise((ok, ko) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => ko(new Error('Falha ao carregar ' + u)); document.head.appendChild(s); }); }
async function pdfLib() { await loadScript(CDN.pdf); const L = window.pdfjsLib; L.GlobalWorkerOptions.workerSrc = CDN.pdfw; return L; }
async function fileToPages(file, onProg) {
  const buf = new Uint8Array(await file.arrayBuffer()), nm = file.name.toLowerCase();
  if (nm.endsWith('.pdf')) return { pages: await E.pdfToPages(await pdfLib(), buf, onProg), virt: false };
  if (nm.endsWith('.docx')) { await loadScript(CDN.zip); return { pages: await E.docxToPages(window.JSZip, buf), virt: true }; }
  return { pages: E.textToPages(new TextDecoder().decode(buf)), virt: true };
}

// ---------- índice de precedentes ----------
function rebuildIndex() {
  PU = [];
  DOCS.forEach((d, di) => { if (d.base) return; d.u.forEach((u, ui) => { if (u.k === 'pre') return; PU.push({ di, ui }); }); });
  IDX = new E.Index(PU.map(p => DOCS[p.di].u[p.ui]));
}
const docById = id => DOCS.find(d => d.id === id);

// ---------- minuta ----------
// A minuta fica só na memória desta aba (variável MIN): não é gravada nem enviada.
function setMinuta(m) {
  MIN = m; SEL = null; CUR_THEME = null;
  $('#docName').innerHTML = esc(m.nome) + '<small>' + esc(m.sub || '') + '</small>';
  renderDoc();
  $('#rp').innerHTML = '<div class="empty"><h2>Selecione uma cláusula</h2><p>Clique em qualquer cláusula da minuta, ou selecione um trecho com o mouse, para ver como o mesmo tema foi redigido nas escrituras-precedente.</p></div>';
}
function renderDoc() {
  const f = $('#themeFilter').value, q = E.norm($('#find').value.trim());
  let lastH = null, html = '';
  MIN.u.forEach((u, i) => {
    if (f && u.th !== f && !(u.ts || []).includes(f)) return;
    if (q && !E.norm((u.t || '') + ' ' + u.x).includes(q)) return;
    const h = u.a ? u.a + (u.h ? ' — ' + u.h : '') : (u.h || '');
    if (h && h !== lastH && u.k !== 'anexo') html += '<div class="sec">' + esc(h) + '</div>';
    lastH = h;
    const cls = 'u' + (u.k === 'i' ? ' it' : '') + (u.k === 'anexo' ? ' an' : '') + (u.k === 'pre' ? ' pre' : '') + (SEL && SEL.i === i ? ' sel' : '');
    const num = u.k === 'i' ? '(' + u.it + ')' : u.k === 'anexo' ? u.a : u.k === 'pre' ? 'Preâmb.' : u.n;
    const tx = u.k === 'anexo' ? '<span class="tt">' + esc(u.h || u.t) + '</span> ' + esc(u.x.slice(0, 400)) + (u.x.length > 400 ? '…' : '') : esc(u.x);
    html += '<div class="' + cls + '" data-i="' + i + '" tabindex="0" role="button"><div class="n">' + esc(num) + '</div><div class="tx">' + tx + '<span class="chip">' + esc(TH(u.th)) + '</span></div></div>';
  });
  $('#doc').innerHTML = html || '<p class="empty">Nenhuma cláusula com esse filtro.</p>';
}
function selectUnit(i, scroll, auto) {
  const u = MIN.u[i]; SEL = { i, u, x: bodyWithKids(MIN.u, i, 8), t: u.t, label: minLabel(u) }; CUR_THEME = u.th;
  document.querySelectorAll('.u.sel').forEach(e => e.classList.remove('sel'));
  const el = document.querySelector('.u[data-i="' + i + '"]'); if (el) { el.classList.add('sel'); if (scroll) el.scrollIntoView({ block: 'center' }); }
  renderRight();
  if (!auto && window.matchMedia('(max-width:900px)').matches) $('#right').scrollIntoView({ behavior: 'smooth' });
}
function isDesc(arr, j, i) { let g = 0, p = arr[j].par; while (p != null && g++ < 12) { if (p === i) return true; p = arr[p].par; } return false; }
function kids(arr, i, max) { const out = []; for (let j = i + 1; j < arr.length && out.length < (max || 12); j++) { if (!isDesc(arr, j, i)) break; out.push(arr[j]); } return out; }
const titleOnly = u => u.k === 'c' && u.x.length < 110 && !/[.;]$/.test(u.x);
function bodyWithKids(arr, i, max) { const u = arr[i]; if (!titleOnly(u) && !(u.k === 'c' && /:$/.test(u.x))) return u.x; const ks = kids(arr, i, max); return u.x + (ks.length ? '\n' + ks.map(k => (k.k === 'i' ? '(' + k.it + ') ' : k.n + ' ') + k.x).join('\n') : ''); }
function minLabel(u) { return u.k === 'pre' ? 'Preâmbulo' : u.k === 'anexo' ? u.a : 'Cláusula ' + u.n + (u.it ? ' (' + u.it + ')' : ''); }

// ---------- correspondências ----------
function findMatches() {
  const qtext = (SEL.t || '') + ' ' + SEL.x, th = CUR_THEME;
  const { scores, q } = IDX.search(qtext);
  const byOp = new Map();
  for (let k = 0; k < PU.length; k++) {
    const s = scores[k]; if (!s) continue;
    const { di, ui } = PU[k], d = DOCS[di];
    if (MIN.srcId && d.id === MIN.srcId) continue;
    const u = d.u[ui], inT = u.th === th || (u.ts || []).includes(th);
    const adj = s * (inT ? 1 : 0.3) * (u.a ? 0.6 : 1);
    const key = d.op; if (HIDE.has(key)) continue; if (!byOp.has(key)) byOp.set(key, []);
    byOp.get(key).push({ k, di, ui, s: adj, inT });
  }
  const ops = [];
  byOp.forEach((arr, op) => { arr.sort((a, b) => b.s - a.s); arr.length = Math.min(arr.length, 6); arr.forEach(m => { if (m.inT && IDX.coverage(q, m.k) < 0.45) m.inT = false; }); ops.push({ op, arr, best: arr[0].s }); });
  // operações sem nenhuma correspondência também aparecem
  const seen = new Set(ops.map(o => o.op));
  DOCS.forEach(d => { if (!d.base && !seen.has(d.op) && !HIDE.has(d.op) && !(MIN.srcId && d.id === MIN.srcId)) { seen.add(d.op); ops.push({ op: d.op, arr: [], best: 0 }); } });
  ops.sort((a, b) => (b.arr[0] && b.arr[0].inT) - (a.arr[0] && a.arr[0].inT) || b.best - a.best);
  return { ops, q };
}

function unitText(d, u) { return (u.t && !u.x.startsWith(u.t) ? u.t + ': ' : '') + u.x; }
function renderMatchText(text) {
  if (!SHOW_DIFF) return esc(text);
  const df = E.diff(SEL.x, text);
  if (!df) return esc(text) + '<div class="note">Texto longo demais para destacar diferenças.</div>';
  return df.map(p => p.t === '=' ? esc(p.s) : p.t === '+' ? '<ins>' + esc(p.s) + '</ins>' : '<del>' + esc(p.s) + '</del>').join(' ');
}
function matchHTML(m, q) {
  const d = DOCS[m.di]; let u = d.u[m.ui], src = d, amNote = '';
  const showOrig = !!(m.orig);
  if (u.am && u.am.length) {
    const a = u.am[u.am.length - 1], ad = docById(a.d), au = ad && ad.u[a.i];
    if (au) {
      if (!showOrig) { src = ad; u = Object.assign({}, u, { x: au.x, p: au.p, q: au.q }); }
      amNote = '<div class="amd">' + (showOrig ? 'Redação original. Esta cláusula foi alterada pelo ' : 'Nova redação dada pelo ') + esc(ad.nome) + ' (p. ' + au.p + ').<button type="button" data-orig="' + m.k + '">' + (showOrig ? 'Ver nova redação' : 'Ver redação original') + '</button></div>';
    }
  }
  const par = u.par != null ? d.u[u.par] : null;
  const ctx = par && u.k === 'i' ? '<div class="ctx">Parte da Cl. ' + esc(par.n) + ': “' + esc(par.x.slice(0, 160)) + (par.x.length > 160 ? '…' : '') + '”</div>' : '';
  const ov = Math.round(IDX.coverage(q, m.k) * 100);
  const pg = u.q && u.q !== u.p ? 'p. ' + u.p + '–' + u.q : 'p. ' + u.p;
  const text = src === d && (titleOnly(u) || /:$/.test(u.x)) ? bodyWithKids(d.u, m.ui, 8) : unitText(d, u);
  const chips = [u.th].concat(u.ts || []).map((t, i) => '<span class="chip' + (i ? ' g' : '') + '">' + esc(TH(t)) + '</span>').join('');
  return '<div class="m"><div class="ref"><b>' + esc(E.label(u)) + '</b><span>' + esc(pg) + (src !== d ? ' do aditamento' : '') + '</span>' + chips +
    (m.inT ? '' : '<span class="chip g">fora do tema</span>') +
    '<span class="meter" title="Quanto dos termos da cláusula da minuta aparece neste precedente"><i><b style="width:' + ov + '%"></b></i>' + ov + '%</span>' +
    '<button class="lnk" type="button" data-copy="' + m.k + '">Copiar</button></div>' + amNote + ctx +
    '<div class="tx">' + renderMatchText(text) + '</div></div>';
}
let LAST = null; const ORIG = new Set(), EXPAND = new Set(), NEAR = new Set();
function renderRight() {
  if (!SEL) return;
  const { ops, q } = findMatches(); LAST = { ops, q };
  const themeOpts = E.THEMES.concat([E.THEME_BY_ID.outros]).map(t => '<option value="' + t.id + '"' + (t.id === CUR_THEME ? ' selected' : '') + '>' + esc(t.l) + '</option>').join('');
  let h = '<div class="q"><div class="lab">Comparando: ' + esc(SEL.label) + '</div>' +
    '<div class="meta"><label class="note" for="selTheme">Tema</label><select id="selTheme">' + themeOpts + '</select>' + '</div>' +
    '</div>';
  const allOps = [...new Set(DOCS.filter(d => !d.base && !(MIN.srcId && d.id === MIN.srcId)).map(d => d.op))];
  h += '<div class="opts pick"><span>Comparar com:</span>' + allOps.map(o => '<label class="opchk"><input type="checkbox" data-op="' + esc(o) + '"' + (HIDE.has(o) ? '' : ' checked') + '>' + esc(o) + '</label>').join('') + '</div>';
  h += '<div class="opts"><label><input type="checkbox" id="optDiff"' + (SHOW_DIFF ? ' checked' : '') + '>Destacar diferenças em relação à minuta</label>' +
    '<label>Por operação <select id="optPer"><option value="1"' + (PER_OP == 1 ? ' selected' : '') + '>melhor correspondência</option><option value="3"' + (PER_OP == 3 ? ' selected' : '') + '>3 melhores</option></select></label>' +
    (SHOW_DIFF ? '<span class="legend"><ins>só no precedente</ins> · <del>só na minuta</del></span>' : '') + '</div>';
  ops.forEach((o, oi) => {
    const d0 = DOCS.find(d => d.op === o.op && !d.base);
    const ads = DOCS.filter(d => d.base && docById(d.base) && docById(d.base).op === o.op);
    h += '<article class="card"><div class="hd"><span class="op">' + esc(o.op) + (d0 && d0.tmp ? '<span class="sig">sigiloso</span>' : '') + '</span>' + (d0 && d0.data ? '<span class="note">Emissão ' + esc(d0.data) + '</span>' : '') +
      '<span class="dn">' + esc(d0 ? d0.nome : '') + (ads.length ? ' · com ' + esc(ads.map(a => a.nome.split(' — ')[0]).join(', ')) : '') + (d0 && d0.arquivo ? ' · arquivo “' + esc(d0.arquivo) + '”' : '') + '</span></div>';
    const good = o.arr.filter(m => m.inT);
    if (!good.length) {
      h += '<div class="none absent">Na escritura de ' + esc(o.op) + ' não há cláusula equivalente a esta.' + (o.arr.length ? ' <button class="lnk" type="button" data-near="' + esc(o.op) + '">' + (NEAR.has(o.op) ? 'Ocultar trecho mais parecido' : 'Ver o trecho mais parecido') + '</button>' : '') + '</div>';
      if (NEAR.has(o.op) && o.arr[0]) { o.arr[0].orig = ORIG.has(o.arr[0].k); h += matchHTML(o.arr[0], q); }
      h += '</article>'; return;
    }
    const list = good.slice(0, EXPAND.has(o.op) ? 6 : PER_OP);
    list.forEach(m => { m.orig = ORIG.has(m.k); h += matchHTML(m, q); });
    const rest = good.length - list.length;
    if (rest > 0) h += '<div class="more"><button class="lnk" type="button" data-exp="' + esc(o.op) + '">Mais ' + rest + ' correspondência' + (rest > 1 ? 's' : '') + '</button></div>';
    else if (EXPAND.has(o.op)) h += '<div class="more"><button class="lnk" type="button" data-exp="' + esc(o.op) + '">Mostrar menos</button></div>';
    h += '</article>';
  });
  $('#rp').innerHTML = h;
}
let flashT; function flash(msg) { let f = $('#flash'); if (!f) { f = document.createElement('div'); f.id = 'flash'; f.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px;font-size:14px;z-index:20;max-width:92vw'; document.body.appendChild(f); } f.textContent = msg; f.style.display = 'block'; clearTimeout(flashT); flashT = setTimeout(() => f.style.display = 'none', 5000); }

// ---------- eventos ----------
$('#doc').addEventListener('click', e => { if (String(window.getSelection()).trim().length > 30) return; const el = e.target.closest('.u'); if (el) selectUnit(+el.dataset.i); });
$('#doc').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('u')) { e.preventDefault(); selectUnit(+e.target.dataset.i); } });
$('#left').addEventListener('mouseup', () => setTimeout(() => {
  const s = window.getSelection(), t = String(s).trim(), fb = $('#floatSel');
  if (t.length < 30 || !s.rangeCount || !$('#doc').contains(s.anchorNode)) { fb.style.display = 'none'; return; }
  const r = s.getRangeAt(0).getBoundingClientRect(), lr = $('#left').getBoundingClientRect();
  fb.style.top = (r.bottom - lr.top + $('#left').scrollTop + 6) + 'px'; fb.style.left = Math.max(8, Math.min(r.left - lr.left, lr.width - 240)) + 'px'; fb.style.display = 'inline-flex'; fb.dataset.t = t;
}, 0));
$('#floatSel').addEventListener('click', () => {
  const t = $('#floatSel').dataset.t; $('#floatSel').style.display = 'none';
  const sc = E.classify([{ i: 0, k: 'c', n: '', it: '', t: '', x: t, h: '' }])[0];
  const el = window.getSelection().anchorNode && window.getSelection().anchorNode.parentElement && window.getSelection().anchorNode.parentElement.closest('.u');
  const base = el ? MIN.u[+el.dataset.i] : null;
  SEL = { i: -1, u: null, x: t, t: '', label: 'Trecho selecionado' + (base ? ' (' + minLabel(base) + ')' : '') }; CUR_THEME = sc.th !== 'outros' ? sc.th : (base ? base.th : 'outros');
  renderRight();
});
$('#rp').addEventListener('change', e => {
  if (e.target.id === 'selTheme') { CUR_THEME = e.target.value; renderRight(); }
  if (e.target.id === 'optDiff') { SHOW_DIFF = e.target.checked; saveOpts(); renderRight(); }
  if (e.target.dataset.op != null) { const o = e.target.dataset.op; e.target.checked ? HIDE.delete(o) : HIDE.add(o); saveOpts(); renderRight(); return; }
  if (e.target.id === 'optPer') { PER_OP = +e.target.value; saveOpts(); renderRight(); }
});
$('#rp').addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'selMore') { const b = $('#selBody'); b.classList.toggle('clamp'); t.textContent = b.classList.contains('clamp') ? 'Ver texto completo' : 'Recolher'; }
  else if (t.dataset.orig != null) { const k = +t.dataset.orig; ORIG.has(k) ? ORIG.delete(k) : ORIG.add(k); renderRight(); }
  else if (t.dataset.near != null) { const o = t.dataset.near; NEAR.has(o) ? NEAR.delete(o) : NEAR.add(o); renderRight(); }
  else if (t.dataset.exp != null) { const o = t.dataset.exp; EXPAND.has(o) ? EXPAND.delete(o) : EXPAND.add(o); renderRight(); }
  else if (t.dataset.copy != null) {
    const box = t.closest('.m').querySelector('.tx'), ref = t.closest('.card').querySelector('.op').textContent + ', ' + t.closest('.m').querySelector('.ref b').textContent + ', ' + t.closest('.m').querySelector('.ref span').textContent;
    const txt = box.innerText.replace(/\s+/g, ' ') + '\n(' + ref + ')';
    navigator.clipboard.writeText(txt).then(() => flash('Redação copiada com a referência.'), () => flash('Não foi possível copiar; selecione o texto manualmente.'));
  }
});
$('#themeFilter').addEventListener('change', renderDoc);
let findT; $('#find').addEventListener('input', () => { clearTimeout(findT); findT = setTimeout(renderDoc, 150); });
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

$('#fileIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  $('#docName').innerHTML = esc(f.name) + '<small>Lendo o arquivo…</small>';
  $('#doc').innerHTML = '<div id="loading">Extraindo o texto… <span id="lp"></span></div>';
  try {
    const { pages, virt } = await fileToPages(f, (p, n) => { const s = $('#lp'); if (s) s.textContent = 'página ' + p + ' de ' + n; });
    const u = E.classify(E.segment(pages));
    if (u.filter(x => x.k !== 'pre').length < 3) throw new Error('Pouco texto reconhecido. Se for um PDF digitalizado (imagem), ele precisa de OCR antes.');
    setMinuta({ nome: f.name, sub: u.length + ' cláusulas e itens' + (virt ? '' : ' · ' + pages.length + ' páginas'), u, virt });
  } catch (err) { $('#doc').innerHTML = '<div class="empty"><h2>Não consegui ler o arquivo</h2><p>' + esc(err.message || err) + '</p></div>'; $('#docName').textContent = f.name; }
});
$('#pasteBtn').addEventListener('click', () => $('#pasteDlg').showModal());
$('#pasteOk').addEventListener('click', () => {
  const t = $('#pasteTx').value.trim(); if (!t) return;
  const u = E.classify(E.segment([t.split(/\r?\n/)]));
  setMinuta({ nome: $('#pasteName').value || 'Minuta colada', sub: u.length + ' cláusulas e itens', u, virt: true }); $('#pasteDlg').close();
  const first = u.findIndex(x => x.k !== 'pre'); if (first >= 0) selectUnit(first);
});

function showDemo() {
  const d = docById('br262');
  setMinuta({ nome: 'Exemplo: BR 262 MG aberta como minuta', sub: 'Abra a sua minuta no botão acima. Enquanto isso, esta escritura fica fora da comparação.', u: d.u.map(x => Object.assign({}, x)), srcId: d.id, demo: true });
  const i = MIN.u.findIndex(u => u.k === 'i' && /inadimplemento de qualquer obrigação financeira/i.test(u.x));
  if (i >= 0) selectUnit(i, !window.matchMedia('(max-width:900px)').matches, true);
}

// ---------- precedentes sigilosos (só na memória desta aba) ----------
let SEC_N = 0;
$('#secIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  if (!DOCS.length) { flash('Aguarde a base de precedentes terminar de carregar.'); return; }
  flash('Lendo ' + f.name + '…');
  try {
    const { pages, virt } = await fileToPages(f);
    const u = E.classify(E.segment(pages));
    if (u.filter(x => x.k !== 'pre').length < 3) throw new Error('pouco texto reconhecido. Se for um PDF digitalizado (imagem), ele precisa de OCR antes.');
    const base = f.name.replace(/\.[^.]+$/, '');
    let op = base, n = 1; while (DOCS.some(d => d.op === op)) op = base + ' (' + (++n) + ')';
    DOCS.push({ id: 'sig' + (++SEC_N), op, nome: f.name, tipo: 'Sigiloso, só nesta aba', paginas: virt ? null : pages.length, u, tmp: true });
    rebuildIndex(); if (SEL) renderRight();
    flash(op + ' incluído na comparação. Fica só nesta aba e some ao fechá-la.');
  } catch (err) { flash('Não consegui ler ' + f.name + ': ' + (err.message || err)); }
});
function removeSecret(id) {
  DOCS = DOCS.filter(d => d.id !== id); rebuildIndex();
  if (MIN && MIN.srcId === id) showDemo(); else if (SEL) renderRight();
}
$('#wipeBtn').addEventListener('click', () => {
  DOCS = DOCS.filter(d => !d.tmp); rebuildIndex();
  $('#pasteTx').value = ''; document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (DOCS.length) showDemo();
  flash('Minuta e precedentes sigilosos apagados desta página.');
});

// ---------- base de precedentes ----------
function renderPrecList() {
  const rows = DOCS.map(d => '<tr><td><b>' + esc(d.op) + '</b>' + (d.tmp ? '<span class="sig">sigiloso</span>' : '') + '<br><span class="note">' + esc(d.nome) + (d.base ? ' · altera ' + esc((docById(d.base) || {}).op || '') : '') + '</span></td><td>' + esc(d.tipo || '') + '</td><td class="r">' + (d.paginas || '—') + ' p.</td><td class="r">' + d.u.length + '</td><td>' +
    (!d.base ? '<button class="lnk" type="button" data-asmin="' + esc(d.id) + '">Abrir como minuta</button>' : '') + (d.tmp ? '<br><button class="lnk" type="button" data-rmsec="' + esc(d.id) + '">Remover</button>' : '') + '</td></tr>').join('');
  $('#precList').innerHTML = '<table class="stack"><thead><tr><th>Operação</th><th>Tipo</th><th>Páginas</th><th>Cláusulas</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
}
$('#precBtn').addEventListener('click', () => { renderPrecList(); $('#precDlg').showModal(); });
$('#precList').addEventListener('click', e => {
  if (e.target.dataset.rmsec) { removeSecret(e.target.dataset.rmsec); renderPrecList(); return; }
  const asmin = e.target.dataset.asmin;
  if (asmin) { const d = docById(asmin); $('#precDlg').close(); setMinuta({ nome: d.op + ' (precedente aberto como minuta)', sub: d.nome + ' · fica fora da comparação', u: d.u.map(x => Object.assign({}, x)), srcId: d.id, demo: true }); }
});
// ---------- início ----------
(async function init() {
  try {
    const res = await fetch('precedentes.json');
    const total = 2100000; let got = 0; const rd = res.body && res.body.getReader ? res.body.getReader() : null; let txt = '';
    if (rd) { const dec = new TextDecoder(); for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; txt += dec.decode(value, { stream: true }); const s = $('#lp'); if (s) s.textContent = Math.min(99, Math.round(100 * got / total)) + '%'; } txt += dec.decode(); }
    else txt = await res.text();
    DOCS = JSON.parse(txt); DOCS.forEach(d => BASE_IDS.add(d.id));
  } catch (e) { $('#doc').innerHTML = '<div class="empty"><h2>Falha ao carregar os precedentes</h2><p>Recarregue a página.</p></div>'; return; }
  rebuildIndex();
  E.THEMES.concat([E.THEME_BY_ID.outros]).forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.l; $('#themeFilter').appendChild(o); });
  // Versões anteriores guardavam a última minuta no navegador; apaga essa cópia, se existir.
  try { localStorage.removeItem('cc_minuta'); } catch (e) {}
  showDemo();
})();
}
