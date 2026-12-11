/* ==========================================================
   Componente compartilhado: Cronologia de Atividades / Tabela
   Reutilizado no Painel Geral (visão estadual) e na Página do Município.
   ========================================================== */
(function () {
  'use strict';

  const { esc, fmt, norm, GRUPOS, OUTROS, GRUPO_BY_ID, MUN, ymdOf } = AT;
  const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function cleanVal(v) {
    if (v == null) return '';
    const s = String(v).trim();
    if (!s || s === 'Não informado' || s === '—') return '';
    return s;
  }

  function todayAndYesterday() {
    const now = new Date();
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return {
      today: ymdOf(now.getFullYear(), now.getMonth() + 1, now.getDate()),
      yesterday: ymdOf(yest.getFullYear(), yest.getMonth() + 1, yest.getDate())
    };
  }

  function formatDateHeading(ymd) {
    if (!ymd) return 'Data não informada';
    const y = Math.floor(ymd / 10000);
    const m = Math.floor(ymd / 100) % 100;
    const d = ymd % 100;
    return `${d} de ${MESES_CURTO[m - 1] || ''} de ${y}`;
  }

  function catLabelOf(r) {
    if (r.sub && r.sub !== 'Outros eventos') return r.sub;
    const cat = cleanVal(r.categoria);
    if (cat) return cat;
    const g = GRUPO_BY_ID[r.grupo];
    return g ? g.curto : '';
  }

  function collectiveTitleOf(r) {
    const ev = cleanVal(r.evento);
    if (ev) return ev;
    if (r.sub && r.sub !== 'Outros eventos') return r.sub;
    const cat = cleanVal(r.categoria);
    if (cat) return cat;
    const g = GRUPO_BY_ID[r.grupo];
    return g ? g.nome : 'Atividade';
  }

  function uniqueMetaList(records, field) {
    const seen = new Set();
    const out = [];
    records.forEach(r => {
      const v = cleanVal(r[field]);
      if (!v) return;
      const k = norm(v);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(v);
      }
    });
    return out.join(', ');
  }

  function buildMetaItems(records, extraItems) {
    const items = [];
    const pushIf = (label, val) => {
      const v = cleanVal(val);
      if (v) items.push({ label, value: v });
    };
    if (extraItems) extraItems.forEach(it => pushIf(it.label, it.value));
    pushIf('Modalidade', uniqueMetaList(records, 'modalidade'));
    pushIf('Tipo', uniqueMetaList(records, 'tipo'));
    pushIf('Devolutiva', uniqueMetaList(records, 'devolutiva'));
    pushIf('Avaliação', uniqueMetaList(records, 'avaliacao'));
    pushIf('Situação', uniqueMetaList(records, 'situacao'));
    return items;
  }

  function buildStateCard(records, munUrl) {
    const rep = records[0];
    const gInfo = GRUPO_BY_ID[rep.grupo] || OUTROS;

    if (rep.grupo === 'individual') {
      const munNome = cleanVal(rep.nome) || cleanVal(rep.munRaw) || 'Município não identificado';
      const ger = cleanVal(rep.gerencia);
      const subParts = ['ATM Individual'];
      if (ger) subParts.push(ger);
      const recognized = !!(rep.mun && MUN[rep.mun]);
      const extra = [{ label: 'Região', value: rep.rd }];
      const ev = cleanVal(rep.evento);
      if (ev && norm(ev) !== 'atm individual' && norm(ev) !== 'atm individualizado' && norm(ev) !== 'apoio tecnico individual') {
        extra.unshift({ label: 'Evento', value: ev });
      }
      return {
        grupo: rep.grupo,
        cor: gInfo.cor,
        title: munNome,
        subtitle: subParts.join(' · '),
        badge: '',
        meta: buildMetaItems(records, extra),
        muns: [],
        singleMunLink: (recognized && munUrl) ? { url: munUrl(rep.mun), label: `Abrir página de ${MUN[rep.mun].nome}` } : null
      };
    }

    // Coletivo / eventos: consolida participantes distintos
    const munMap = new Map();
    records.forEach(r => {
      const recognized = !!(r.mun && MUN[r.mun]);
      const nome = recognized ? MUN[r.mun].nome : cleanVal(r.munRaw || r.nome);
      if (!nome) return;
      const key = recognized ? r.mun : ('raw:' + norm(nome));
      if (!munMap.has(key)) {
        munMap.set(key, { key: recognized ? r.mun : null, nome, rd: r.rd, recognized });
      }
    });
    const muns = [...munMap.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const title = collectiveTitleOf(rep);
    const catLabel = catLabelOf(rep);
    const ger = cleanVal(rep.gerencia);

    const subParts = [];
    if (muns.length === 1) subParts.push(muns[0].nome);
    if (catLabel && norm(catLabel) !== norm(title)) subParts.push(catLabel);
    if (ger) subParts.push(ger);

    const extra = [];
    if (muns.length === 1 && muns[0].rd) extra.push({ label: 'Região', value: muns[0].rd });

    return {
      grupo: rep.grupo,
      cor: gInfo.cor,
      title,
      subtitle: subParts.join(' · '),
      badge: muns.length >= 2 ? `${fmt(muns.length)} municípios participantes` : '',
      meta: buildMetaItems(records, extra),
      muns: muns.length >= 2 ? muns : [],
      singleMunLink: (muns.length === 1 && muns[0].recognized && munUrl)
        ? { url: munUrl(muns[0].key), label: `Abrir página de ${muns[0].nome}` }
        : null
    };
  }

  function buildMunicipalityCard(r) {
    const gInfo = GRUPO_BY_ID[r.grupo] || OUTROS;

    if (r.grupo === 'individual') {
      const ger = cleanVal(r.gerencia);
      const mod = cleanVal(r.modalidade);
      const subParts = [];
      if (ger) subParts.push(ger);
      if (mod) subParts.push(mod);
      const extra = [];
      const ev = cleanVal(r.evento);
      if (ev && norm(ev) !== 'atm individual' && norm(ev) !== 'atm individualizado' && norm(ev) !== 'apoio tecnico individual') {
        extra.push({ label: 'Evento', value: ev });
      }
      return {
        grupo: r.grupo,
        cor: gInfo.cor,
        title: 'ATM Individual',
        subtitle: subParts.join(' · '),
        badge: '',
        meta: buildMetaItems([r], extra),
        muns: [],
        singleMunLink: null
      };
    }

    const title = collectiveTitleOf(r);
    const catLabel = catLabelOf(r);
    const ger = cleanVal(r.gerencia);
    const subParts = [];
    if (catLabel && norm(catLabel) !== norm(title)) subParts.push(catLabel);
    if (ger) subParts.push(ger);

    const extra = [];
    const ev = cleanVal(r.evento);
    if (ev && norm(ev) !== norm(title)) extra.push({ label: 'Evento', value: ev });

    return {
      grupo: r.grupo,
      cor: gInfo.cor,
      title,
      subtitle: subParts.join(' · '),
      badge: '',
      meta: buildMetaItems([r], extra),
      muns: [],
      singleMunLink: null
    };
  }

  function groupRecordsByDay(records, mode, munUrl) {
    const sorted = records.slice().sort((a, b) => (b.ymd || 0) - (a.ymd || 0) || a.i - b.i);
    const dayMap = new Map();
    sorted.forEach(r => {
      const ymd = r.ymd || 0;
      if (!dayMap.has(ymd)) dayMap.set(ymd, []);
      dayMap.get(ymd).push(r);
    });

    const days = [];
    dayMap.forEach((dayRecs, ymd) => {
      let cards;
      if (mode === 'state') {
        const buckets = [];
        const collectiveMap = new Map();
        dayRecs.forEach(r => {
          if (r.grupo === 'individual') {
            buckets.push([r]);
          } else {
            const key = [r.grupo, norm(r.categoria), norm(r.sub || ''), norm(r.evento || ''), norm(r.gerencia)].join('||');
            if (!collectiveMap.has(key)) {
              const arr = [];
              collectiveMap.set(key, arr);
              buckets.push(arr);
            }
            collectiveMap.get(key).push(r);
          }
        });
        cards = buckets.map(recs => buildStateCard(recs, munUrl));
      } else {
        cards = dayRecs.map(buildMunicipalityCard);
      }
      days.push({ ymd, cards });
    });
    return days;
  }

  function renderMunPills(muns, query, munUrl) {
    const q = norm(query);
    const filtered = q ? muns.filter(m => norm(m.nome).includes(q)) : muns;
    if (!filtered.length) {
      return '<span class="tl-mun-empty">Nenhum município corresponde à busca.</span>';
    }
    return filtered.map(m => (
      m.recognized && munUrl
        ? `<a class="tl-mun-pill" href="${esc(munUrl(m.key))}">${esc(m.nome)}</a>`
        : `<span class="tl-mun-pill plain">${esc(m.nome)}</span>`
    )).join('');
  }

  function createController(opts) {
    const {
      mode,              // 'state' | 'municipality'
      segEl,
      searchEl,
      hintEl,
      timelineWrapEl,
      timelineScrollEl,
      timelineFootEl,
      tableWrapEl,
      tableEl,
      moreWrapEl,
      moreBtnEl,
      munUrl,
      hasOutros = false,
      pageDays = 15,
      tablePageSize = mode === 'municipality' ? 25 : 50,
      tableStep = 50,
      emptyText = 'Nenhum registro corresponde aos filtros selecionados.'
    } = opts;

    let viewMode = 'timeline'; // padrão: Cronologia
    let allRecords = [];
    let daysShown = pageDays;
    let rowsShown = tablePageSize;

    function getFilteredRecords() {
      const q = norm(searchEl ? searchEl.value : '');
      const sorted = allRecords.slice().sort((a, b) => (b.ymd || 0) - (a.ymd || 0) || a.i - b.i);
      if (!q) return sorted;
      return sorted.filter(r => {
        const fields = mode === 'state'
          ? [r.nome, r.munRaw, r.rd, r.evento, r.categoria, r.sub, r.modalidade, r.tipo, r.gerencia, r.devolutiva]
          : [r.evento, r.categoria, r.sub, r.modalidade, r.tipo, r.gerencia, r.devolutiva];
        return norm(fields.join(' ')).includes(q);
      });
    }

    function renderFooterLegend() {
      if (!timelineFootEl) return;
      const cats = GRUPOS.concat(hasOutros ? [OUTROS] : []);
      timelineFootEl.innerHTML =
        `<div class="tl-legend">${cats.map(g => `<span class="tl-legend-item"><i style="background:${g.cor}"></i>${esc(g.curto || g.nome)}</span>`).join('')}</div>` +
        `<span class="tl-foot-tip">Clique em qualquer card para ver detalhes</span>`;
    }

    function renderTimeline(filtered) {
      const days = groupRecordsByDay(filtered, mode, munUrl);
      const totalCards = days.reduce((s, d) => s + d.cards.length, 0);

      if (hintEl) {
        if (mode === 'state') {
          hintEl.textContent = `${fmt(totalCards)} ${totalCards === 1 ? 'atividade' : 'atividades'} · ${fmt(filtered.length)} ${filtered.length === 1 ? 'registro' : 'registros'}`;
        } else {
          hintEl.textContent = `${fmt(filtered.length)} ${filtered.length === 1 ? 'registro' : 'registros'} em ${fmt(days.length)} ${days.length === 1 ? 'dia' : 'dias'}`;
        }
      }

      if (!days.length) {
        timelineScrollEl.innerHTML = `<div class="tl-empty">${esc(emptyText)}</div>`;
        renderFooterLegend();
        return;
      }

      const { today, yesterday } = todayAndYesterday();
      const visibleDays = days.slice(0, daysShown);

      timelineScrollEl.innerHTML = visibleDays.map((day, dIdx) => {
        const rel = day.ymd === today ? 'Hoje' : (day.ymd === yesterday ? 'Ontem' : '');
        const qtd = day.cards.length;
        const cardsHtml = day.cards.map((c, cIdx) => {
          const cardId = `tl_${dIdx}_${cIdx}`;
          const metaHtml = c.meta.length
            ? `<div class="tl-meta-grid">${c.meta.map(it => `<div class="tl-meta-item"><label>${esc(it.label)}</label><span>${esc(it.value)}</span></div>`).join('')}</div>`
            : '';
          const munsHtml = c.muns.length
            ? `<div class="tl-mun-box" data-card-muns>
                <div class="tl-mun-bar">
                  <span class="tl-mun-label">Municípios participantes (${fmt(c.muns.length)})</span>
                  ${c.muns.length > 12 ? '<input class="search-input tl-mun-search" type="search" placeholder="Buscar município…" aria-label="Buscar município participante">' : ''}
                </div>
                <div class="tl-mun-pills">${renderMunPills(c.muns, '', munUrl)}</div>
              </div>`
            : '';
          const linkHtml = c.singleMunLink
            ? `<div class="tl-drawer-actions"><a class="tl-mun-link" href="${esc(c.singleMunLink.url)}">${esc(c.singleMunLink.label)} →</a></div>`
            : '';
          const fallbackMeta = (!metaHtml && !munsHtml && !linkHtml)
            ? '<div class="tl-meta-empty">Sem detalhes adicionais para este registro.</div>'
            : '';

          return `<article class="tl-card" data-day="${dIdx}" data-card="${cIdx}" style="--cat-color:${c.cor}">
            <button type="button" class="tl-card-head" aria-expanded="false" aria-controls="${cardId}">
              <span class="tl-card-main">
                <div class="tl-card-title">${esc(c.title)}</div>
                ${c.subtitle ? `<div class="tl-card-sub">${esc(c.subtitle)}</div>` : ''}
              </span>
              <span class="tl-card-right">
                ${c.badge ? `<span class="tl-count-pill">${esc(c.badge)}</span>` : ''}
                <span class="tl-chev" aria-hidden="true">▾</span>
              </span>
            </button>
            <div class="tl-drawer" id="${cardId}" hidden>
              ${metaHtml}${munsHtml}${linkHtml}${fallbackMeta}
            </div>
          </article>`;
        }).join('');

        return `<div class="tl-day">
          <span class="tl-day-dot" aria-hidden="true"></span>
          <div class="tl-day-head">
            <span class="tl-day-date">${esc(formatDateHeading(day.ymd))}</span>
            ${rel ? `<span class="tl-day-rel">· ${esc(rel)}</span>` : ''}
            <span class="tl-day-count">(${fmt(qtd)} ${qtd === 1 ? 'atividade' : 'atividades'})</span>
          </div>
          <div class="tl-cards">${cardsHtml}</div>
        </div>`;
      }).join('') + (days.length > daysShown
        ? `<div class="tl-more-wrap"><button class="btn" type="button" data-tl-more>Mostrar mais dias (${fmt(days.length - daysShown)} restantes)</button></div>`
        : '');

      // Guarda referência dos municípios de cada card para busca interna sem re-renderizar a lista inteira
      timelineScrollEl._visibleDays = visibleDays;
      renderFooterLegend();
    }

    function renderTable(filtered) {
      if (mode === 'state') {
        if (hintEl) {
          hintEl.textContent = `${fmt(Math.min(rowsShown, filtered.length))} de ${fmt(filtered.length)} registros`;
        }
        if (!filtered.length) {
          tableEl.innerHTML = `<tbody><tr><td class="wrap" style="padding:1.4rem;color:var(--muted)">${esc(emptyText)}</td></tr></tbody>`;
        } else {
          tableEl.innerHTML = '<thead><tr><th>Data</th><th>Município</th><th>Categoria</th><th>Evento</th><th>Gerência</th><th>Modalidade</th><th>Devolutiva</th></tr></thead><tbody>' +
            filtered.slice(0, rowsShown).map(r => {
              const recognized = !!(r.mun && MUN[r.mun]);
              const munNome = recognized ? MUN[r.mun].nome : (cleanVal(r.munRaw || r.nome) || '—');
              const munCell = (recognized && munUrl)
                ? `<a href="${esc(munUrl(r.mun))}">${esc(munNome)}</a>`
                : esc(munNome);
              return `<tr><td>${AT.fmtDate(r.ymd)}</td><td>${munCell}</td><td><span class="tag g-${r.grupo}">${esc(r.categoria)}</span></td><td class="wrap">${esc(r.evento || '—')}</td><td>${esc(r.gerencia)}</td><td>${esc(r.modalidade)}</td><td>${esc(r.devolutiva)}</td></tr>`;
            }).join('') + '</tbody>';
        }
      } else {
        if (hintEl) {
          hintEl.textContent = `${fmt(Math.min(rowsShown, filtered.length))} de ${fmt(filtered.length)} registros`;
        }
        if (!filtered.length) {
          tableEl.innerHTML = `<tbody><tr><td class="wrap" style="padding:1.4rem;color:var(--muted)">${esc(emptyText)}</td></tr></tbody>`;
        } else {
          tableEl.innerHTML = '<thead><tr><th>Data</th><th>Categoria</th><th>Evento</th><th>Modalidade</th><th>Tipo</th><th>Gerência</th><th>Devolutiva</th></tr></thead><tbody>' +
            filtered.slice(0, rowsShown).map(r => `<tr><td>${AT.fmtDate(r.ymd)}</td><td><span class="tag g-${r.grupo}">${esc(r.categoria)}</span></td><td class="wrap">${esc(r.evento || '—')}</td><td>${esc(r.modalidade)}</td><td>${esc(r.tipo)}</td><td>${esc(r.gerencia)}</td><td>${esc(r.devolutiva)}</td></tr>`).join('') + '</tbody>';
        }
      }
      if (moreWrapEl) moreWrapEl.classList.toggle('hidden', filtered.length <= rowsShown);
    }

    function render() {
      const filtered = getFilteredRecords();
      if (viewMode === 'timeline') {
        timelineWrapEl.classList.remove('hidden');
        tableWrapEl.classList.add('hidden');
        renderTimeline(filtered);
      } else {
        timelineWrapEl.classList.add('hidden');
        tableWrapEl.classList.remove('hidden');
        renderTable(filtered);
      }
    }

    // Toggle Cronologia | Tabela
    if (segEl) {
      segEl.addEventListener('click', e => {
        const b = e.target.closest('button[data-mode]');
        if (!b || b.dataset.mode === viewMode) return;
        viewMode = b.dataset.mode;
        segEl.querySelectorAll('button[data-mode]').forEach(x => {
          const active = x === b;
          x.classList.toggle('active', active);
          x.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        render();
      });
    }

    // Busca local (compartilhada entre Cronologia e Tabela)
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        daysShown = pageDays;
        rowsShown = tablePageSize;
        render();
      });
    }

    // Abertura/fechamento de gavetas + carregar mais dias na Cronologia
    timelineScrollEl.addEventListener('click', e => {
      const moreBtn = e.target.closest('button[data-tl-more]');
      if (moreBtn) {
        daysShown += pageDays;
        render();
        return;
      }

      const headBtn = e.target.closest('.tl-card-head');
      if (!headBtn) return;
      const card = headBtn.closest('.tl-card');
      const drawer = card && card.querySelector('.tl-drawer');
      if (!card || !drawer) return;

      const nextOpen = !card.classList.contains('open');
      card.classList.toggle('open', nextOpen);
      headBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      drawer.hidden = !nextOpen;
    });

    // Busca interna de municípios dentro da gaveta (> 12 participantes) sem perder o foco
    timelineScrollEl.addEventListener('input', e => {
      const inp = e.target.closest('.tl-mun-search');
      if (!inp) return;
      const card = inp.closest('.tl-card');
      const pillsEl = card && card.querySelector('.tl-mun-pills');
      const days = timelineScrollEl._visibleDays || [];
      if (!card || !pillsEl) return;
      const day = days[+card.dataset.day];
      const item = day && day.cards[+card.dataset.card];
      if (!item) return;
      pillsEl.innerHTML = renderMunPills(item.muns, inp.value, munUrl);
    });

    // Botão "Mostrar mais" na Tabela
    if (moreBtnEl) {
      moreBtnEl.addEventListener('click', () => {
        rowsShown += tableStep;
        render();
      });
    }

    return {
      setRecords(records) {
        allRecords = Array.isArray(records) ? records : [];
        daysShown = pageDays;
        rowsShown = tablePageSize;
        render();
      },
      render
    };
  }

  window.ATCronologia = { createController };
})();
