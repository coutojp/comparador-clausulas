// Comparador de cláusulas: lógica da página. Nada aqui grava ou envia o conteúdo dos documentos.
{
const E = Engine, $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TH = id => (E.THEME_BY_ID[id] || E.THEME_BY_ID.outros).l;
// Bibliotecas de terceiros, conferidas por hash antes do uso. Nunca rodam nesta página: só no leitor isolado.
const LIBS = {
  pdf: [['lib/pdf.min.mjs', 'sha384-8Nzt4NtLKsO5Ksqwrdc+JzLh0297H8590bi0lcBPKcMRxReio/DNZsRsiBMZydqe'], ['lib/pdf.worker.min.mjs', 'sha384-h2OX4gf3I6e1sZFfB/7wpAKzqaygzUba1e7GWT5x1gZqWrNDRIrSERQHlEFPSfu+']],
  docx: [['lib/jszip.min.js', 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG']]
};
let DOCS = [], BASE_IDS = new Set(), PU = [], IDX = null, MIN = null, SEL = null, CUR_THEME = null, SHOW_DIFF = false, PER_OP = 1;
const opts = (() => { try { return JSON.parse(localStorage.getItem('cc_opts') || '{}'); } catch (e) { return {}; } })();
SHOW_DIFF = !!opts.diff; PER_OP = opts.per || 1; const HIDE = new Set(opts.hide || []);
// Só preferências de exibição vão para o armazenamento local, nunca o conteúdo da minuta.
const saveOpts = () => { try { localStorage.setItem('cc_opts', JSON.stringify({ diff: SHOW_DIFF, per: PER_OP, hide: [...HIDE] })); } catch (e) {} };

// ---------- leitor isolado ----------
// PDF e Word são abertos em leitor.html, num iframe sem acesso a esta página e sem saída para a internet.
// Cada arquivo tem o seu Worker lá dentro, encerrado assim que a leitura termina ou é cancelada. Só volta texto.
const V = '?v=202612222300', CANCELADA = new Error('Leitura cancelada.');
let LEITURA = null; // leitura em andamento: função que a cancela
const cancelRead = () => { if (LEITURA) LEITURA(); };
// Código do leitor (público) fica em memória depois do primeiro uso: dá para abrir outro arquivo sem internet.
const FONTES = {};
function fonte(u, integrity) {
  return FONTES[u] = FONTES[u] || fetch(u + V, integrity ? { integrity } : {}).then(r => { if (!r.ok) throw 0; return r.text(); })
    .catch(() => { delete FONTES[u]; throw new Error('Falha ao carregar ' + u + '. Recarregue a página e tente de novo.'); });
}
let QUADRO = null;
function quadro() {
  return QUADRO = QUADRO || new Promise(ok => {
    const fr = document.createElement('iframe');
    fr.setAttribute('sandbox', 'allow-scripts'); fr.hidden = true; fr.title = 'Leitor isolado'; fr.src = 'leitor.html' + V;
    fr.onload = () => ok(fr); document.body.appendChild(fr);
  });
}
function lerIsolado(tipo, file, onProg) {
  cancelRead();
  return new Promise((ok, ko) => {
    const canal = new MessageChannel(), porta = canal.port1; let prazo, acabou = false;
    const fim = (f, v) => { if (acabou) return; acabou = true; clearTimeout(prazo); porta.postMessage('fim'); porta.close(); if (LEITURA === cancelar) LEITURA = null; f(v); };
    const cancelar = () => fim(ko, CANCELADA);
    LEITURA = cancelar;
    porta.onmessage = ({ data: m }) => {
      if (acabou) return;
      if (m.vivo) clearTimeout(prazo);
      else if (m.erro != null) fim(ko, new Error(String(m.erro)));
      else if (m.r) fim(ok, m.r);
      else if (onProg) onProg(Number(m.p), Number(m.n));
    };
    Promise.all([file.arrayBuffer(), fonte('engine.js'), fonte('leitor-worker.js'), ...LIBS[tipo].map(l => fonte(...l))]).then(async ([buf, motor, leitor, ...libs]) => {
      if (acabou) return;
      prazo = setTimeout(() => {
        if (QUADRO) { QUADRO.then(f => f.remove()); QUADRO = null; }
        fim(ko, new Error('O leitor isolado não abriu neste navegador. Atualize o navegador ou use “Colar texto”.'));
      }, 20000);
      const fr = await quadro(); if (acabou) return;
      fr.contentWindow.postMessage({ codigo: [motor, '\n', leitor], tarefa: { tipo, buf, libs } }, '*', [canal.port2, buf]);
    }).catch(err => fim(ko, err));
  });
}
async function fileToPages(file, onProg) {
  const nm = file.name.toLowerCase();
  if (nm.endsWith('.pdf')) return { pages: (await lerIsolado('pdf', file, onProg)).map(p => p.map(String)), virt: false };
  if (nm.endsWith('.docx')) return { pages: E.docxToPages(await lerIsolado('docx', file)), virt: true };
  return { pages: E.textToPages(await file.text()), virt: true };
}

// ---------- índice de precedentes ----------
function rebuildIndex() {
  PU = [];
  DOCS.forEach((d, di) => { d.u.forEach((u, ui) => { if (u.k === 'pre') return; PU.push({ di, ui }); }); });
  IDX = new E.Index(PU.map(p => DOCS[p.di].u[p.ui]));
}
const docById = id => DOCS.find(d => d.id === id);
// Aditamentos já vêm incorporados à escritura: u.ad aponta o aditamento que deu a redação, u.o guarda a redação original.
const adOf = (d, u) => u.ad != null && d && d.ads ? d.ads[u.ad] : null;
const orig = u => u.o ? Object.assign({}, u, u.o) : u;
const pgs = u => u.q && u.q !== u.p ? 'p. ' + u.p + '–' + u.q : 'p. ' + u.p;

// ---------- minuta ----------
// A minuta fica só na memória desta aba (variável MIN): não é gravada nem enviada.
function setMinuta(m) {
  cancelRead();
  MIN = m; SEL = null; CUR_THEME = null;
  $('#docName').innerHTML = esc(m.nome) + '<small>' + esc(m.sub || '') + '</small>';
  renderDoc();
  $('#rp').innerHTML = '<div class="empty"><h2>Selecione uma cláusula</h2><p>Clique em qualquer cláusula da minuta, ou selecione um trecho com o mouse, para ver como o mesmo tema foi redigido nas escrituras-precedente.</p></div>';
}
// Busca na minuta: sem diferenciar maiúsculas nem acentos. Devolve os trechos [início, fim] de cada ocorrência no texto original.
function findHits(s, q) {
  if (!q || !E.norm(s).includes(q)) return [];
  let n = ''; const at = [], hits = [];
  for (let i = 0; i < s.length; i++) { const c = E.norm(s[i]); for (let j = 0; j < c.length; j++) at.push(i); n += c; }
  for (let p = n.indexOf(q); p >= 0; p = n.indexOf(q, p + q.length)) hits.push([at[p], p + q.length < at.length ? at[p + q.length] : s.length]);
  return hits;
}
function mark(s, q) {
  let out = '', last = 0;
  findHits(s, q).forEach(([a, b]) => { out += esc(s.slice(last, a)) + '<mark>' + esc(s.slice(a, b)) + '</mark>'; last = b; });
  return out + esc(s.slice(last));
}
const findQuery = () => { const q = E.norm($('#find').value.replace(/\s+/g, ' ').trim()); return q.length > 1 ? q : ''; };
let HITS = [], HIT = -1;
function goHit(i) {
  if (!HITS.length) return;
  if (HITS[HIT]) HITS[HIT].classList.remove('cur');
  HIT = (i + HITS.length) % HITS.length;
  const el = HITS[HIT]; el.classList.add('cur'); $('#findCount').textContent = (HIT + 1) + ' de ' + HITS.length;
  scrollLeftTo(el);
}
function scrollLeftTo(el) { const l = $('#left'), r = el.getBoundingClientRect(), lr = l.getBoundingClientRect(); l.scrollTop += r.top - lr.top - l.clientHeight / 2; }
function runFind() {
  const was = HITS[HIT] && HITS[HIT].closest('.u').dataset.i;
  renderDoc();
  if (HITS.length) goHit(0);
  else if (!findQuery() && was != null) { const el = document.querySelector('.u[data-i="' + was + '"]'); if (el) scrollLeftTo(el); } // busca limpa: a minuta volta inteira, no ponto em que estava
}
function renderDoc() {
  const f = $('#themeFilter').value, q = findQuery();
  let lastH = null, html = ''; const src = MIN.srcId ? docById(MIN.srcId) : null;
  MIN.u.forEach((u, i) => {
    if (f && u.th !== f && !(u.ts || []).includes(f)) return;
    const an = u.k === 'anexo', ttl = an ? u.h || u.t : '';
    if (q && !E.norm(u.x).includes(q) && !E.norm(ttl).includes(q)) return;
    const h = u.a ? u.a + (u.h ? ' — ' + u.h : '') : (u.h || '');
    if (h && h !== lastH && u.k !== 'anexo') html += '<div class="sec">' + esc(h) + '</div>';
    lastH = h;
    const cls = 'u' + (u.k === 'i' ? ' it' : '') + (u.k === 'anexo' ? ' an' : '') + (u.k === 'pre' ? ' pre' : '') + (SEL && SEL.i === i ? ' sel' : '');
    const num = u.k === 'i' ? '(' + u.it + ')' : u.k === 'anexo' ? u.a : u.k === 'pre' ? 'Preâmb.' : (u.n || 'Trecho');
    const tx = an ? '<span class="tt">' + mark(ttl, q) + '</span> ' + (q ? mark(u.x, q) : esc(u.x.slice(0, 400)) + (u.x.length > 400 ? '…' : '')) : mark(u.x, q);
    html += '<div class="' + cls + '" data-i="' + i + '" tabindex="0" role="button"><div class="n">' + esc(num) + '</div><div class="tx">' + tx + '<span class="chip">' + esc(u.free ? 'Sem tema' : TH(u.th)) + '</span>' + (adOf(src, u) ? '<span class="chip g">' + (u.novo ? 'incluída pelo ' : 'redação do ') + esc(adOf(src, u).nome) + '</span>' : '') + '</div></div>';
  });
  $('#doc').innerHTML = html || '<p class="empty">Nenhuma cláusula com esse filtro.</p>';
  HITS = [...document.querySelectorAll('#doc mark')]; HIT = -1;
  $('#left').classList.toggle('finding', !!q); $('#findNav').hidden = !q;
  $('#findCount').textContent = HITS.length ? HITS.length + (HITS.length > 1 ? ' ocorrências' : ' ocorrência') : 'Não encontrada';
  $('#findPrev').disabled = $('#findNext').disabled = !HITS.length;
}
function selectUnit(i, scroll, auto) {
  const u = MIN.u[i]; SEL = { i, u, x: u.x, t: u.t, label: minLabel(u) }; CUR_THEME = u.free ? '' : u.th;
  document.querySelectorAll('.u.sel').forEach(e => e.classList.remove('sel'));
  const el = document.querySelector('.u[data-i="' + i + '"]'); if (el) { el.classList.add('sel'); if (scroll) el.scrollIntoView({ block: 'center' }); }
  renderRight();
  if (!auto && window.matchMedia('(max-width:900px)').matches) $('#right').scrollIntoView({ behavior: 'smooth' });
}
const titleOnly = u => u.k === 'c' && u.x.length < 110 && !/[.;:]$/.test(u.x);
function minLabel(u) { return u.k === 'pre' ? 'Preâmbulo' : u.k === 'anexo' ? u.a : !u.n ? 'Texto colado' : 'Cláusula ' + u.n + (u.it ? ' (' + u.it + ')' : ''); }

// ---------- correspondências ----------
// Compara-se só o texto da unidade clicada com o de cada unidade dos precedentes, sem subcláusulas nem itens.
// O texto decide se há equivalente; o tema só ajuda a ordenar (decisões do usuário). Ninguém é descartado por causa do tema.
// Numa cláusula curta ou título, não basta que uma cláusula longa contenha as mesmas palavras: a semelhança tem de ser nos dois sentidos.
const isEquiv = (c, short) => c.cov >= 0.35 && (c.dice >= 0.25 || (!short && c.cov >= 0.6));
function findMatches() {
  const qtext = (SEL.t || '') + ' ' + SEL.x, th = CUR_THEME, qHead = !!(SEL.u && titleOnly(SEL.u));
  const { scores, q } = IDX.search(qtext), short = !!SEL.u && Object.keys(q).length < 8;
  const byOp = new Map();
  for (let k = 0; k < PU.length; k++) {
    if (!scores[k]) continue;
    const { di, ui } = PU[k], d = DOCS[di];
    if (MIN.srcId && d.id === MIN.srcId) continue;
    const key = d.op; if (HIDE.has(key)) continue;
    const u = d.u[ui], inT = !th || u.th === th || (u.ts || []).includes(th), c = IDX.compare(q, k);
    const s = (0.4 * c.cov + 0.6 * c.dice) * (inT ? 1 : 0.95) * (u.a ? 0.85 : 1) * (titleOnly(u) === qHead ? 1 : 0.9);
    if (!byOp.has(key)) byOp.set(key, []);
    byOp.get(key).push({ k, di, ui, s, cov: c.cov, eq: isEquiv(c, short) });
  }
  const ops = [];
  byOp.forEach((all, op) => {
    all.sort((a, b) => b.eq - a.eq || b.s - a.s);
    const arr = all.slice(0, 6);
    ops.push({ op, arr, best: arr[0].s });
  });
  // operações sem nenhuma correspondência também aparecem
  const seen = new Set(ops.map(o => o.op));
  DOCS.forEach(d => { if (!seen.has(d.op) && !HIDE.has(d.op) && !(MIN.srcId && d.id === MIN.srcId)) { seen.add(d.op); ops.push({ op: d.op, arr: [], best: 0 }); } });
  ops.sort((a, b) => !!(b.arr[0] && b.arr[0].eq) - !!(a.arr[0] && a.arr[0].eq) || b.best - a.best);
  return { ops };
}

function unitText(d, u) { return (u.t && !u.x.startsWith(u.t) ? u.t + ': ' : '') + u.x; }
function renderMatchText(text) {
  if (!SHOW_DIFF) return esc(text);
  const df = E.diff(SEL.x, text);
  if (!df) return esc(text) + '<div class="note">Texto longo demais para destacar diferenças.</div>';
  return df.map(p => p.t === '=' ? esc(p.s) : p.t === '+' ? '<ins>' + esc(p.s) + '</ins>' : '<del>' + esc(p.s) + '</del>').join(' ');
}
function matchHTML(m) {
  const d = DOCS[m.di], v = d.u[m.ui], ad = adOf(d, v), showOrig = !!(m.orig && v.o), u = showOrig ? orig(v) : v;
  let amNote = '';
  if (ad && v.novo) amNote = '<div class="amd">Cláusula incluída pelo ' + esc(ad.nome) + '.</div>';
  else if (ad) amNote = '<div class="amd">' + (showOrig ? 'Redação original, substituída pelo ' : 'Redação vigente, dada pelo ') + esc(ad.nome) + '.<button type="button" data-orig="' + m.k + '">' + (showOrig ? 'Ver redação vigente' : 'Ver redação original') + '</button></div>';
  const par = u.par != null ? d.u[u.par] : null;
  const ctx = par && u.k === 'i' ? '<div class="ctx">Parte da Cl. ' + esc(par.n) + ': “' + esc(par.x.slice(0, 160)) + (par.x.length > 160 ? '…' : '') + '”</div>' : '';
  const ov = Math.round(m.cov * 100);
  const pg = pgs(u) + (showOrig ? ' da escritura original' : ad ? ' do ' + ad.nome : '');
  const text = unitText(d, u);
  return '<div class="m"><div class="ref"><b>' + esc(E.label(u)) + '</b><span>' + esc(pg) + '</span>' +
    '<span class="meter" title="Quanto dos termos da cláusula da minuta aparece neste precedente"><i><b style="width:' + ov + '%"></b></i>' + ov + '%</span>' +
    '<button class="lnk" type="button" data-copy="' + m.k + '">Copiar</button></div>' + amNote + ctx +
    '<div class="tx">' + renderMatchText(text) + '</div></div>';
}
const ORIG = new Set(), EXPAND = new Set(), NEAR = new Set();
function renderRight() {
  if (!SEL) return;
  const { ops } = findMatches();
  let h = '<div class="q"><div class="lab">Comparando: ' + esc(SEL.label) + '</div></div>';
  const allOps = [...new Set(DOCS.filter(d => !(MIN.srcId && d.id === MIN.srcId)).map(d => d.op))];
  h += '<div class="opts pick"><span>Comparar com:</span>' + allOps.map(o => '<label class="opchk"><input type="checkbox" data-op="' + esc(o) + '"' + (HIDE.has(o) ? '' : ' checked') + '>' + esc(o) + '</label>').join('') + '</div>';
  h += '<div class="opts"><label><input type="checkbox" id="optDiff"' + (SHOW_DIFF ? ' checked' : '') + '>Destacar diferenças em relação à minuta</label>' +
    '<label>Por operação <select id="optPer"><option value="1"' + (PER_OP == 1 ? ' selected' : '') + '>melhor correspondência</option><option value="3"' + (PER_OP == 3 ? ' selected' : '') + '>3 melhores</option></select></label>' +
    (SHOW_DIFF ? '<span class="legend"><ins>só no precedente</ins> · <del>só na minuta</del></span>' : '') + '</div>';
  ops.forEach((o, oi) => {
    const d0 = DOCS.find(d => d.op === o.op);
    const ads = (d0 && d0.ads) || [];
    h += '<article class="card"><div class="hd"><span class="op">' + esc(o.op) + '</span>' + (d0 && d0.data ? '<span class="note">Emissão ' + esc(d0.data) + '</span>' : '') +
      '<span class="dn">' + esc(d0 ? d0.nome : '') + (ads.length ? ' · texto consolidado com o ' + esc(ads.map(a => a.nome).join(', ')) : '') + (d0 && d0.arquivo ? ' · arquivo' + (ads.length ? 's' : '') + ' ' + esc([d0, ...ads].map(x => '“' + x.arquivo + '”').join(' e ')) : '') + '</span></div>';
    const good = o.arr.filter(m => m.eq);
    if (!good.length) {
      h += '<div class="none absent">Na escritura de ' + esc(o.op) + ' não há cláusula equivalente a esta.' + (o.arr.length ? ' <button class="lnk" type="button" data-near="' + esc(o.op) + '">' + (NEAR.has(o.op) ? 'Ocultar trecho mais parecido' : 'Ver o trecho mais parecido') + '</button>' : '') + '</div>';
      if (NEAR.has(o.op) && o.arr[0]) { o.arr[0].orig = ORIG.has(o.arr[0].k); h += matchHTML(o.arr[0]); }
      h += '</article>'; return;
    }
    const list = good.slice(0, EXPAND.has(o.op) ? 6 : PER_OP);
    list.forEach(m => { m.orig = ORIG.has(m.k); h += matchHTML(m); });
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
  SEL = { i: -1, u: null, x: t, t: '', label: 'Trecho selecionado' + (base ? ' (' + minLabel(base) + ')' : '') }; CUR_THEME = ''; // trecho selecionado: sem tema, compara com a base inteira
  renderRight();
});
$('#rp').addEventListener('change', e => {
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
$('#themeFilter').addEventListener('change', runFind);
let findT; $('#find').addEventListener('input', () => { clearTimeout(findT); findT = setTimeout(runFind, 150); });
$('#find').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); goHit(HIT + (e.shiftKey ? -1 : 1)); } });
$('#findPrev').addEventListener('click', () => goHit(HIT - 1));
$('#findNext').addEventListener('click', () => goHit(HIT + 1));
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
  } catch (err) { if (err === CANCELADA) return; $('#doc').innerHTML = '<div class="empty"><h2>Não consegui ler o arquivo</h2><p>' + esc(err.message || err) + '</p></div>'; $('#docName').textContent = f.name; }
});
// Texto colado: o que vier sem numeração (ex.: um trecho copiado do meio de uma cláusula) vira trecho comparável,
// em vez de ser tratado como preâmbulo. Sem numeração nenhuma, cada parágrafo separado por linha em branco é um trecho.
function pastedUnits(t) {
  let seg = E.segment([t.split(/\r?\n/)]);
  const trecho = x => ({ i: 0, k: 'c', n: '', it: '', t: '', x: x.replace(/\s+/g, ' ').trim(), h: '', p: 1, q: 1, free: true });
  if (!seg.some(x => x.k !== 'pre')) seg = t.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).map(trecho);
  else seg = seg.map(x => x.k === 'pre' ? trecho(x.x) : x).filter(x => x.x);
  const idx = new Map(); seg.forEach((x, k) => { idx.set(x.i, k); });
  seg.forEach((x, k) => { if (x.par != null) x.par = idx.get(x.par); x.i = k; });
  return E.classify(seg);
}
$('#pasteBtn').addEventListener('click', () => { $('#pasteErr').hidden = true; $('#pasteDlg').showModal(); $('#pasteTx').focus(); });
$('#pasteTx').addEventListener('input', () => { $('#pasteErr').hidden = true; });
$('#pasteOk').addEventListener('click', () => {
  let t = $('#pasteTx').value.trim(), nm = $('#pasteName').value.trim();
  // Se o texto foi colado no campo do nome por engano, usa-o como texto.
  if (!t && nm.length > 40) { t = nm; nm = ''; }
  if (!t) { $('#pasteErr').hidden = false; $('#pasteTx').focus(); return; }
  const u = pastedUnits(t);
  setMinuta({ nome: nm || 'Minuta colada', sub: u.length + ' cláusulas e itens', u, virt: true }); $('#pasteDlg').close(); $('#pasteTx').value = ''; $('#pasteName').value = '';
  const num = u.findIndex(x => x.n), first = num >= 0 ? num : u.findIndex(x => x.k !== 'pre'); if (first >= 0) selectUnit(first);
});

function showDemo() {
  const d = docById('br262');
  setMinuta({ nome: 'Exemplo: Way 262 aberta como minuta', sub: 'Abra a sua minuta no botão acima. Enquanto isso, esta escritura fica fora da comparação.', u: d.u.map(x => Object.assign({}, x)), srcId: d.id, demo: true });
  const i = MIN.u.findIndex(u => u.k === 'i' && /inadimplemento de qualquer obrigação financeira/i.test(u.x));
  if (i >= 0) selectUnit(i, !window.matchMedia('(max-width:900px)').matches, true);
}

$('#wipeBtn').addEventListener('click', () => {
  cancelRead();
  $('#pasteTx').value = ''; $('#pasteName').value = ''; document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (DOCS.length) showDemo();
  flash('Minuta apagada desta página.');
});

// ---------- base de precedentes ----------
function renderPrecList() {
  const cls = (d, f) => d.u.filter(f).map(u => u.n + (u.it ? ' (' + u.it + ')' : '')).join(', ');
  const adLine = (d, a, i) => { const alt = cls(d, u => u.ad === i && !u.novo), inc = cls(d, u => u.ad === i && u.novo); return '<br><span class="note">' + esc(a.nome) + (a.data ? ' (' + esc(a.data) + ')' : '') + ' incorporado ao texto' + (alt ? '. Cláusulas com nova redação: ' + esc(alt) : '') + (inc ? '. Cláusula incluída: ' + esc(inc) : '') + '.</span>'; };
  const rows = DOCS.map(d => '<tr><td><b>' + esc(d.op) + '</b><br><span class="note">' + esc(d.nome) + '</span>' + (d.ads || []).map((a, i) => adLine(d, a, i)).join('') + '</td><td>' + esc(d.tipo || '') + '</td><td class="r">' + [d, ...(d.ads || [])].map(x => x.paginas || '—').join(' + ') + ' p.</td><td class="r">' + d.u.length + '</td><td>' +
    '<button class="lnk" type="button" data-asmin="' + esc(d.id) + '">Abrir como minuta</button></td></tr>').join('');
  $('#precList').innerHTML = '<table class="stack"><thead><tr><th>Operação</th><th>Tipo</th><th>Páginas</th><th>Cláusulas</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
}
$('#precBtn').addEventListener('click', () => { renderPrecList(); $('#precDlg').showModal(); });
$('#precList').addEventListener('click', e => {
  const asmin = e.target.dataset.asmin;
  if (asmin) { const d = docById(asmin); $('#precDlg').close(); setMinuta({ nome: d.op + ' (precedente aberto como minuta)', sub: d.nome + ' · fica fora da comparação', u: d.u.map(x => Object.assign({}, x)), srcId: d.id, demo: true }); }
});
// ---------- início ----------
(async function init() {
  try {
    const res = await fetch('precedentes.json' + V);
    const total = 2100000; let got = 0; const rd = res.body && res.body.getReader ? res.body.getReader() : null; let txt = '';
    if (rd) { const dec = new TextDecoder(); for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; txt += dec.decode(value, { stream: true }); const s = $('#lp'); if (s) s.textContent = Math.min(99, Math.round(100 * got / total)) + '%'; } txt += dec.decode(); }
    else txt = await res.text();
    DOCS = JSON.parse(txt); DOCS.forEach(d => { BASE_IDS.add(d.id); d.u.forEach(u => { u.k = u.k || 'c'; }); }); // o arquivo omite o tipo das cláusulas comuns
  } catch (e) { $('#doc').innerHTML = '<div class="empty"><h2>Falha ao carregar os precedentes</h2><p>Recarregue a página.</p></div>'; return; }
  rebuildIndex();
  E.THEMES.concat([E.THEME_BY_ID.outros]).forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.l; $('#themeFilter').appendChild(o); });
  // Versões anteriores guardavam a última minuta no navegador; apaga essa cópia, se existir.
  try { localStorage.removeItem('cc_minuta'); } catch (e) {}
  showDemo();
})();
}
