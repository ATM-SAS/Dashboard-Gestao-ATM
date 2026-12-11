/* ==========================================================
   Consulta por Município — lógica da página municipio.html
   ========================================================== */
(async function () {
  'use strict';

  const { esc, fmt, fmt1, pct, norm, MUN, MUN_LIST, RD_COLORS, GRUPOS, OUTROS } = AT;
  const shortRD = rd => rd.replace(/^RD (\d+) - /, 'RD $1 · ');

  const sidebar = AT.initSidebar();

  const { recs, meta } = await AT.boot();
  const ST = AT.createState(meta);
  let current = AT.munKey(new URLSearchParams(location.search).get('m') || '');
  let sel = [], aggS = null, ranking = [];
  let recRows = [], recShown = 25;

  /* Modalidades válidas (sem "Presencial") + estado multi-select */
  const MODALIDADES = (meta.options.modalidade || []).filter(m => m !== 'Presencial');
  ST.modalidades = {};
  MODALIDADES.forEach(m => { ST.modalidades[m] = true; });
  ST.modalidade = ''; // o core não filtra por modalidade; fazemos manualmente

  const btnPdfTop = document.getElementById('btnPdf');
  const qs = () => `from=${AT.ymdToIso(ST.from)}&to=${AT.ymdToIso(ST.to)}`;
  function syncUrl() {
    const u = new URL(location.href);
    u.searchParams.set('from', AT.ymdToIso(ST.from)); u.searchParams.set('to', AT.ymdToIso(ST.to));
    if (current) u.searchParams.set('m', current); else u.searchParams.delete('m');
    history.replaceState(null, '', u);
    document.getElementById('navHome').href = `index.html?${qs()}`;
  }

  /* ---------- Filtros ---------- */
  AT.mountPeriod(document.getElementById('fPeriod'), meta, ST, update);
  AT.mountGroupChips(document.getElementById('fGroups'), meta, ST, update);
  AT.mountSelect(document.getElementById('fGer'), 'Gerência', 'gerencia', meta.options.gerencia, ST, update);
  AT.mountModalityMulti(document.getElementById('fMod'), MODALIDADES, ST, update);

  document.getElementById('btnReset').addEventListener('click', () => {
    ST.from = ST.defFrom; ST.to = ST.defTo; ST.gerencia = ST.modalidade = '';
    Object.keys(ST.groups).forEach(k => { ST.groups[k] = true; });
    if (ST.subEventos) AT.SUB_EVENTO.forEach(s => { ST.subEventos[s] = true; });
    MODALIDADES.forEach(m => { ST.modalidades[m] = true; });
    AT.mountPeriod(document.getElementById('fPeriod'), meta, ST, update);
    AT.mountGroupChips(document.getElementById('fGroups'), meta, ST, update);
    AT.mountSelect(document.getElementById('fGer'), 'Gerência', 'gerencia', meta.options.gerencia, ST, update);
    AT.mountModalityMulti(document.getElementById('fMod'), MODALIDADES, ST, update);
    update();
  });

  /* ---------- Busca (combobox) ---------- */
  const input = document.getElementById('comboInput'), list = document.getElementById('comboList');
  let hits = [], active = -1;
  function hl(nome, q) {
    const n = norm(nome), i = n.indexOf(q);
    if (!q || i < 0) return esc(nome);
    return esc(nome.slice(0, i)) + '<mark>' + esc(nome.slice(i, i + q.length)) + '</mark>' + esc(nome.slice(i + q.length));
  }
  function renderList() {
    const q = norm(input.value);
    hits = MUN_LIST.filter(m => !q || norm(m.nome).includes(q) || norm(m.rd).includes(q))
      .sort((a, b) => (norm(b.nome).startsWith(q) - norm(a.nome).startsWith(q)) || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 14);
    active = hits.length ? 0 : -1;
    list.innerHTML = hits.length
      ? hits.map((m, i) => `<li role="option" data-k="${esc(m.key)}" aria-selected="${i === 0}"><span>${hl(m.nome, q)}</span><small>${esc(shortRD(m.rd))}</small></li>`).join('')
      : '<li class="none">Nenhum município encontrado.</li>';
    list.classList.add('open'); input.setAttribute('aria-expanded', 'true');
  }
  function closeList() { list.classList.remove('open'); input.setAttribute('aria-expanded', 'false'); }
  function move(d) {
    if (!hits.length) return; active = (active + d + hits.length) % hits.length;
    [...list.children].forEach((li, i) => { li.setAttribute('aria-selected', i === active); if (i === active) li.scrollIntoView({ block: 'nearest' }); });
  }
  input.addEventListener('input', renderList);
  input.addEventListener('focus', () => { input.select(); renderList(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!list.classList.contains('open')) renderList(); else move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (hits[active]) choose(hits[active].key); }
    else if (e.key === 'Escape') closeList();
  });
  list.addEventListener('mousedown', e => { const li = e.target.closest('li[data-k]'); if (li) { e.preventDefault(); choose(li.dataset.k); } });
  document.addEventListener('click', e => { if (!e.target.closest('#combo')) closeList(); });

  function choose(key) {
    current = key; recShown = 25; closeList(); input.blur();
    if (sidebar.isOpen()) sidebar.close();
    update();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- Cálculos ---------- */
  function topSplit(list, field, n) {
    return AT.countBy(list, field).slice(0, n).map(([k, v]) => `${esc(k)} <b>${fmt(v)}</b>`).join(' · ');
  }
  const ord = n => `${n}º`;

  function compute() {
    ST.modalidade = '';
    let base = AT.filterBase(recs, ST);
    // Aplica o filtro multi-select de modalidade sobre a base
    base = base.filter(r => ST.modalidades[r.modalidade] === true);
    sel = AT.filterGroups(base, ST);
    aggS = AT.aggregate(sel);
    ranking = MUN_LIST.map(m => ({ m, v: (aggS.mun[m.key] || {}).total || 0 })).sort((a, b) => b.v - a.v || a.m.nome.localeCompare(b.m.nome, 'pt-BR'));
    ranking.forEach(r => { r.pos = 1 + ranking.filter(x => x.v > r.v).length; });
  }

  /* ---------- Renderização ---------- */
  function renderEmpty() {
    document.getElementById('emptyState').classList.remove('hidden');
    document.getElementById('detail').classList.add('hidden');
    document.title = 'Município · Apoio Técnico';
    btnPdfTop.disabled = true;
    btnPdfTop.title = 'Selecione um município para gerar o relatório';
    const top = ranking.slice(0, 8).filter(r => r.v > 0);
    document.getElementById('quick').innerHTML = top.map(r => `<a href="#" data-k="${esc(r.m.key)}">${esc(r.m.nome)} <small style="color:var(--muted)">${fmt(r.v)}</small></a>`).join('');
  }
  document.getElementById('quick').addEventListener('click', e => { const a = e.target.closest('a[data-k]'); if (a) { e.preventDefault(); choose(a.dataset.k); } });

  function renderDetail() {
    const m = MUN[current];
    document.getElementById('emptyState').classList.add('hidden');
    document.getElementById('detail').classList.remove('hidden');
    btnPdfTop.disabled = false;
    btnPdfTop.title = '';
    input.value = m.nome;
    document.title = `${m.nome} · Apoio Técnico`;
    document.getElementById('dNome').textContent = m.nome;
    document.getElementById('dTags').innerHTML = `<span class="tag tag-rd" style="--rdc:${RD_COLORS[m.rd]}"><i></i>${esc(m.rd)}</span><span class="tag">${esc(m.porte)}</span>`;

    const mine = sel.filter(r => r.mun === current);
    const me = ranking.find(r => r.m.key === current);
    const rdMembers = ranking.filter(r => r.m.rd === m.rd);
    const rdPos = 1 + rdMembers.filter(r => r.v > me.v).length;
    const mediaRD = rdMembers.reduce((s, r) => s + r.v, 0) / rdMembers.length;
    const portMembers = ranking.filter(r => r.m.porte === m.porte);
    const mediaPorte = portMembers.reduce((s, r) => s + r.v, 0) / portMembers.length;
    const mediaUF = ranking.reduce((s, r) => s + r.v, 0) / ranking.length;
    const last = mine.reduce((mx, r) => r.ymd > mx ? r.ymd : mx, 0);
    const cnt = {}; mine.forEach(r => { cnt[r.grupo] = (cnt[r.grupo] || 0) + 1; });
    const difRD = mediaRD > 0 ? (me.v / mediaRD - 1) * 100 : null;
    const semApoio = me.v === 0;

    let h = `
      <div class="kpi big"><div class="k-label">Apoios técnicos no período</div><div class="k-value">${fmt(me.v)}</div><div class="k-sub">${AT.fmtDate(ST.from)} a ${AT.fmtDate(ST.to)}</div></div>
      <div class="kpi"><div class="k-label">Posição no estado</div><div class="k-value">${semApoio ? '—' : ord(me.pos)}</div><div class="k-sub">${semApoio ? 'sem apoios no período' : `entre ${ranking.length} municípios`}</div></div>
      <div class="kpi"><div class="k-label">Posição na região</div><div class="k-value">${semApoio ? '—' : ord(rdPos)}</div><div class="k-sub">entre ${rdMembers.length} municípios da ${esc(shortRD(m.rd))}</div></div>
      <div class="kpi"><div class="k-label">Última atividade</div><div class="k-value" style="font-size:1.6rem">${last ? AT.fmtDate(last) : '—'}</div><div class="k-sub">${last ? 'dentro do período' : 'nenhum registro no período'}</div></div>`;
    GRUPOS.forEach(g => {
      const l = mine.filter(r => r.grupo === g.id);
      const sub = g.id === 'evento' ? topSplit(l, 'sub', 4) : topSplit(l, 'modalidade', 3);
      h += `<div class="kpi cat ${ST.groups[g.id] ? '' : 'off'}" style="--dot:${g.cor}"><div class="k-label">${esc(g.nome)}</div><div class="k-value">${fmt(cnt[g.id] || 0)}</div><div class="k-sub">${sub || 'Sem registros'}</div></div>`;
    });
    h += difRD == null
      ? `<div class="kpi cat" style="--dot:var(--accent)"><div class="k-label">Em relação à média da região</div><div class="k-value" style="font-size:1.4rem">—</div><div class="k-sub">a região não teve apoios no período</div></div>`
      : `<div class="kpi cat" style="--dot:var(--accent)"><div class="k-label">Em relação à média da região</div><div class="k-value">${difRD >= 0 ? '+' : ''}${fmt1(difRD)}%</div><div class="k-sub">média da região: <b>${fmt1(mediaRD)}</b> por município</div></div>`;
    if (meta.hasOutros) h += `<div class="kpi cat ${ST.groups.outros ? '' : 'off'}" style="--dot:${OUTROS.cor}"><div class="k-label">${OUTROS.nome}</div><div class="k-value">${fmt(cnt.outros || 0)}</div><div class="k-sub">Categorias não reconhecidas</div></div>`;
    document.getElementById('kpis').innerHTML = h;

    const max = Math.max(1, me.v, mediaRD, mediaPorte, mediaUF);
    const row = (t, v, cls) => `<div class="cmp-row ${cls || ''}"><span>${esc(t)}</span><span class="t"><i style="width:${pct(v, max)}%"></i></span><span class="v">${fmt1(v)}</span></div>`;
    document.getElementById('cmp').innerHTML = row(m.nome, me.v, 'me') + row('Média da região', mediaRD) + row('Média do porte', mediaPorte) + row('Média do estado', mediaUF) +
      `<div class="cmp-note">Médias calculadas sobre todos os municípios do grupo, inclusive os sem apoios. Porte: ${esc(m.porte)}.</div>`;

    AT.chart.stackedMonthly('chMensal', mine, ST.from, ST.to, ST.groups);
    AT.chart.donut('chModalidade', 'lgModalidade', AT.countBy(mine, 'modalidade'));
    AT.chart.donut('chTipo', 'lgTipo', AT.countBy(mine, 'tipo'));
    AT.chart.bars('chGerencia', AT.countBy(mine, 'gerencia'), { color: '#8b5cf6' });
    AT.chart.donut('chDevolutiva', 'lgDevolutiva', AT.countBy(mine, 'devolutiva'));
    const hist = AT.filterGroups(recs.filter(r => r.mun === current && ST.modalidades[r.modalidade] === true), ST);
    AT.chart.bars('chAnos', meta.years.map(y => [String(y), hist.filter(r => r.y === y).length]), { color: '#2dd4bf' });

    document.getElementById('rdTitle').textContent = `${shortRD(m.rd)} · ${rdMembers.length} municípios`;
    const rmax = Math.max(1, ...rdMembers.map(r => r.v));
    document.getElementById('rdList').innerHTML = rdMembers.map(r => {
      const pos = r.v ? 1 + rdMembers.filter(x => x.v > r.v).length : '—';
      return `<li class="rank-item ${r.m.key === current ? 'cur' : ''}" data-k="${esc(r.m.key)}" tabindex="0"><span class="pos">${pos}</span><span><div class="nm">${esc(r.m.nome)}</div><div class="sub">${esc(r.m.porte)}</div></span><span class="val">${fmt(r.v)}</span><span class="rbar"><i style="width:${pct(r.v, rmax)}%;--rc:${RD_COLORS[m.rd]}"></i></span></li>`;
    }).join('');

    recRows = mine.slice().sort((a, b) => b.ymd - a.ymd || a.i - b.i);
    renderRecords();
  }
  document.getElementById('rdList').addEventListener('click', e => { const li = e.target.closest('.rank-item'); if (li) choose(li.dataset.k); });
  document.getElementById('rdList').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = e.target.closest('.rank-item'); if (li) choose(li.dataset.k); } });

  function filteredRecords() {
    const q = norm(document.getElementById('recSearch').value);
    return q ? recRows.filter(r => norm([r.evento, r.categoria, r.modalidade, r.tipo, r.gerencia, r.devolutiva].join(' ')).includes(q)) : recRows;
  }
  function renderRecords() {
    const rows = filteredRecords();
    const t = document.getElementById('recTbl');
    if (!rows.length) {
      t.innerHTML = '<tbody><tr><td class="wrap" style="padding:1.4rem;color:var(--muted)">Nenhum registro para este município no período e filtros selecionados.</td></tr></tbody>';
    } else {
      t.innerHTML = '<thead><tr><th>Data</th><th>Categoria</th><th>Evento</th><th>Modalidade</th><th>Tipo</th><th>Gerência</th><th>Devolutiva</th></tr></thead><tbody>' +
        rows.slice(0, recShown).map(r => `<tr><td>${AT.fmtDate(r.ymd)}</td><td><span class="tag g-${r.grupo}">${esc(r.categoria)}</span></td><td class="wrap">${esc(r.evento || '—')}</td><td>${esc(r.modalidade)}</td><td>${esc(r.tipo)}</td><td>${esc(r.gerencia)}</td><td>${esc(r.devolutiva)}</td></tr>`).join('') + '</tbody>';
    }
    document.getElementById('recHint').textContent = `${Math.min(recShown, rows.length)} de ${rows.length} registros`;
    document.getElementById('recMore').classList.toggle('hidden', rows.length <= recShown);
  }
  document.getElementById('btnMore').addEventListener('click', () => { recShown += 50; renderRecords(); });
  document.getElementById('recSearch').addEventListener('input', () => { recShown = 25; renderRecords(); });

  function update() {
    compute(); syncUrl();
    if (current && MUN[current]) renderDetail(); else renderEmpty();
  }
  update();
  if (!current) input.focus();

  /* ---------- Relatório PDF ---------- */
  const pdfOv = document.getElementById('pdfOverlay');
  const pdfSecoesList = document.getElementById('pdfSecoesList');
  const pdfToggleGraficos = document.getElementById('pdfToggleGraficos');
  const pdfConfirmar = document.getElementById('pdfConfirmar');
  const pdfMsg = document.getElementById('pdfMsg');

  const PDF_SECOES_MUN = [
    { id: 'tabelas', nome: 'Resumo e tabelas de atividades', desc: 'Capa, resumo por categoria e tabelas de registros (padrão)', obrigatoria: true, checked: true },
    { id: 'mensal', nome: 'Evolução mensal no período', desc: 'Barras empilhadas por categoria mês a mês', checked: false },
    { id: 'modalidade', nome: 'Modalidade', desc: 'Proporção presencial no município, SEASS e remoto', checked: false },
    { id: 'tipo', nome: 'Tipo', desc: 'Classificação por abordagem técnica', checked: false },
    { id: 'gerencia', nome: 'Gerência', desc: 'Volume de atendimentos por área responsável', checked: false },
    { id: 'devolutiva', nome: 'Devolutiva', desc: 'Situação de retorno dos apoios realizados', checked: false },
    { id: 'anos', nome: 'Histórico por ano', desc: 'Evolução anual considerando toda a base', checked: false }
  ];

  function descreveFiltros() {
    const subsEvento = AT.SUB_EVENTO || [];
    const subsAtivas = subsEvento.filter(s => !ST.subEventos || ST.subEventos[s] !== false);
    const eventoParcial = ST.groups.evento && subsAtivas.length > 0 && subsAtivas.length < subsEvento.length;

    const cats = [];
    if (ST.groups.individual) cats.push('ATMs Individuais');
    if (ST.groups.roda) cats.push('Rodas de Diálogo');
    if (ST.groups.evento) {
      cats.push(eventoParcial
        ? `MUPS, Oficinas, SICON e Encontros (${subsAtivas.join(', ')})`
        : 'MUPS, Oficinas, SICON e Encontros');
    }
    if (meta.hasOutros && ST.groups.outros) cats.push('Outras categorias');
    const totalCats = GRUPOS.length + (meta.hasOutros ? 1 : 0);
    const catsTxt = (cats.length === totalCats && !eventoParcial)
      ? 'Todas'
      : (cats.length === 0 ? '— (nenhuma selecionada)' : cats.join(', '));

    const mods = MODALIDADES.filter(m => ST.modalidades[m]);
    const modsTxt = mods.length === MODALIDADES.length ? 'Todas' : (mods.length === 0 ? '— (nenhuma selecionada)' : mods.join(', '));

    const periodo = `${AT.fmtDate(ST.from)} a ${AT.fmtDate(ST.to)}`;
    const ger = ST.gerencia || 'Todas';
    const total = current ? sel.filter(r => r.mun === current).length : 0;
    return { periodo, catsTxt, modsTxt, ger, total };
  }

  function atualizarEstadoPdf() {
    const graficos = PDF_SECOES_MUN.filter(s => !s.obrigatoria);
    const todosMarcados = graficos.every(s => s.checked);
    pdfToggleGraficos.textContent = todosMarcados ? 'Desmarcar todos os gráficos' : 'Marcar todos os gráficos';

    const total = current ? sel.filter(r => r.mun === current).length : 0;
    if (!current || !MUN[current]) {
      pdfConfirmar.disabled = true;
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Selecione um município antes de gerar o relatório.';
    } else if (total === 0) {
      pdfConfirmar.disabled = true;
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Nenhum registro corresponde aos filtros atuais. Ajuste os filtros para gerar o relatório.';
    } else {
      pdfConfirmar.disabled = false;
      pdfMsg.style.color = 'var(--muted)';
      const qtdGraf = graficos.filter(s => s.checked).length;
      pdfMsg.textContent = qtdGraf
        ? `O PDF incluirá as tabelas de atividades + ${qtdGraf} ${qtdGraf === 1 ? 'gráfico selecionado' : 'gráficos selecionados'}.`
        : 'O PDF incluirá o resumo e as tabelas de atividades do período.';
    }
  }

  function renderPdfSecoes() {
    pdfSecoesList.innerHTML = PDF_SECOES_MUN.map((s, idx) => `
      <label class="pdf-sec-item ${s.checked ? 'on' : ''}">
        <input type="checkbox" data-idx="${idx}" ${s.checked ? 'checked' : ''} ${s.obrigatoria ? 'disabled' : ''}>
        <span class="pdf-sec-txt">
          <b>${esc(s.nome)}</b>
          <small>${esc(s.desc)}</small>
        </span>
      </label>`).join('');
  }

  pdfSecoesList.addEventListener('change', e => {
    const cb = e.target.closest('input[type="checkbox"]');
    if (!cb || cb.disabled) return;
    const item = PDF_SECOES_MUN[+cb.dataset.idx];
    if (!item) return;
    item.checked = cb.checked;
    cb.closest('.pdf-sec-item').classList.toggle('on', item.checked);
    atualizarEstadoPdf();
  });

  pdfToggleGraficos.addEventListener('click', () => {
    const graficos = PDF_SECOES_MUN.filter(s => !s.obrigatoria);
    const marcar = !graficos.every(s => s.checked);
    graficos.forEach(s => { s.checked = marcar; });
    renderPdfSecoes();
    atualizarEstadoPdf();
  });

  function abrirPdfModal() {
    if (!current || !MUN[current]) return;
    const m = MUN[current];
    const f = descreveFiltros();

    PDF_SECOES_MUN.forEach(s => { s.checked = !!s.obrigatoria; });

    document.getElementById('pdfResumo').innerHTML = `
      <div><span>Município</span><b>${esc(m.nome)}</b></div>
      <div><span>Período</span><b>${f.periodo}</b></div>
      <div><span>Categorias</span><b>${esc(f.catsTxt)}</b></div>
      <div><span>Modalidades</span><b>${esc(f.modsTxt)}</b></div>
      <div><span>Gerência</span><b>${esc(f.ger)}</b></div>
      <div><span>Total de registros</span><b class="total">${fmt(f.total)}</b></div>`;

    renderPdfSecoes();
    atualizarEstadoPdf();
    pdfConfirmar.textContent = 'Confirmar e gerar';
    pdfOv.classList.add('open');
    (pdfConfirmar.disabled ? document.getElementById('pdfClose') : pdfConfirmar).focus();
  }

  const fecharPdf = () => pdfOv.classList.remove('open');
  btnPdfTop.addEventListener('click', abrirPdfModal);
  document.getElementById('pdfClose').addEventListener('click', fecharPdf);
  document.getElementById('pdfCancelar').addEventListener('click', fecharPdf);
  pdfOv.addEventListener('click', e => { if (e.target === pdfOv) fecharPdf(); });

  pdfConfirmar.addEventListener('click', async () => {
    if (!current || !MUN[current]) return;
    const registrosMun = sel.filter(r => r.mun === current);
    if (!registrosMun.length) return;

    const graficosEscolhidos = PDF_SECOES_MUN.filter(s => !s.obrigatoria && s.checked).map(s => s.id);
    const registrosHistorico = AT.filterGroups(recs.filter(r => r.mun === current && ST.modalidades[r.modalidade] === true), ST);

    pdfConfirmar.disabled = true;
    pdfConfirmar.textContent = 'Gerando PDF…';
    try {
      await window.RP.gerarPDF({
        municipio: MUN[current],
        registros: registrosMun,
        registrosHistorico,
        years: meta.years,
        from: ST.from,
        to: ST.to,
        filtros: { grupos: Object.assign({}, ST.groups), subEventos: Object.assign({}, ST.subEventos), modalidades: Object.assign({}, ST.modalidades), gerencia: ST.gerencia },
        graficos: graficosEscolhidos,
        hasOutros: meta.hasOutros
      });
      fecharPdf();
    } catch (e) {
      console.error(e);
      pdfMsg.style.color = 'var(--danger)';
      pdfMsg.textContent = 'Erro ao gerar o PDF: ' + (e && e.message ? e.message : e);
    } finally {
      pdfConfirmar.textContent = 'Confirmar e gerar';
      atualizarEstadoPdf();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (pdfOv.classList.contains('open')) fecharPdf();
      else if (sidebar.isOpen()) sidebar.close();
    }
  });
})();
