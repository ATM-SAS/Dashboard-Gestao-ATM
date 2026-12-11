/* ==========================================================
   Painel Geral — lógica da página index.html
   ========================================================== */
(async function () {
  'use strict';

  const { esc, fmt, fmt1, pct, norm, MUN, MUN_LIST, RD_COLORS, RD_LIST, GRUPOS, OUTROS, GRUPO_BY_ID, PORTES } = AT;
  const TOTAL_MUN = MUN_LIST.length;
  const shortRD = rd => rd.replace(/^RD (\d+) - /, 'RD $1 · ');

  const sidebar = AT.initSidebar();

  const { recs, meta } = await AT.boot();
  const ST = AT.createState(meta);
  const scopeMuns = () => ST.porte ? MUN_LIST.filter(m => m.porte === ST.porte) : MUN_LIST;

  /* Modalidades válidas (removendo "Presencial") + estado multi-select */
  const MODALIDADES = (meta.options.modalidade || []).filter(m => m !== 'Presencial');
  ST.modalidades = {};
  MODALIDADES.forEach(m => { ST.modalidades[m] = true; });
  ST.modalidade = ''; // garante que o core não filtre por modalidade

  let base = [], sel = [], aggB = null, aggS = null;
  let rankMode = 'mun';
  let tblSort = { col: 'total', dir: -1 };
  const GR = GRUPOS.concat(meta.hasOutros ? [OUTROS] : []);

  /* ---------- Filtros ---------- */
  function mountFilters() {
    AT.mountPeriod(document.getElementById('fPeriod'), meta, ST, update);
    AT.mountGroupChips(document.getElementById('fGroups'), meta, ST, update);
    AT.mountSelect(document.getElementById('fGer'), 'Gerência', 'gerencia', meta.options.gerencia, ST, update);
    AT.mountModalityMulti(document.getElementById('fMod'), MODALIDADES, ST, update);
    AT.mountSelect(document.getElementById('fPorte'), 'Porte', 'porte', meta.options.porte, ST, update);
  }
  document.getElementById('btnReset').addEventListener('click', () => {
    ST.from = ST.defFrom; ST.to = ST.defTo; ST.gerencia = ST.modalidade = ST.porte = '';
    Object.keys(ST.groups).forEach(k => { ST.groups[k] = true; });
    if (ST.subEventos) AT.SUB_EVENTO.forEach(s => { ST.subEventos[s] = true; });
    MODALIDADES.forEach(m => { ST.modalidades[m] = true; });
    mountFilters(); update();
  });

  const qs = () => `from=${AT.ymdToIso(ST.from)}&to=${AT.ymdToIso(ST.to)}`;
  const munLink = key => `municipio.html?m=${encodeURIComponent(key)}&${qs()}`;

  /* ---------- Indicadores ---------- */
  function catCounts(bG, sG) {
    const out = Object.assign({}, bG || {});
    if (ST.groups.evento) out.evento = (sG || {}).evento || 0;
    return out;
  }
  function topSplit(list, field, n) {
    const c = AT.countBy(list, field).slice(0, n);
    return c.map(([k, v]) => `${esc(k)} <b>${fmt(v)}</b>`).join(' · ');
  }
  function renderKpis() {
    const muns = scopeMuns();
    const totalMun = muns.length;
    const porteObs = ST.porte ? ` (recorte: ${esc(ST.porte)})` : '';
    const counts = {}; base.forEach(r => { counts[r.grupo] = (counts[r.grupo] || 0) + 1; });
    const atendidos = muns.filter(m => (aggS.mun[m.key] || {}).total > 0).length;
    const somaMun = muns.reduce((s, m) => s + ((aggS.mun[m.key] || {}).total || 0), 0);
    const ultimo = sel.reduce((mx, r) => r.ymd > mx ? r.ymd : mx, 0);
    const naoMun = sel.length - somaMun;
    const cobPct = totalMun ? pct(atendidos, totalMun) : 0;
    const mediaMun = totalMun ? somaMun / totalMun : 0;
    let h = `
      <div class="kpi big"><div class="k-label">Total de apoios técnicos</div><div class="k-value">${fmt(sel.length)}</div>
        <div class="k-sub">${AT.fmtDate(ST.from)} a ${AT.fmtDate(ST.to)}${ST.porte ? ` · ${esc(ST.porte)}` : ''}${naoMun > 0 ? ` · ${fmt(naoMun)} sem município identificado` : ''}</div></div>
      <div class="kpi"><div class="k-label">Municípios atendidos</div><div class="k-value">${fmt(atendidos)}<span style="font-size:1rem;color:var(--muted);font-weight:400"> de ${totalMun}</span></div>
        <div class="bar"><i style="width:${cobPct}%"></i></div><div class="k-sub">${fmt1(cobPct)}% de cobertura${porteObs}</div></div>
      <div class="kpi"><div class="k-label">Média por município</div><div class="k-value">${fmt1(mediaMun)}</div><div class="k-sub">considerando os ${totalMun} municípios${porteObs}</div></div>
      <div class="kpi"><div class="k-label">Municípios sem atendimento</div><div class="k-value">${fmt(totalMun - atendidos)}</div><div class="k-sub"><a href="#tabela" id="lnkZero">Ver quais são</a>${porteObs}</div></div>`;
    GRUPOS.forEach(g => {
      const list = (g.id === 'evento' && ST.groups.evento)
        ? sel.filter(r => r.grupo === g.id)
        : base.filter(r => r.grupo === g.id);
      const sub = g.id === 'evento' ? topSplit(list, 'sub', 4) : topSplit(list, 'modalidade', 3);
      const qtd = (g.id === 'evento' && ST.groups.evento) ? list.length : (counts[g.id] || 0);
      h += `<div class="kpi cat ${ST.groups[g.id] ? '' : 'off'}" style="--dot:${g.cor}"><div class="k-label">${esc(g.nome)}</div><div class="k-value">${fmt(qtd)}</div><div class="k-sub">${sub || 'Sem registros'}</div></div>`;
    });
    if (meta.hasOutros) {
      h += `<div class="kpi cat ${ST.groups.outros ? '' : 'off'}" style="--dot:${OUTROS.cor}"><div class="k-label">${OUTROS.nome}</div><div class="k-value">${fmt(counts.outros || 0)}</div><div class="k-sub">Categorias não reconhecidas</div></div>`;
    } else {
      h += `<div class="kpi cat" style="--dot:var(--accent)"><div class="k-label">Última atividade no período</div><div class="k-value" style="font-size:1.4rem">${AT.fmtDate(ultimo)}</div><div class="k-sub">data mais recente dos registros</div></div>`;
    }
    document.getElementById('kpis').innerHTML = h;
    const z = document.getElementById('lnkZero');
    if (z) z.addEventListener('click', () => { document.getElementById('tblZero').checked = true; renderTable(); });
  }

  /* ---------- Modal ---------- */
  function catTable(g, aggTot) {
    const cols = GR;
    return `<thead><tr>${cols.map(c => `<th>${esc(c.nome)}</th>`).join('')}<th class="tot">Total exibido</th></tr></thead>
      <tbody><tr>${cols.map(c => `<td class="${ST.groups[c.id] ? '' : 'off'}">${fmt((g || {})[c.id] || 0)}</td>`).join('')}<td>${fmt(aggTot)}</td></tr></tbody>`;
  }
  function openMunModal(it) {
    const b = aggB.mun[it.key] || { g: {} }, s = aggS.mun[it.key] || { total: 0, g: {}, last: 0 };
    document.getElementById('mNome').textContent = it.info.nome;
    document.getElementById('mSub').textContent = it.info.ibge ? `Código IBGE: ${it.info.ibge}` : '';
    document.getElementById('mMini').innerHTML =
      `<div class="mini"><label>Região de desenvolvimento</label><div class="v" style="color:var(--accent)">${esc(it.info.rd)}</div></div>
       <div class="mini"><label>Porte populacional</label><div class="v">${esc(it.info.porte)}</div></div>
       <div class="mini"><label>Última atividade no período</label><div class="v">${s.last ? AT.fmtDate(s.last) : '—'}</div></div>`;
    document.getElementById('mCat').innerHTML = catTable(catCounts(b.g, s.g), s.total);
    document.getElementById('mExtra').innerHTML = '';
    document.getElementById('mActions').innerHTML = MUN[it.key] ? `<a class="btn primary" href="${munLink(it.key)}">Abrir página do município</a>` : '';
    openModal();
  }
  function openRDModal(rd) {
    const b = aggB.rd[rd] || { g: {} }, s = aggS.rd[rd] || { total: 0, g: {}, mun: new Set() };
    const muns = scopeMuns().filter(m => m.rd === rd);
    const aten = muns.filter(m => (aggS.mun[m.key] || {}).total > 0).length;
    const porteObs = ST.porte ? ` (recorte: ${esc(ST.porte)})` : '';
    const media = muns.length ? muns.reduce((a, m) => a + ((aggS.mun[m.key] || {}).total || 0), 0) / muns.length : 0;
    document.getElementById('mNome').textContent = rd;
    document.getElementById('mSub').textContent = ST.porte
      ? `Visão consolidada da região de desenvolvimento (recorte: ${ST.porte})`
      : 'Visão consolidada da região de desenvolvimento';
    document.getElementById('mMini').innerHTML =
      `<div class="mini"><label>Municípios na região${porteObs}</label><div class="v">${muns.length}</div></div>
       <div class="mini"><label>Municípios atendidos</label><div class="v">${aten}${muns.length ? ` (${fmt1(pct(aten, muns.length))}%)` : ''}</div></div>
       <div class="mini"><label>Média por município</label><div class="v">${fmt1(media)}</div></div>`;
    document.getElementById('mCat').innerHTML = catTable(catCounts(b.g, s.g), s.total);
    const top = muns.map(m => [m, (aggS.mun[m.key] || {}).total || 0]).sort((a, c) => c[1] - a[1]).slice(0, 5);
    document.getElementById('mExtra').innerHTML = muns.length
      ? `<div class="sub" style="margin:1rem 0 .3rem">Municípios com mais apoios na região${porteObs}</div><table class="data"><tbody>${top.map(([m, v]) => `<tr><td><a href="${munLink(m.key)}">${esc(m.nome)}</a></td><td class="num">${fmt(v)}</td></tr>`).join('')}</tbody></table>`
      : `<div class="sub" style="margin:1rem 0 .3rem">Nenhum município de ${esc(ST.porte)} nesta região.</div>`;
    document.getElementById('mActions').innerHTML = '';
    openModal();
  }
  const overlay = document.getElementById('modalOverlay');
  function openModal() { overlay.classList.add('open'); document.getElementById('mClose').focus(); }
  function closeModal() { overlay.classList.remove('open'); }
  document.getElementById('mClose').addEventListener('click', closeModal);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

  /* ---------- Mapa ---------- */
  const mapaCtrl = ATMap.createMapController({
    getState: () => ST,
    getAgg: () => ({ aggB, aggS }),
    getGR: () => GR,
    catCounts,
    shortRD,
    onOpenMunModal: openMunModal,
    onOpenRDModal: openRDModal
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeModal();
      mapaCtrl.clearSel();
      if (sidebar.isOpen()) sidebar.close();
    }
  });

  /* ---------- Controles do mapa ---------- */
  document.getElementById('segView').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.v === mapaCtrl.getViewMode()) return;
    mapaCtrl.setViewMode(b.dataset.v); closeModal(); mapaCtrl.resetSelection();
    mapaCtrl.clearHover();
    document.querySelectorAll('#segView button').forEach(x => x.classList.toggle('active', x === b));
    mapaCtrl.paintMap(); mapaCtrl.fitAll();
  });
  document.getElementById('segColor').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.c === mapaCtrl.getColorMode()) return;
    mapaCtrl.setColorMode(b.dataset.c);
    document.querySelectorAll('#segColor button').forEach(x => x.classList.toggle('active', x === b));
    mapaCtrl.paintMap();
  });
  document.getElementById('btnFit').addEventListener('click', () => { closeModal(); mapaCtrl.clearSel(); mapaCtrl.fitAll(); });
  const dl = document.getElementById('munList');
  dl.innerHTML = MUN_LIST.map(m => `<option value="${esc(m.nome)}">`).join('');
  document.getElementById('mapSearch').addEventListener('input', e => {
    const k = AT.munKey(e.target.value);
    if (k && mapaCtrl.hasItem(k)) {
      if (mapaCtrl.getViewMode() === 'rd') mapaCtrl.selectRD(mapaCtrl.getItemRD(k), true);
      else mapaCtrl.selectMun(k, true);
    }
  });

  /* ---------- Ranking ---------- */
  document.getElementById('segRank').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    rankMode = b.dataset.r;
    document.querySelectorAll('#segRank button').forEach(x => x.classList.toggle('active', x === b));
    renderRank();
  });
  function renderRank() {
    const list = document.getElementById('rankList');
    const muns = scopeMuns();
    const porteObs = ST.porte ? ` (recorte: ${esc(ST.porte)})` : '';
    let rows;
    if (rankMode === 'rd') {
      rows = RD_LIST.map(rd => {
        const qtd = muns.filter(m => m.rd === rd).length;
        return {
          id: rd,
          nome: shortRD(rd),
          sub: `${qtd} ${qtd === 1 ? 'município' : 'municípios'}${ST.porte ? ` (${ST.porte})` : ''}`,
          v: (aggS.rd[rd] || {}).total || 0,
          c: RD_COLORS[rd]
        };
      }).sort((a, b) => b.v - a.v);
      document.getElementById('rankTitle').textContent = 'Regiões com mais apoios';
      document.getElementById('rankFoot').textContent = '';
    } else {
      rows = muns.map(m => ({ id: m.key, nome: m.nome, sub: shortRD(m.rd), v: (aggS.mun[m.key] || {}).total || 0, c: RD_COLORS[m.rd] })).sort((a, b) => b.v - a.v || a.nome.localeCompare(b.nome, 'pt-BR'));
      document.getElementById('rankTitle').textContent = 'Municípios com mais apoios';
      document.getElementById('rankFoot').innerHTML = muns.length > 30
        ? `Mostrando os 30 primeiros de ${muns.length}${porteObs}. <a href="#tabela">Ver todos na tabela</a>`
        : `Mostrando todos os ${muns.length} municípios${porteObs}. <a href="#tabela">Ver na tabela</a>`;
      rows = rows.slice(0, 30);
    }
    const max = Math.max(1, ...rows.map(r => r.v));
    list.innerHTML = rows.map((r, i) => `<li class="rank-item" data-id="${esc(r.id)}" tabindex="0"><span class="pos">${i + 1}</span><span><div class="nm">${esc(r.nome)}</div><div class="sub">${esc(r.sub)}</div></span><span class="val">${fmt(r.v)}</span><span class="rbar"><i style="width:${pct(r.v, max)}%;--rc:${r.c}"></i></span></li>`).join('');
  }
  const rankGo = li => {
    if (!li) return; const id = li.dataset.id;
    if (rankMode === 'rd') {
      mapaCtrl.setViewMode('rd');
      document.querySelectorAll('#segView button').forEach(x => x.classList.toggle('active', x.dataset.v === 'rd'));
      mapaCtrl.paintMap(); mapaCtrl.selectRD(id, false); mapaCtrl.fitRD(id);
    } else {
      if (mapaCtrl.getViewMode() === 'rd') {
        mapaCtrl.setViewMode('municipality');
        document.querySelectorAll('#segView button').forEach(x => x.classList.toggle('active', x.dataset.v === 'municipality'));
        mapaCtrl.paintMap();
      }
      mapaCtrl.selectMun(id, false);
    }
    document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (sidebar.isOpen()) sidebar.close();
  };
  document.getElementById('rankList').addEventListener('click', e => rankGo(e.target.closest('.rank-item')));
  document.getElementById('rankList').addEventListener('keydown', e => { if (e.key === 'Enter') rankGo(e.target.closest('.rank-item')); });

  /* ---------- Gráficos ---------- */
  function renderCharts() {
    AT.chart.stackedMonthly('chMensal', sel, ST.from, ST.to, ST.groups);
    AT.chart.donut('chModalidade', 'lgModalidade', AT.countBy(sel, 'modalidade'));
    AT.chart.donut('chTipo', 'lgTipo', AT.countBy(sel, 'tipo'));
    AT.chart.bars('chGerencia', AT.countBy(sel, 'gerencia'), { color: '#8b5cf6' });
    const porte = PORTES.map(p => [p, sel.filter(r => r.porte === p).length]);
    AT.chart.bars('chPorte', porte, { color: '#2dd4bf', horizontal: true });
    const rd = RD_LIST.map(r => [shortRD(r), (aggS.rd[r] || {}).total || 0]);
    AT.chart.bars('chRD', rd, { horizontal: true, colors: RD_LIST.map(r => RD_COLORS[r]) });
    AT.chart.donut('chDevolutiva', 'lgDevolutiva', AT.countBy(sel, 'devolutiva'));
    if (meta.hasSituacao) {
      document.getElementById('panelSituacao').classList.remove('hidden');
      AT.chart.donut('chSituacao', 'lgSituacao', AT.countBy(sel, 'situacao'));
    }
  }

  /* ---------- Tabela ---------- */
  function tableRows() {
    const q = norm(document.getElementById('tblSearch').value), onlyZero = document.getElementById('tblZero').checked;
    let rows = scopeMuns().map(m => {
      const b = aggB.mun[m.key] || { g: {}, last: 0 }, s = aggS.mun[m.key] || { total: 0, g: {}, last: 0 };
      return { key: m.key, nome: m.nome, rd: m.rd, porte: m.porte, g: catCounts(b.g, s.g), total: s.total, last: s.last || 0 };
    });
    if (q) rows = rows.filter(r => norm(r.nome).includes(q) || norm(r.rd).includes(q));
    if (onlyZero) rows = rows.filter(r => r.total === 0);
    const { col, dir } = tblSort;
    const val = r => col === 'nome' || col === 'rd' || col === 'porte' ? r[col] : (col === 'total' || col === 'last') ? r[col] : (r.g[col] || 0);
    rows.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * dir || a.nome.localeCompare(b.nome, 'pt-BR'); });
    return rows;
  }
  function renderTable() {
    const rows = tableRows();
    const totalMun = scopeMuns().length;
    const porteObs = ST.porte ? ` (recorte: ${esc(ST.porte)})` : '';
    const heads = [['nome', 'Município', ''], ['rd', 'Região', ''], ['porte', 'Porte', '']].concat(GR.map(g => [g.id, g.curto, 'num'])).concat([['total', 'Total', 'num'], ['last', 'Última atividade', 'num']]);
    const t = document.getElementById('tbl');
    t.innerHTML = '<thead><tr>' + heads.map(([c, l, k]) => `<th data-c="${c}" class="${k}" ${tblSort.col === c ? `aria-sort="${tblSort.dir > 0 ? 'ascending' : 'descending'}"` : ''}>${esc(l)}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map(r => `<tr><td><a href="${munLink(r.key)}">${esc(r.nome)}</a></td><td>${esc(shortRD(r.rd))}</td><td>${esc(r.porte)}</td>` +
        GR.map(g => { const v = r.g[g.id] || 0; return `<td class="num ${v ? '' : 'zero'}">${fmt(v)}</td>`; }).join('') +
        `<td class="num ${r.total ? '' : 'zero'}"><b>${fmt(r.total)}</b></td><td class="num ${r.last ? '' : 'zero'}">${r.last ? AT.fmtDate(r.last) : '—'}</td></tr>`).join('') + '</tbody>';
    document.getElementById('tblHint').textContent = `${rows.length} de ${totalMun} municípios${porteObs}`;
  }
  document.getElementById('tbl').addEventListener('click', e => {
    const th = e.target.closest('th'); if (!th) return;
    const c = th.dataset.c; tblSort = { col: c, dir: tblSort.col === c ? -tblSort.dir : (c === 'nome' || c === 'rd' || c === 'porte' ? 1 : -1) }; renderTable();
  });
  document.getElementById('tblSearch').addEventListener('input', renderTable);
  document.getElementById('tblZero').addEventListener('change', renderTable);
  document.getElementById('btnCsv').addEventListener('click', () => {
    const rows = tableRows();
    AT.csvDownload(`apoio-tecnico_${AT.ymdToIso(ST.from)}_${AT.ymdToIso(ST.to)}.csv`,
      [['Município', 'Região de desenvolvimento', 'Porte'].concat(GR.map(g => g.nome)).concat(['Total', 'Última atividade'])]
        .concat(rows.map(r => [r.nome, r.rd, r.porte].concat(GR.map(g => r.g[g.id] || 0)).concat([r.total, r.last ? AT.fmtDate(r.last) : '']))));
  });

  /* ---------- Diagnóstico ---------- */
  function renderDiag() {
    const d = meta.diag;
    const cats = Object.entries(d.categorias).map(([k, n]) => { const [c, g] = k.split('||'); return [c, g, n]; }).sort((a, b) => b[2] - a[2]);
    const nao = Object.entries(d.munNaoReconhecidos).sort((a, b) => b[1] - a[1]).slice(0, 10);
    document.getElementById('diagBody').innerHTML = `
      <div><h4>Valores de “categoria” e grupo atribuído</h4>
        <table><tr><th>Categoria na base</th><th>Grupo</th><th class="num">Registros</th></tr>${cats.map(([c, g, n]) => `<tr><td>${esc(c)}</td><td>${esc(GRUPO_BY_ID[g].nome)}</td><td class="num">${fmt(n)}</td></tr>`).join('')}</table>
        <p style="margin-top:.5rem">Se algum valor estiver no grupo errado, ajuste as regras em <code>GRUPOS</code> no arquivo <code>src/core/core.js</code>.</p></div>
      <div><h4>Qualidade dos dados (toda a base)</h4>
        <table><tr><td>Registros lidos</td><td class="num">${fmt(d.total)}</td></tr>
        <tr><td>Sem data válida (fora de qualquer período)</td><td class="num">${fmt(d.semData)}</td></tr>
        <tr><td>Sem município reconhecido</td><td class="num">${fmt(d.semMunicipio)}</td></tr></table>
        ${nao.length ? `<h4 style="margin-top:.8rem">Nomes de município não reconhecidos</h4><table>${nao.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="num">${fmt(c)}</td></tr>`).join('')}</table>` : ''}
        <p style="margin-top:.5rem">Colunas encontradas: ${esc(d.colunas.join(', '))}</p></div>`;
  }

  /* ---------- Últimas atividades (Cronologia / Tabela) ---------- */
  const actCtrl = ATCronologia.createController({
    mode: 'state',
    segEl: document.getElementById('actSeg'),
    searchEl: document.getElementById('actSearch'),
    hintEl: document.getElementById('actHint'),
    timelineWrapEl: document.getElementById('actTimelineWrap'),
    timelineScrollEl: document.getElementById('actTimelineScroll'),
    timelineFootEl: document.getElementById('actTimelineFoot'),
    tableWrapEl: document.getElementById('actTableWrap'),
    tableEl: document.getElementById('actTbl'),
    moreWrapEl: document.getElementById('actMore'),
    moreBtnEl: document.getElementById('actBtnMore'),
    munUrl: munLink,
    hasOutros: meta.hasOutros,
    emptyText: 'Nenhuma atividade registrada com os filtros atuais.'
  });

  /* ---------- Atualização geral ---------- */
  function update() {
    ST.modalidade = ''; // o filtro de modalidade é aplicado manualmente abaixo
    mapaCtrl.clearSelIfOutOfPorte(ST.porte);
    base = AT.filterBase(recs, ST);
    // Aplica o filtro multi-select de modalidade sobre a base
    base = base.filter(r => ST.modalidades[r.modalidade] === true);
    sel = AT.filterGroups(base, ST);
    aggB = AT.aggregate(base); aggS = AT.aggregate(sel);
    dl.innerHTML = scopeMuns().map(m => `<option value="${esc(m.nome)}">`).join('');
    document.getElementById('rankHint').textContent = `${AT.fmtDate(ST.from)} a ${AT.fmtDate(ST.to)}`;
    document.getElementById('navMun').href = `municipio.html?${qs()}`;
    renderKpis(); actCtrl.setRecords(sel); renderCharts(); renderRank(); renderTable();
    mapaCtrl.paintMap();
  }

  mountFilters();
  renderDiag();
  update();

  /* ---------- Relatório PDF Geral ---------- */
  const PDF_SECOES = [
    { id: 'indicadores', label: 'Indicadores do período', sub: 'Cards de cobertura, totais por categoria e última atividade (página própria)', checked: true, isIndicador: true },
    { id: 'mensal',      label: 'Evolução mensal dos apoios', sub: 'Gráfico de colunas empilhadas por categoria no período', checked: false },
    { id: 'modalidade',  label: 'Atendimento por modalidade', sub: 'Distribuição entre presencial e remoto', checked: false },
    { id: 'tipo',        label: 'Atendimento por tipo', sub: 'Distribuição entre particularizado, integrado e semi-integrado', checked: false },
    { id: 'gerencia',    label: 'Atendimentos por gerência', sub: 'Volume de atendimentos por área responsável', checked: false },
    { id: 'porte',       label: 'Atendimentos por porte', sub: 'Distribuição segundo o porte populacional dos municípios', checked: false },
    { id: 'rd',          label: 'Atendimentos por região de desenvolvimento', sub: 'Comparativo entre as 12 RDs de Pernambuco', checked: false }
  ];

  const pdfOv = document.getElementById('pdfOverlay');
  const pdfConfirmar = document.getElementById('pdfConfirmar');
  const pdfMsg = document.getElementById('pdfMsg');
  const pdfSecoesList = document.getElementById('pdfSecoesList');
  const pdfToggleGraficos = document.getElementById('pdfToggleGraficos');

  function atualizarEstadoPdf() {
    const selecionadas = PDF_SECOES.filter(s => s.checked);
    const graficos = PDF_SECOES.filter(s => !s.isIndicador);
    const todosGraficosMarcados = graficos.every(g => g.checked);
    pdfToggleGraficos.textContent = todosGraficosMarcados ? 'Desmarcar gráficos' : 'Marcar todos os gráficos';

    if (sel.length === 0) {
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Nenhum registro corresponde aos filtros atuais. Ajuste os filtros para gerar o relatório.';
      pdfConfirmar.disabled = true;
      return;
    }
    if (selecionadas.length === 0) {
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Selecione ao menos uma seção para gerar o relatório.';
      pdfConfirmar.disabled = true;
      return;
    }

    pdfMsg.style.color = 'var(--muted)';
    const qtdGraf = selecionadas.filter(s => !s.isIndicador).length;
    if (qtdGraf === 0) {
      pdfMsg.textContent = 'O relatório será gerado com a capa de filtros e a página de Indicadores do período.';
    } else {
      pdfMsg.textContent = `Confirma a geração do relatório em PDF com ${selecionadas.length} ${selecionadas.length === 1 ? 'seção selecionada' : 'seções selecionadas'}?`;
    }
    pdfConfirmar.disabled = false;
  }

  function renderPdfSecoes() {
    pdfSecoesList.innerHTML = PDF_SECOES.map(s => `
      <label class="pdf-sec-item ${s.checked ? 'on' : ''}">
        <input type="checkbox" data-sec="${s.id}" ${s.checked ? 'checked' : ''}>
        <span class="pdf-sec-txt">
          <b>${esc(s.label)}</b>
          <small>${esc(s.sub)}</small>
        </span>
      </label>
    `).join('');
  }

  pdfSecoesList.addEventListener('change', e => {
    const inp = e.target.closest('input[data-sec]');
    if (!inp) return;
    const item = PDF_SECOES.find(s => s.id === inp.dataset.sec);
    if (item) item.checked = inp.checked;
    inp.closest('.pdf-sec-item').classList.toggle('on', inp.checked);
    atualizarEstadoPdf();
  });

  pdfToggleGraficos.addEventListener('click', () => {
    const graficos = PDF_SECOES.filter(s => !s.isIndicador);
    const marcar = !graficos.every(g => g.checked);
    graficos.forEach(g => { g.checked = marcar; });
    renderPdfSecoes();
    atualizarEstadoPdf();
  });

  function abrirModalPdf() {
    PDF_SECOES.forEach(s => { s.checked = !!s.isIndicador; });

    const todasMods = meta.options.modalidade || [];
    const modsAtivas = todasMods.filter(m => ST.modalidades[m]);
    const modsTxt = modsAtivas.length === todasMods.length
      ? 'Todas'
      : (modsAtivas.length ? modsAtivas.join(', ') : 'Nenhuma');

    const subsEvento = AT.SUB_EVENTO || [];
    const subsAtivas = subsEvento.filter(s => !ST.subEventos || ST.subEventos[s] !== false);
    const eventoParcial = ST.groups.evento && subsAtivas.length > 0 && subsAtivas.length < subsEvento.length;
    const catsAtivas = GR.filter(g => ST.groups[g.id]).map(g =>
      g.id === 'evento' && eventoParcial ? `${g.nome} (${subsAtivas.join(', ')})` : g.nome
    );
    const catsTxt = (catsAtivas.length === GR.length && !eventoParcial)
      ? 'Todas'
      : (catsAtivas.length ? catsAtivas.join(', ') : 'Nenhuma');

    document.getElementById('pdfResumo').innerHTML = `
      <div><span>Período</span><b>${AT.fmtDate(ST.from)} a ${AT.fmtDate(ST.to)}</b></div>
      <div><span>Categorias</span><b>${esc(catsTxt)}</b></div>
      <div><span>Modalidades</span><b>${esc(modsTxt)}</b></div>
      <div><span>Gerência</span><b>${esc(ST.gerencia || 'Todas')}</b></div>
      <div><span>Porte</span><b>${esc(ST.porte || 'Todos')}</b></div>
      <div><span>Total de registros</span><b class="total">${fmt(sel.length)}</b></div>`;

    renderPdfSecoes();
    atualizarEstadoPdf();
    pdfConfirmar.textContent = 'Confirmar e gerar';
    pdfOv.classList.add('open');
    (pdfConfirmar.disabled ? document.getElementById('pdfClose') : pdfConfirmar).focus();
  }

  const fecharPdf = () => pdfOv.classList.remove('open');
  document.getElementById('btnPdf').addEventListener('click', abrirModalPdf);
  document.getElementById('pdfClose').addEventListener('click', fecharPdf);
  document.getElementById('pdfCancelar').addEventListener('click', fecharPdf);
  pdfOv.addEventListener('click', e => { if (e.target === pdfOv) fecharPdf(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pdfOv.classList.contains('open')) fecharPdf(); });

  pdfConfirmar.addEventListener('click', async () => {
    const secoesEscolhidas = PDF_SECOES.filter(s => s.checked).map(s => s.id);
    if (!secoesEscolhidas.length || !sel.length) return;

    pdfConfirmar.disabled = true;
    pdfConfirmar.textContent = 'Gerando PDF…';
    try {
      await RP.gerarPDFGeral({
        registros: sel,
        registrosBase: base,
        municipiosEscopo: scopeMuns(),
        from: ST.from,
        to: ST.to,
        filtros: {
          groups: Object.assign({}, ST.groups),
          subEventos: Object.assign({}, ST.subEventos),
          modalidades: Object.assign({}, ST.modalidades),
          todasModalidades: meta.options.modalidade || [],
          gerencia: ST.gerencia || '',
          porte: ST.porte || ''
        },
        secoes: secoesEscolhidas,
        hasOutros: meta.hasOutros
      });
      fecharPdf();
    } catch (e) {
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Não foi possível gerar o PDF: ' + (e && e.message ? e.message : e);
    } finally {
      pdfConfirmar.textContent = 'Confirmar e gerar';
      atualizarEstadoPdf();
    }
  });

  await mapaCtrl.loadAndInit();
})();
