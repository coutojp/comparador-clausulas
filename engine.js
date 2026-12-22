// Motor compartilhado: segmentação de escrituras em cláusulas, classificação por tema,
// ligação de aditamentos, busca BM25 e diff por palavras. Roda no navegador e no Node.
var Engine = (function () {
  var norm = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  // ---------- Temas ----------
  // k: palavras-chave no texto (normalizado, sem acento); h: padrões no título da seção
  var THEMES = [
    { id: 'partes', l: 'Partes e considerandos', h: [], k: [/considerando que/, /pelo presente instrumento/, /na qualidade de representante da comunhao/] },
    { id: 'definicoes', l: 'Definições e interpretação', h: [/definic/, /interpreta/], k: [/termos? (aqui )?iniciados em letra maiuscula/, /terao o significado/, /\bsignifica\b/, /regras de interpretacao/] },
    { id: 'autorizacao', l: 'Autorização e aprovações societárias', h: [/autoriza/, /aprovac/], k: [/aprovac(ao|oes) societaria/, /reuniao do conselho de administracao/, /assembleia geral extraordinaria d[ao] (emissora|acionista|fiadora)/, /\brca d[ao]/, /\bage d[ao]/, /deliberac(ao|oes) societaria/] },
    { id: 'requisitos', l: 'Requisitos, registros e oferta', h: [/requisito/], k: [/registro automatico/, /rito de registro/, /registro (da oferta )?na cvm/, /arquivamento .{0,40}junta comercial/, /\bjucesp|jucerja|jucemg|jucems|jucepar|jucemat\b/, /cartorio/, /\banbima\b/, /deposito para (distribuicao|negociacao)/, /mercado secundario/, /restric(ao|oes) (a|de) negociacao/, /dispensa de (prospecto|lamina)/, /resolucao cvm 160/, /investidores? (profissionais|qualificados)/] },
    { id: 'destinacao', l: 'Objeto social e destinação dos recursos', h: [/objeto social/, /destinac/], k: [/objeto social/, /destinac(ao|ao dos) recursos/, /lei 12\.?431/, /lei 14\.?801/, /projeto prioritario/, /\bportaria\b/, /enquadramento/, /debentures (incentivadas|de infraestrutura)/, /quadro de usos/, /transicao verde|debentures verdes|titulos verdes/, /reembolso de (gastos|despesas)/] },
    { id: 'caracteristicas', l: 'Características da emissão e das debêntures', h: [/caracteristicas/], k: [/numero da emissao/, /valor total da emissao/, /quantidade de debentures/, /numero de series/, /vasos comunicantes/, /valor nominal unitario: /, /data de emissao: /, /data de inicio da rentabilidade/, /forma,? tipo e comprovacao de titularidade|comprovacao de titularidade/, /conversibilidade/, /\bespecie: /, /prazo e data de vencimento|data de vencimento: /, /\bescriturador\b/, /banco liquidante/, /\bserie(s)?: /] },
    { id: 'colocacao', l: 'Colocação, subscrição e integralização', h: [/coloca/, /subscri/, /distribuic/], k: [/regime de (garantia firme|melhores esforcos)/, /bookbuilding/, /coleta de intencoes/, /\bsubscri(cao|tas)\b/, /integraliza/, /preco de subscricao/, /\bagio\b|\bdesagio\b/, /pessoas vinculadas/, /plano de distribuicao/, /coordenador(es)? lider|coordenadores/, /premio de subscricao/] },
    { id: 'atualizacao', l: 'Atualização monetária', h: [/atualizacao monetaria/], k: [/atualizacao monetaria/, /\bipca\b/, /numero[- ]indice/, /\bnik\b|\bnik-1\b/, /indisponibilidade d[oa]/, /taxa substitutiva/, /extincao (do|da) (ipca|taxa)/] },
    { id: 'remuneracao', l: 'Juros remuneratórios', h: [/remunera/, /juros/], k: [/juros remuneratorios/, /fator juros/, /periodo de capitalizacao/, /\bspread\b|sobretaxa/, /taxa di\b/, /pagamento dos juros/, /reducao dos juros/, /\bremuneracao das debentures/, /ntn-b|tesouro ipca/] },
    { id: 'amortizacao', l: 'Amortização programada', h: [/amortizacao (do|programada)/], k: [/amortizacao (do valor nominal|programada)/, /datas? de amortizacao/, /percentual (do saldo|amortizado)/, /cronograma de amortizacao/, /saldo do valor nominal unitario/] },
    { id: 'pagamentos', l: 'Pagamentos, mora, tributos, publicidade e rating', h: [/publicidade/, /local de pagamento/, /tributa/], k: [/local de pagamento/, /prorrogacao dos prazos/, /encargos moratorios/, /decadencia dos direitos/, /imunidade|isencao tributaria|tratamento tributario/, /\bpublicidade\b|aviso aos debenturistas/, /classificacao de risco|agencia de classificacao|\brating\b/, /fundo de liquidez|formador de mercado/, /repactuacao/] },
    { id: 'resgate', l: 'Resgate, amortização extraordinária e aquisição', h: [/resgate/, /amortizacao extraordinaria/, /aquisicao (facultativa|obrigatoria)/, /oferta de (resgate|aquisicao)/], k: [/resgate antecipado/, /oferta de resgate/, /amortizacao extraordinaria/, /aquisicao facultativa/, /oferta de aquisicao obrigatoria/, /premio de resgate|premio flat/, /valor do resgate/, /\bduration\b|prazo medio ponderado/] },
    { id: 'garantias', l: 'Garantias reais e fidejussórias', h: [/garantia/, /fianca/], k: [/alienacao fiduciaria/, /cessao fiduciaria/, /garantias? reais?/, /\bfianca\b|\bfiador(a|es)?\b|fidejussori/, /compartilhamento (das|de) garantias|contrato de compartilhamento/, /condicao suspensiva/, /conta reserva/, /conta centralizadora|conta (de )?pagamento|contas? vinculadas?/, /fianca bancaria|carta de fianca/, /suporte de acionistas|aporte de (capital|recursos)|equity support/, /reforco de garantia|recomposicao/, /exoneracao/] },
    { id: 'vencimento', l: 'Vencimento antecipado', h: [/vencimento antecipado/], k: [/vencimento antecipado/, /eventos? de inadimplemento/, /antecipadamente vencidas/, /declarac(ao|ar) (o )?vencimento/, /cross[- ](default|acceleration)/, /prazo de cura/, /nao pagamento, pela emissora/] },
    { id: 'covenants', l: 'Índices financeiros (covenants)', h: [/indices? financeiros?/], k: [/indices? financeiros?/, /\bicsd\b|cobertura do servico da divida/, /divida liquida\s*\/\s*ebitda|divida liquida sobre ebitda/, /\bebitda\b/, /patrimonio liquido\s*\/|alavancagem/, /\bcovenants?\b/, /apuracao (trimestral|anual|semestral) .{0,40}(indice|demonstracoes)/] },
    { id: 'projeto', l: 'Projeto, concessão e completion', h: [/completion/, /conclusao do projeto/], k: [/\bcompletion\b/, /conclusao (total|parcial)? ?do projeto/, /contrato de concessao/, /poder concedente/, /caducidade|encampacao|intervencao na concessao|extincao (antecipada )?da concessao/, /\bartesp\b|\bantt\b|\bder\b|agencia reguladora/, /licencas? (ambientais|de instalacao|de operacao)/] },
    { id: 'obrigacoes', l: 'Obrigações adicionais', h: [/obrigac/], k: [/obriga-se a|obrigam-se a|se obriga a/, /obrigacoes adicionais/, /fornecer ao agente fiduciario/, /disponibilizar (em sua pagina|ao agente)/, /no prazo de (ate )?\d+ \(.{2,20}\) dias uteis/, /demonstracoes financeiras (anuais|trimestrais|consolidadas)/, /manter (sempre )?(valid|vigente|em dia|contratad)/, /seguros?\b/] },
    { id: 'socioambiental', l: 'Socioambiental e anticorrupção', h: [/socioambient/, /anticorrup/], k: [/legislacao (socio)?ambiental/, /trabalho infantil/, /analogo ao (de )?escravo|condicao analoga/, /leis? anticorrupcao/, /lei 12\.?846/, /lavagem de dinheiro|ocultacao de bens/, /proveito criminoso/, /prostituicao/, /silvicolas|povos indigenas/, /discriminacao de raca|raca ou genero/, /\bsancoes\b|sancionad/, /crimes? ambientais?/, /fci act|uk bribery/] },
    { id: 'declaracoes', l: 'Declarações e garantias', h: [/declarac/], k: [/declara(m)?,? (e garante|neste ato|sob as penas)/, /declara e garante/, /declaracoes (prestadas|e garantias)/, /e verdadeira, consistente, correta/] },
    { id: 'agente', l: 'Agente fiduciário', h: [/agente fiduciario/], k: [/remuneracao do agente fiduciario/, /substituicao do agente fiduciario/, /deveres do agente fiduciario|atribuicoes (especificas )?do agente/, /o agente fiduciario,? (nomeado|declara|aceita)/, /despesas (incorridas pelo|do) agente fiduciario/, /parcelas anuais/, /agente fiduciario substituto/, /resolucao cvm 17/] },
    { id: 'assembleia', l: 'Assembleia geral de debenturistas', h: [/assembleia/], k: [/convoca(cao|da|r)/, /quorum|quoruns/, /instala(cao|r-se|ra)/, /mesa diretora|presidencia da assembleia/, /debentures em circulacao/, /assembleia (geral )?de debenturistas/, /(parcial|exclusivamente) digital|consulta formal/, /votos? (dos titulares|favoraveis)|maioria (simples|absoluta|qualificada)/] },
    { id: 'comunicacoes', l: 'Comunicações', h: [/comunicac/, /notificac/], k: [/comunicac(oes|ao) .{0,60}(enviad|realizad|considerad)/, /\bat\.?:|\btel\.?:|e-mail:/, /\bcep\b .{0,40}\b(tel|e-mail)/, /mudanca de endereco/] },
    { id: 'disposicoes', l: 'Disposições gerais, foro e assinatura', h: [/disposic(oes|ao) gera/, /\bforo\b/, /lei aplicavel/], k: [/nao se presume a renuncia|renuncia/, /titulos? executivos? extrajudicia/, /execucao especifica/, /computo dos prazos/, /\bforo\b/, /assinatura (eletronica|digital)|icp-brasil/, /independencia das disposicoes|invalidade/, /lei de regencia|regid[ao] pelas leis/, /irrevogavel e irretratavel|sucessores/, /custos? (de registro|e despesas)/] }
  ];
  var THEME_BY_ID = {}; THEMES.forEach(function (t) { THEME_BY_ID[t.id] = t; });
  THEME_BY_ID.outros = { id: 'outros', l: 'Outros', h: [], k: [] };

  function scoreThemes(text, weight, out) {
    var n = norm(text);
    THEMES.forEach(function (t) {
      var s = 0;
      for (var i = 0; i < t.k.length; i++) { var m = n.match(new RegExp(t.k[i].source, 'g')); if (m) s += Math.min(m.length, 3); }
      if (s) out[t.id] = (out[t.id] || 0) + weight * Math.min(s, 6);
    });
    return out;
  }
  function headingTheme(h) {
    var n = norm(h || ''), best = null;
    for (var i = 0; i < THEMES.length && !best; i++) { var t = THEMES[i]; for (var j = 0; j < t.h.length; j++) if (t.h[j].test(n)) { best = t.id; break; } }
    return best;
  }

  // ---------- Segmentação ----------
  var RX_CLAUSE = /^([“"]?)\s*(\d{1,2}((?:\.(?:[1-9]\d?|0)(?!\d)){0,6}))(\.)?\s+(\S.*)$/;
  var RX_ITEM = /^\(?([a-z]{1,2}|[ivxlc]{1,7})\)\s+(\S.*)$/;
  var RX_ANNEX = /^(ANEXO|Anexo|APENSO|Apenso)\s+([IVXLC]+|[A-Z])\s*[-–—:.]?\s*(.*)$/;
  var RX_NOISE = [/^docusign envelope id/i, /^p[aá]g(ina)?\.?\s*\d+(\s*(de|\/)\s*\d+)?$/i, /^-?\s*\d{1,3}\s*-?$/, /^\d{1,3}\s*\/\s*\d{1,3}$/, /^\[?página de assinaturas/i];

  function isHeadingLine(t) {
    var s = t.replace(/^(\d{1,2}\.?|cl[aá]usula\s+\S+)\s*[-–—:.]?\s*/i, '');
    var letters = s.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letters.length < 4 || s.length > 110) return false;
    if (/[,;]$/.test(s) || /^\(/.test(s)) return false;
    var up = 0; for (var i = 0; i < letters.length; i++) if (letters[i] === letters[i].toUpperCase() && letters[i] !== letters[i].toLowerCase()) up++;
    return up / letters.length >= 0.9;
  }
  function endsSentence(t) { return !t || /[;:.!?”"]\s*$/.test(t) || /[;,]\s*(e|ou)\s*$/.test(t) || /\b(e|ou)\s*$/.test(t) && /;/.test(t.slice(-8)); }
  var refWord = /\b(cl[aá]usulas?|itens?|item|n[ºo°]|artigos?|art\.|incisos?|al[ií]neas?|e|a|ou|das?|nas?|de)\s*$/i;

  // pages: array de páginas, cada uma um array de linhas (strings). opts: {startAt: RegExp}
  function segment(pages, opts) {
    opts = opts || {};
    var nP = pages.length, counts = {};
    pages.forEach(function (lines) {
      var seen = {};
      lines.forEach(function (l) { var k = l.trim().replace(/\d+/g, '#'); if (k && !seen[k]) { seen[k] = 1; counts[k] = (counts[k] || 0) + 1; } });
    });
    var thr = Math.max(4, nP * 0.25);
    var units = [], cur = null, heading = '', headTheme = null, lastWasHeading = false, annex = '', annexPending = false;
    var started = !opts.startAt, prev = '', quoteDepth = 0, lastByNum = {}, lastLetter = '';
    var isRoman = function (s) { return /^(?=[ivxlc]+$)c{0,3}(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(s); };
    var nextLetter = function (s) { return s.length === 1 ? String.fromCharCode(s.charCodeAt(0) + 1) : s[0] === 'z' ? 'aa' : String.fromCharCode(s.charCodeAt(0) + 1).repeat(s.length); };
    var romanVal = function (s) { var v = { i: 1, v: 5, x: 10, l: 50, c: 100 }, r = 0; for (var i = 0; i < s.length; i++) r += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]]; return r; };
    // O "e" de "...; e" encerra o penúltimo item da lista; não é referência a outro item ("itens (a) e").
    // Vale quando a linha seguinte traz o item que continua a sequência: (a) → (b), (i) → (ii).
    var inner = function (l) { return cur.x.split('(' + l + ')').slice(0, -1).some(function (antes) { return !refWord.test(antes); }); };
    // Lista corrida no meio do parágrafo ("documentos: (a) ...; (b) ...") cuja quebra de linha caiu logo antes do (b):
    // o (a) está dentro do texto atual, então o (b) continua o mesmo parágrafo.
    function inlineList(lab) {
      var last = cur.k === 'i' ? cur.it.split(')(').pop() : '', prevs = [], v;
      if (lab.length === 1 && lab > 'a') prevs.push(String.fromCharCode(lab.charCodeAt(0) - 1));
      if (isRoman(lab) && (v = romanVal(lab)) > 1) prevs.push(['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'][v - 2]);
      return prevs.indexOf(last) < 0 && prevs.some(function (l) { return l && inner(l) && inner(isRoman(l) && l !== 'c' ? 'i' : 'a'); }); // a lista inteira começa aqui dentro
    }
    function nextInList(lab) {
      if (!/;\s*(e|ou|e\/ou)\s*$/i.test(prev) || !cur || cur.k !== 'i') return false;
      var last = cur.it.split(')(').pop();
      // Se o item atual já traz a sua própria lista no meio do texto ("que (a) ...; e"), o (b) é dela.
      if (lab === nextLetter(last) && !inner(last)) return true;
      if (lastLetter && lab === nextLetter(lastLetter) && !inner(lastLetter)) return true;
      return isRoman(lab) && isRoman(last) && romanVal(lab) === romanVal(last) + 1 && !inner(last);
    }
    function push(u) { u.i = units.length; units.push(u); cur = u; return u; }
    function append(t, p) {
      if (!cur) return;
      if (!cur.x) cur.x = t;
      else if (/[A-Za-zÀ-ÿ]-$/.test(cur.x) && /^[a-zà-ÿ]/.test(t)) cur.x = cur.x.slice(0, -1) + t;
      else if (/-$/.test(cur.x)) cur.x += t; else cur.x += ' ' + t;
      cur.q = p;
    }
    for (var p = 0; p < nP; p++) {
      var lines = pages[p];
      for (var li = 0; li < lines.length; li++) {
        var raw = lines[li], t = raw.replace(/\s+/g, ' ').trim();
        if (!t) { prev = ''; continue; }
        var key = t.replace(/\d+/g, '#');
        if (counts[key] >= thr && t.length < 200) continue;
        if (RX_NOISE.some(function (r) { return r.test(t); })) continue;
        if (!started) { if (opts.startAt.test(t)) started = true; continue; }
        var qStart = quoteDepth > 0;
        var am = t.match(RX_ANNEX);
        if (am && t.length < 120 && (am[3] === '' || isHeadingLine(t))) {
          annex = (am[1][0].toUpperCase() + am[1].slice(1).toLowerCase()) + ' ' + am[2];
          if (/^apenso/i.test(annex) && opts.apensoIsMain) annex = '';
          heading = am[3] || ''; headTheme = headingTheme(heading); lastWasHeading = true; annexPending = !am[3];
          if (annex) push({ n: '', it: '', t: annex + (heading ? ' — ' + heading : ''), x: '', p: p + 1, q: p + 1, h: heading, a: annex, k: 'anexo' });
          prev = t; continue;
        }
        if (isHeadingLine(t) && !RX_ITEM.test(t)) {
          var ht = t.replace(/^(\d{1,2}\.?|cl[aá]usula\s+\S+)\s*[-–—:.]?\s*/i, '');
          heading = (lastWasHeading && !annexPending ? heading + ' ' : '') + ht;
          if (annexPending) { annexPending = false; if (cur && cur.k === 'anexo' && !cur.x) { cur.t = annex + ' — ' + ht; cur.h = ht; } }
          headTheme = headingTheme(heading) || headTheme; lastWasHeading = true; prev = t;
          if (cur && cur.k === 'anexo' && !cur.x) cur.h = heading;
          continue;
        }
        lastWasHeading = false;
        var cm = t.match(RX_CLAUSE);
        var okClause = cm && (cm[3] || cm[4]) && /^[A-ZÀ-Ý“"(]/.test(cm[5]) && !refWord.test(prev) && parseInt(cm[2], 10) <= 30;
        if (okClause) {
          var num = cm[2], u = push({ n: num, it: '', t: '', x: cm[5], p: p + 1, q: p + 1, h: heading, ht: headTheme, a: annex, k: 'c', nq: !!(cm[1] || qStart) });
          var parts = num.split('.');
          for (var d = parts.length - 1; d >= 1; d--) { var pn = parts.slice(0, d).join('.'); if (lastByNum[annex + '|' + pn] != null) { u.par = lastByNum[annex + '|' + pn]; break; } }
          lastByNum[annex + '|' + num] = u.i; lastLetter = '';
          countQuotes(cm[1] + cm[5]); prev = t; continue;
        }
        var im = t.match(RX_ITEM);
        if (im && cur && (endsSentence(prev) || prev === '') && (!refWord.test(prev) || nextInList(im[1])) && !inlineList(im[1])) {
          var base = cur.k === 'i' ? units[cur.par] : cur;
          if (base && base.k !== 'anexo') {
            var lab = im[1];
            if (isRoman(lab) && lastLetter && lab !== nextLetter(lastLetter)) lab = lastLetter + ')(' + lab;
            else if (/^[a-z]{1,2}$/.test(lab) && (!isRoman(lab) || (lastLetter && lab === nextLetter(lastLetter)))) lastLetter = lab;
            push({ n: base.n, it: lab, t: '', x: im[2], p: p + 1, q: p + 1, h: heading, ht: headTheme, a: annex, k: 'i', par: base.i, nq: qStart || base.nq });
            countQuotes(im[2]); prev = t; continue;
          }
        }
        if (!cur) {
          push({ n: '', it: '', t: 'Preâmbulo', x: '', p: p + 1, q: p + 1, h: '', a: '', k: 'pre' });
        }
        append(t, p + 1); countQuotes(t); prev = t;
      }
    }
    function countQuotes(s) { var o = (s.match(/“/g) || []).length, c = (s.match(/”/g) || []).length; quoteDepth = Math.max(0, quoteDepth + o - c); }
    units.forEach(function (u) {
      u.x = u.x.replace(/\s+/g, ' ').trim();
      if (u.k === 'c') {
        var m = u.x.match(/^([^.:;]{3,90}?):\s/);
        if (m && !/\b(que|seguinte|abaixo|termos)\b/i.test(m[1])) u.t = m[1];
        else if (u.x.length < 110 && !/[.;:]$/.test(u.x)) u.t = u.x;
      }
    });
    var kept = units.filter(function (u) { return u.x || u.k === 'c' || u.k === 'anexo'; }), remap = {};
    kept.forEach(function (u, i) { remap[u.i] = i; });
    kept.forEach(function (u, i) { u.i = i; if (u.par != null) { if (remap[u.par] != null) u.par = remap[u.par]; else delete u.par; } });
    return kept;
  }

  function classify(units) {
    var byI = {}; units.forEach(function (u) { byI[u.i] = u; });
    units.forEach(function (u) {
      var sc = {};
      if (u.k === 'pre') { u.th = 'partes'; u.ts = []; u.sc = { partes: 10 }; return; }
      var head = (u.t || '') + ' ' + u.x.slice(0, 260);
      scoreThemes(head, 2, sc);
      scoreThemes(u.x.slice(260, 3000), 0.6, sc);
      if (u.t) { var tt = headingTheme(u.t); if (tt) sc[tt] = (sc[tt] || 0) + 5; }
      var ht = u.ht || headingTheme(u.h); if (ht) sc[ht] = (sc[ht] || 0) + (u.k === 'i' ? 6 : 4);
      var par = u.par != null ? byI[u.par] : null;
      if (par && par.sc) for (var k in par.sc) sc[k] = (sc[k] || 0) + par.sc[k] * (u.k === 'i' ? 0.7 : 0.5);
      if (u.a && !ht) sc.outros = (sc.outros || 0) + 1;
      // índices financeiros dentro de vencimento antecipado: os dois temas
      var keys = Object.keys(sc).sort(function (a, b) { return sc[b] - sc[a]; });
      u.sc = sc;
      u.th = keys.length && sc[keys[0]] >= 2 ? keys[0] : 'outros';
      u.ts = keys.slice(1).filter(function (k) { return sc[k] >= Math.max(3, sc[keys[0]] * 0.5); }).slice(0, 2);
    });
    units.forEach(function (u) { delete u.sc; delete u.ht; });
    return units;
  }

  function label(u) {
    if (u.k === 'pre') return 'Preâmbulo';
    if (u.k === 'anexo') return u.a;
    var s = u.n ? 'Cl. ' + u.n + (u.it ? ' (' + u.it + ')' : '') : (u.it ? '(' + u.it + ')' : '');
    return (u.a ? u.a + ', ' : '') + s;
  }

  // Consolida a escritura com um aditamento: devolve um único texto, na redação vigente.
  // Entram as unidades do aditamento em nova redação (entre aspas): as de mesmo número substituem as da escritura,
  // as demais são incluídas na ordem numérica. ad = posição do aditamento na lista do documento.
  // Cada unidade alterada guarda a redação original em `o` {x, p, q}; a incluída leva `novo`.
  // Rodar antes de classify(). Exclusões de cláusula não são detectadas: conferir o relatório devolvido.
  function cmpNum(a, b) {
    var A = a.split('.'), B = b.split('.');
    for (var i = 0; i < Math.max(A.length, B.length); i++) { var d = (A[i] == null ? -1 : +A[i]) - (B[i] == null ? -1 : +B[i]); if (d) return d; }
    return 0;
  }
  function trimCloseQuote(x) { // aspas que fecham a transcrição (a de abertura já saiu na segmentação)
    var o = (x.match(/“/g) || []).length, c = (x.match(/”/g) || []).length;
    return c > o ? x.replace(/”\s*\.?\s*$/, '').trim() : x;
  }
  function consolidate(baseUnits, adUnits, ad) {
    var out = baseUnits.slice(), rep = { alteradas: [], incluidas: [], iguais: [] };
    var same = function (x, y) { return x.replace(/\s+/g, '') === y.replace(/\s+/g, ''); };
    var find = function (n, it) { return out.find(function (u) { return !u.a && u.k !== 'pre' && u.n === n && (u.it || '') === (it || ''); }); };
    var par = new Map(), byI = {}; baseUnits.forEach(function (u) { byI[u.i] = u; });
    baseUnits.forEach(function (u) { if (u.par != null) par.set(u, byI[u.par]); });
    adUnits.filter(function (a) { return a.nq && a.n && !a.a; }).forEach(function (a) {
      var x = trimCloseQuote(a.x), nome = a.n + (a.it ? ' (' + a.it + ')' : ''), b = find(a.n, a.it);
      if (b) {
        if (same(b.x, x)) { rep.iguais.push(nome); return; }
        if (!b.o && !b.novo) b.o = { x: b.x, p: b.p, q: b.q };
        b.x = x; b.t = a.t; b.p = a.p; b.q = a.q; b.ad = ad; rep.alteradas.push(nome); return;
      }
      var pai = null, parts = a.n.split('.');
      if (a.it) pai = find(a.n, '');
      for (var d = parts.length - 1; d >= 1 && !pai; d--) pai = find(parts.slice(0, d).join('.'), '');
      var pos = -1;
      out.forEach(function (u, i) { if (!u.a && u.k !== 'pre' && u.n && cmpNum(u.n, a.n) <= 0) pos = i; });
      var ref = pai || out[pos] || {}, novo = { n: a.n, it: a.it, t: a.t, x: x, p: a.p, q: a.q, h: ref.h || '', ht: ref.ht, a: '', k: a.k, ad: ad, novo: 1 };
      if (pai) par.set(novo, pai);
      out.splice(pos + 1, 0, novo); rep.incluidas.push(nome);
    });
    out.forEach(function (u, i) { u.i = i; });
    out.forEach(function (u) { var q = par.get(u); if (q) u.par = q.i; else delete u.par; });
    return { u: out, rep: rep };
  }

  // ---------- Busca ----------
  var STOP = {}; ('a o e as os de da do das dos em no na nos nas um uma uns umas por pela pelo pelas pelos para com sem que se ao aos ou sua seu suas seus sao ser sera serao ter tera como mais nao nesta neste desta deste essa esse esta este isso qual quais cada todo toda todos todas outro outra outros outras sob sobre entre ate apos mesmo mesma ja quando onde tal tais respectiva respectivo respectivas respectivos caso forma termos conforme acima abaixo presente').split(' ').forEach(function (w) { STOP[w] = 1; });
  function tokens(s) {
    var out = [], m = norm(s).match(/[a-z0-9]+/g) || [];
    for (var i = 0; i < m.length; i++) { var w = m[i]; if (w.length < 2 || STOP[w]) continue; out.push(w.length > 7 ? w.slice(0, 7) : w); }
    return out;
  }
  function Index(units) {
    this.units = units; this.post = {}; this.len = new Float32Array(units.length); this.sets = [];
    var tot = 0;
    for (var i = 0; i < units.length; i++) {
      var tk = tokens((units[i].t || '') + ' ' + units[i].x), tf = {};
      for (var j = 0; j < tk.length; j++) tf[tk[j]] = (tf[tk[j]] || 0) + 1;
      for (var w in tf) (this.post[w] = this.post[w] || []).push(i, tf[w]);
      this.len[i] = tk.length; tot += tk.length; this.sets.push(tf);
    }
    this.avg = tot / Math.max(1, units.length); this.N = units.length;
    var self = this; this.w = this.sets.map(function (st) { var t = 0; for (var w in st) t += self.idf(w); return t; });
  }
  Index.prototype.idf = function (w) { var p = this.post[w], df = p ? p.length / 2 : 0; return Math.log(1 + (this.N - df + 0.5) / (df + 0.5)); };
  Index.prototype.search = function (text) {
    var q = {}, tk = tokens(text); tk.forEach(function (w) { q[w] = 1; });
    var sc = new Float32Array(this.N), k1 = 1.2, b = 0.75;
    for (var w in q) {
      var p = this.post[w]; if (!p) continue;
      var df = p.length / 2, idf = Math.log(1 + (this.N - df + 0.5) / (df + 0.5));
      for (var j = 0; j < p.length; j += 2) { var i = p[j], f = p[j + 1]; sc[i] += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * this.len[i] / this.avg)); }
    }
    return { scores: sc, q: q };
  };
  // Semelhança de texto entre a minuta (q) e o precedente i, com os termos raros pesando mais:
  // cov = parte dos termos da minuta presente no precedente; dice = semelhança nos dois sentidos.
  Index.prototype.compare = function (q, i) {
    var s = this.sets[i], tot = 0, hit = 0;
    for (var w in q) { var v = this.idf(w); tot += v; if (s[w]) hit += v; }
    return { cov: tot ? hit / tot : 0, dice: tot + this.w[i] ? 2 * hit / (tot + this.w[i]) : 0 };
  };

  // ---------- Diff por palavras ----------
  function diff(a, b) { // a = minuta, b = precedente; retorna [{t:'=',s}, {t:'-',s}, {t:'+',s}]
    var A = a.split(/\s+/).filter(Boolean), B = b.split(/\s+/).filter(Boolean);
    if (A.length * B.length > 2.5e6) return null;
    var na = A.map(function (w) { return norm(w).replace(/[^a-z0-9%$]/g, ''); }), nb = B.map(function (w) { return norm(w).replace(/[^a-z0-9%$]/g, ''); });
    var n = A.length, m = B.length, W = m + 1, L = new Uint16Array((n + 1) * W);
    for (var i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) L[i * W + j] = na[i] === nb[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    var out = [], x = 0, y = 0;
    function add(t, s) { if (out.length && out[out.length - 1].t === t) out[out.length - 1].s += ' ' + s; else out.push({ t: t, s: s }); }
    while (x < n && y < m) { if (na[x] === nb[y]) { add('=', B[y]); x++; y++; } else if (L[(x + 1) * W + y] >= L[x * W + y + 1]) { add('-', A[x]); x++; } else { add('+', B[y]); y++; } }
    while (x < n) add('-', A[x++]); while (y < m) add('+', B[y++]);
    return out;
  }

  // ---------- Extração de PDF (pdf.js) em linhas ----------
  async function pdfToPages(pdfjsLib, data, onProgress) {
    var doc = await pdfjsLib.getDocument({ data: data, isEvalSupported: false, useWasm: false }).promise, pages = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var page = await doc.getPage(p), tc = await page.getTextContent(), rows = [];
      tc.items.forEach(function (it) {
        if (!it.str) return;
        var y = it.transform[5], x = it.transform[4], h = Math.abs(it.transform[3]) || 10, r = null;
        for (var k = rows.length - 1; k >= 0 && k >= rows.length - 6; k--) if (Math.abs(rows[k].y - y) < h * 0.45) { r = rows[k]; break; }
        if (!r) { r = { y: y, h: h, it: [] }; rows.push(r); }
        r.it.push({ x: x, w: it.width, s: it.str });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      pages.push(rows.map(function (r) {
        r.it.sort(function (a, b) { return a.x - b.x; });
        var s = '', end = null;
        r.it.forEach(function (i) { if (end != null && i.x - end > r.h * 0.18 && !/\s$/.test(s) && !/^\s/.test(i.s)) s += ' '; s += i.s; end = i.x + i.w; });
        return s;
      }));
      if (onProgress) onProgress(p, doc.numPages);
      page.cleanup && page.cleanup();
    }
    return pages;
  }

  // ---------- Extração de DOCX (numeração automática + controle de alterações) ----------
  // Em duas etapas: docxParts abre o zip (roda no leitor isolado) e docxToPages interpreta o XML com o leitor nativo do navegador.
  async function docxParts(JSZip, data) {
    var zip = await JSZip.loadAsync(data);
    var get = async function (n) { var f = zip.file(n); return f ? f.async('string') : null; };
    return { doc: await get('word/document.xml'), num: await get('word/numbering.xml'), sty: await get('word/styles.xml') };
  }
  function docxToPages(parts) {
    if (!parts.doc) throw new Error('O arquivo não parece ser um documento do Word (.docx).');
    var P = new DOMParser(), xml = function (s) { return s ? P.parseFromString(String(s), 'application/xml') : null; };
    var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    var doc = xml(parts.doc), num = xml(parts.num), sty = xml(parts.sty);
    var at = function (el, n) { return el ? (el.getAttributeNS(W, n) || el.getAttribute('w:' + n)) : null; };
    var ch = function (el, n) { if (!el) return null; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === n) return c; return null; };
    var abs = {}, nums = {}, styleNum = {}, styleBase = {};
    if (num) {
      Array.prototype.forEach.call(num.getElementsByTagNameNS(W, 'abstractNum'), function (a) {
        var lv = {}; Array.prototype.forEach.call(a.getElementsByTagNameNS(W, 'lvl'), function (l) {
          lv[at(l, 'ilvl')] = { fmt: at(ch(l, 'numFmt'), 'val') || 'decimal', txt: at(ch(l, 'lvlText'), 'val') || '', start: parseInt(at(ch(l, 'start'), 'val') || '1', 10), legal: !!ch(l, 'isLgl') };
        });
        abs[at(a, 'abstractNumId')] = lv;
      });
      Array.prototype.forEach.call(num.getElementsByTagNameNS(W, 'num'), function (n) {
        var ov = {}; Array.prototype.forEach.call(n.getElementsByTagNameNS(W, 'lvlOverride'), function (o) { var so = ch(o, 'startOverride'); if (so) ov[at(o, 'ilvl')] = parseInt(at(so, 'val'), 10); });
        nums[at(n, 'numId')] = { a: at(ch(n, 'abstractNumId'), 'val'), ov: ov };
      });
    }
    if (sty) Array.prototype.forEach.call(sty.getElementsByTagNameNS(W, 'style'), function (s) {
      var id = at(s, 'styleId'), ppr = ch(s, 'pPr'), np = ch(ppr, 'numPr'); styleBase[id] = at(ch(s, 'basedOn'), 'val');
      if (np) styleNum[id] = { id: at(ch(np, 'numId'), 'val'), lvl: at(ch(np, 'ilvl'), 'val') || '0' };
    });
    var counters = {}; // por abstractNum
    var roman = function (n, up) { var r = '', v = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; v.forEach(function (p) { while (n >= p[0]) { r += p[1]; n -= p[0]; } }); return up ? r.toUpperCase() : r; };
    var fmtN = function (n, f) { if (f === 'lowerRoman') return roman(n); if (f === 'upperRoman') return roman(n, 1); if (f === 'lowerLetter') return String.fromCharCode(96 + ((n - 1) % 26) + 1); if (f === 'upperLetter') return String.fromCharCode(64 + ((n - 1) % 26) + 1); if (f === 'none' || f === 'bullet') return ''; return String(n); };
    var lines = [];
    var body = doc.getElementsByTagNameNS(W, 'body')[0];
    var paras = body.getElementsByTagNameNS(W, 'p');
    Array.prototype.forEach.call(paras, function (p) {
      var txt = '';
      var walk = function (el) {
        for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
          var ln = c.localName;
          if (ln === 'del' || ln === 'moveFrom' || ln === 'pPr' || ln === 'rPr' || ln === 'commentReference' || ln === 'footnoteReference') continue;
          if (ln === 'p') continue; // parágrafos aninhados (caixas de texto) são tratados à parte
          if (ln === 't') txt += c.textContent; else if (ln === 'tab') txt += ' '; else if (ln === 'br' || ln === 'cr') txt += ' '; else if (ln === 'noBreakHyphen') txt += '-';
          else walk(c);
        }
      };
      walk(p);
      var ppr = ch(p, 'pPr'), np = ch(ppr, 'numPr'), id = null, lvl = '0';
      if (np) { id = at(ch(np, 'numId'), 'val'); lvl = at(ch(np, 'ilvl'), 'val') || '0'; }
      else { var st = at(ch(ppr, 'pStyle'), 'val'), guard = 0; while (st && !styleNum[st] && guard++ < 10) st = styleBase[st]; if (st && styleNum[st]) { id = styleNum[st].id; lvl = styleNum[st].lvl; } }
      var prefix = '';
      if (id && id !== '0' && nums[id] && abs[nums[id].a] && txt.trim()) {
        var aid = nums[id].a, def = abs[aid], L = parseInt(lvl, 10), c = counters[aid] = counters[aid] || {};
        if (!c._seen || !c._seen[id]) { c._seen = c._seen || {}; c._seen[id] = 1; for (var o in nums[id].ov) c[o] = nums[id].ov[o] - 1; }
        c[L] = (c[L] == null ? ((def[L] && def[L].start) || 1) - 1 : c[L]) + 1;
        for (var k = L + 1; k < 9; k++) delete c[k];
        var d = def[L];
        if (d) prefix = d.txt.replace(/%(\d)/g, function (_, g) { var li = parseInt(g, 10) - 1, dl = def[li] || {}; var v = c[li] != null ? c[li] : (dl.start || 1); return fmtN(v, d.legal ? 'decimal' : dl.fmt); });
      }
      var line = (prefix ? prefix + ' ' : '') + txt.replace(/\s+/g, ' ').trim();
      if (line.trim()) lines.push(line.trim());
      lines.push('');
    });
    // páginas virtuais de ~45 parágrafos (DOCX não tem paginação fixa)
    var pages = [], cur = [], cnt = 0;
    lines.forEach(function (l) { cur.push(l); if (l) cnt++; if (cnt >= 45 && !l) { pages.push(cur); cur = []; cnt = 0; } });
    if (cur.length) pages.push(cur);
    return pages;
  }

  function textToPages(s) { return s.split('\f').map(function (pg) { return pg.split(/\r?\n/); }); }

  return { THEMES: THEMES, THEME_BY_ID: THEME_BY_ID, norm: norm, segment: segment, classify: classify, label: label, consolidate: consolidate, tokens: tokens, Index: Index, diff: diff, pdfToPages: pdfToPages, docxParts: docxParts, docxToPages: docxToPages, textToPages: textToPages };
})();
if (typeof module !== 'undefined') module.exports = Engine;
