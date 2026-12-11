/* ==========================================================
   Relatório PDF Geral (Painel Pernambuco) — RP.gerarPDFGeral(opts)
   ========================================================== */
(function () {
  'use strict';

  const B = window._RP_BASE;
  const {
    R, state, lineH, base, tw,
    hexToRgb, fmtDate, ymdToIso, dataHoraGeracao,
    subEventosAtivos,
    FONT, stripAccents, txt, stripMatrix, registerFonts,
    rect, setText, drawCard, drawTituloBloco, drawBannerGeral, drawRodapeGeral,
    renderChartImage, pluginBarLabels, drawDonutComLegenda
  } = B;

  function drawKpiCardGeral(pdf, x, y, w, h, opts) {
    const C = R.cores;
    pdf.setFillColor.apply(pdf, hexToRgb(C.fundoCard));
    pdf.setDrawColor.apply(pdf, hexToRgb(C.bordaTabela));
    pdf.setLineWidth(0.35);
    pdf.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

    rect(pdf, x, y, w, 2.2, opts.accent || C.verdeAgua);

    setText(pdf, 'bold', 9.5, C.textoSecundario);
    const titleLines = pdf.splitTextToSize(state.fallbackMode ? stripAccents(opts.label) : opts.label, w - 8);
    pdf.text(titleLines, x + 4, y + 8);

    const valY = titleLines.length > 1 ? y + 21 : y + 18.5;
    setText(pdf, 'bold', opts.big ? 23 : 19, C.azulEscuro);
    txt(pdf, String(opts.value), x + 4, valY);

    if (opts.valueSuffix) {
      const vw = pdf.getTextWidth(state.fallbackMode ? stripAccents(String(opts.value)) : String(opts.value));
      setText(pdf, 'normal', 10.5, C.textoSecundario);
      txt(pdf, String(opts.valueSuffix), x + 4 + vw + 1.5, valY);
    }

    let subY = valY + 6.5;
    if (typeof opts.barPct === 'number') {
      const bw = w - 8;
      pdf.setFillColor.apply(pdf, hexToRgb(C.bordaTabela));
      pdf.roundedRect(x + 4, valY + 3.2, bw, 2.4, 1.2, 1.2, 'F');
      if (opts.barPct > 0) {
        pdf.setFillColor.apply(pdf, hexToRgb(C.verdeAgua));
        pdf.roundedRect(x + 4, valY + 3.2, Math.max(2, bw * Math.min(100, opts.barPct) / 100), 2.4, 1.2, 1.2, 'F');
      }
      subY = valY + 10.5;
    }

    if (opts.sub) {
      setText(pdf, 'normal', 8.5, C.textoDescricao);
      const subLines = pdf.splitTextToSize(state.fallbackMode ? stripAccents(String(opts.sub)) : String(opts.sub), w - 8);
      pdf.text(subLines.slice(0, 3), x + 4, subY);
    }
  }

  async function gerarPDFGeral(opts) {
    const AT_REF = window.AT || {};
    const fmt = AT_REF.fmt || (n => (Number(n) || 0).toLocaleString('pt-BR'));
    const fmt1 = AT_REF.fmt1 || (n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    const pct = AT_REF.pct || ((a, b) => (b ? (a / b) * 100 : 0));

    const cfgGeral = R.geral || {};
    const coresGraf = cfgGeral.coresGraficos;
    const secCfg = cfgGeral.secoes;

    const registros = opts.registros || [];
    const municipiosEscopo = opts.municipiosEscopo || AT_REF.MUN_LIST || [];
    const from = opts.from;
    const to = opts.to;
    const filtros = opts.filtros || {};
    const secoes = opts.secoes || ['indicadores'];
    const hasOutros = !!opts.hasOutros;

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
      unit: 'mm',
      format: 'a4',
      orientation: R.layout.orientacao || 'landscape',
      compress: true
    });
    await registerFonts(pdf);
    pdf.setLineHeightFactor(1.255);

    const geradoEm = dataHoraGeracao(new Date());
    pdf.setProperties({
      title: 'Relatório Geral de Apoio Técnico · Pernambuco',
      subject: `Gerado em ${geradoEm}`
    });

    const m = R.layout.margem, F = R.fontes, C = R.cores, L = R.layout, T = R.textos;
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const contentW = pageW - m.left - m.right;
    let pagina = 1;

    /* PÁGINA 1 — CAPA (FILTROS APLICADOS + RESUMO POR CATEGORIA) */
    let y = m.top;
    setText(pdf, 'bold', 25, C.azulEscuro);
    txt(pdf, cfgGeral.titulo || 'APOIO TÉCNICO · PERNAMBUCO', m.left, y + base(25));
    y += lineH(25) + tw(40);

    setText(pdf, 'normal', F.subtituloPrincipal, C.textoSecundario);
    txt(pdf, cfgGeral.subtitulo || 'Relatório Geral de Atendimentos aos Municípios', m.left, y + base(F.subtituloPrincipal));
    if (!(R.formato && R.formato.geradoEmNaCapa === false)) {
      setText(pdf, 'normal', F.geradoEm || 11, C.textoSecundario);
      txt(pdf, `${T.geradoEm || 'Gerado em'} ${geradoEm}`, pageW - m.right, y + base(F.subtituloPrincipal), { align: 'right' });
    }
    y += lineH(F.subtituloPrincipal) + tw(120);
    rect(pdf, m.left, y, contentW, 0.79, C.verdeAgua);
    y += 0.79 + tw(160);

    y = drawTituloBloco(pdf, T.tituloFiltros, y);

    const GR = (AT_REF.GRUPOS || []).concat(hasOutros ? [AT_REF.OUTROS] : []);
    const subInfoGeral = subEventosAtivos(filtros);
    const eventoParcial = !!(filtros.groups && filtros.groups.evento && subInfoGeral.parcial);
    const catsAtivas = GR.filter(g => !filtros.groups || filtros.groups[g.id]);
    let catsLinhas;
    if (catsAtivas.length === GR.length && !eventoParcial) {
      catsLinhas = ['Todas as categorias'];
    } else if (!catsAtivas.length) {
      catsLinhas = ['Nenhuma'];
    } else {
      catsLinhas = [];
      catsAtivas.forEach(g => {
        if (g.id === 'evento' && eventoParcial) {
          catsLinhas.push(g.nome);
          catsLinhas.push(`(${subInfoGeral.ativas.join(', ')})`);
        } else {
          catsLinhas.push(g.nome);
        }
      });
    }

    const todasMods = filtros.todasModalidades || [];
    const modsAtivas = todasMods.filter(mod => filtros.modalidades && filtros.modalidades[mod]);
    const modsLinhas = modsAtivas.length === todasMods.length
      ? ['Todas as modalidades']
      : (modsAtivas.length
          ? modsAtivas.map((mod, idx) => mod + (idx === modsAtivas.length - 1 ? '.' : ';'))
          : [T.nenhumaModalidade]);

    const x0 = m.left + L.recuoTabela;
    const gap = 4.5;
    const wHalf = (contentW - L.recuoTabela * 2 - gap) / 2;
    const nRow1 = Math.max(1, catsLinhas.length);
    const hRow1 = tw(120) * 2 + lineH(F.labelCard) + nRow1 * lineH(F.valorCard);

    drawCard(pdf, x0, y, wHalf, T.labelFiltroPeriodo, [`${fmtDate(from)} a ${fmtDate(to)}`], hRow1);
    drawCard(pdf, x0 + wHalf + gap, y, wHalf, 'Categorias Selecionadas', catsLinhas, hRow1);
    y += hRow1 + 4;

    const wThird = (contentW - L.recuoTabela * 2 - gap * 2) / 3;
    const nRow2 = Math.max(1, modsLinhas.length);
    const hRow2 = tw(120) * 2 + lineH(F.labelCard) + nRow2 * lineH(F.valorCard);

    drawCard(pdf, x0, y, wThird, T.labelFiltroModalidades, modsLinhas, hRow2);
    drawCard(pdf, x0 + wThird + gap, y, wThird, T.labelFiltroGerencia, [filtros.gerencia || T.todasGerencia], hRow2);
    drawCard(pdf, x0 + (wThird + gap) * 2, y, wThird, T.labelPorte, [filtros.porte || 'Todos'], hRow2);
    y += hRow2 + 9;

    y = drawTituloBloco(pdf, T.tituloResumo, y);

    const countByCat = {};
    registros.forEach(r => { countByCat[r.grupo] = (countByCat[r.grupo] || 0) + 1; });

    const linhasResumo = GR.map((g, i) => {
      const ativo = !filtros.groups || filtros.groups[g.id];
      const qtd = ativo ? (countByCat[g.id] || 0) : 0;
      const share = registros.length ? `${fmt1(pct(qtd, registros.length))}%` : '0,0%';
      let nome = g.nome;
      if (!ativo) nome = `${g.nome} (desmarcada no filtro)`;
      else if (g.id === 'evento' && subInfoGeral.parcial) nome = `${g.nome} (${subInfoGeral.ativas.join(', ')})`;
      return {
        nome,
        qtd: fmt(qtd),
        share,
        idxCor: Math.min(i, C.secoes.length - 1)
      };
    });

    const corpoResumo = linhasResumo.map(l => [l.nome, l.qtd, l.share]);
    corpoResumo.push([T.linhaTotalGeral, fmt(registros.length), registros.length ? '100,0%' : '0,0%']);

    const wRes = 155;
    const leftRes = (pageW - wRes) / 2;
    const padCell = { top: tw(85), bottom: tw(85), left: tw(120), right: tw(120) };

    pdf.autoTable({
      startY: y,
      head: stripMatrix([[T.colCategoria, 'Atendimentos', 'Participação']]),
      body: stripMatrix(corpoResumo),
      margin: { left: leftRes, right: leftRes, top: m.top, bottom: m.bottom + 8 },
      tableWidth: wRes,
      theme: 'grid',
      styles: {
        font: FONT(), fontSize: F.tabela, cellPadding: padCell, valign: 'middle',
        textColor: hexToRgb(C.textoPrincipal), lineColor: hexToRgb(C.bordaTabela), lineWidth: 0.18,
        lineHeightFactor: 1.22
      },
      headStyles: { fillColor: hexToRgb(C.azulEscuro), textColor: 255, fontStyle: 'bold', fontSize: F.tabela, minCellHeight: 7.4 },
      bodyStyles: { fontStyle: 'bold', minCellHeight: 8.2 },
      columnStyles: {
        0: { cellWidth: 95 },
        1: { cellWidth: 30, halign: 'right' },
        2: { cellWidth: 30, halign: 'right' }
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index > 0) data.cell.styles.halign = 'right';
        if (data.section !== 'body') return;
        const ultima = data.row.index === corpoResumo.length - 1;
        const item = linhasResumo[data.row.index];
        data.cell.styles.fillColor = ultima
          ? hexToRgb(C.fundoCard)
          : (data.column.index === 0 ? hexToRgb(C.secoesClaras[item.idxCor]) : [255, 255, 255]);
        if (data.column.index === 0 && !ultima) {
          data.cell.styles.textColor = hexToRgb(C.secoes[item.idxCor]);
        }
        if (data.column.index === 1) data.cell.styles.fontSize = F.resumoNumero;
      }
    });

    drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);

    /* PÁGINAS SEGUINTES — UMA PÁGINA INDEPENDENTE POR SEÇÃO */
    let secNum = 0;

    for (const secId of secoes) {
      secNum++;
      pdf.addPage();
      pagina++;

      const info = secCfg[secId];
      let cy = drawBannerGeral(pdf, m.left, m.top, contentW, secNum, info);

      if (secId === 'indicadores') {
        const aggS = AT_REF.aggregate(registros);
        const escopoSet = new Set(municipiosEscopo.map(mun => mun.key));
        const atendidos = Object.keys(aggS.mun).filter(k => escopoSet.has(k)).length;
        const totalMun = municipiosEscopo.length;
        const cobPct = pct(atendidos, totalMun);
        const mediaMun = totalMun ? registros.length / totalMun : 0;
        const naoMun = registros.filter(r => !r.mun).length;
        const ultimo = registros.reduce((mx, r) => (r.ymd > mx ? r.ymd : mx), 0);

        const counts = {};
        const sub = {};
        registros.forEach(r => {
          counts[r.grupo] = (counts[r.grupo] || 0) + 1;
          const s = (sub[r.grupo] = sub[r.grupo] || {});
          const key = r.grupo === 'evento' ? (r.sub || 'Outros eventos') : r.modalidade;
          s[key] = (s[key] || 0) + 1;
        });

        const porteObs = filtros.porte ? ` (${filtros.porte})` : '';
        setText(pdf, 'normal', 10.5, C.textoDescricao);
        txt(
          pdf,
          `Recorte avaliado: ${fmtDate(from)} a ${fmtDate(to)}${porteObs}  |  Total de registros filtrados: ${fmt(registros.length)}`,
          m.left,
          cy + 3.5
        );
        cy += 9;

        const cardGap = 4.5;
        const cardW = (contentW - cardGap * 3) / 4;
        const cardH = 44;

        drawKpiCardGeral(pdf, m.left, cy, cardW, cardH, {
          label: 'Total de apoios técnicos',
          value: fmt(registros.length),
          big: true,
          accent: C.verdeAgua,
          sub: `${fmtDate(from)} a ${fmtDate(to)}${filtros.porte ? ' · ' + filtros.porte : ''}` +
               (naoMun ? `\n${fmt(naoMun)} sem município identificado` : '')
        });

        drawKpiCardGeral(pdf, m.left + (cardW + cardGap), cy, cardW, cardH, {
          label: 'Municípios atendidos',
          value: fmt(atendidos),
          valueSuffix: `de ${totalMun}`,
          accent: C.azulEscuro,
          barPct: cobPct,
          sub: `${fmt1(cobPct)}% de cobertura${porteObs}`
        });

        drawKpiCardGeral(pdf, m.left + (cardW + cardGap) * 2, cy, cardW, cardH, {
          label: 'Média por município',
          value: fmt1(mediaMun),
          accent: C.azulEscuro,
          sub: `considerando os ${totalMun} municípios${porteObs}`
        });

        drawKpiCardGeral(pdf, m.left + (cardW + cardGap) * 3, cy, cardW, cardH, {
          label: 'Municípios sem atendimento',
          value: fmt(totalMun - atendidos),
          accent: '#64748b',
          sub: `sem registros no recorte${porteObs}`
        });

        cy += cardH + 6;

        const resumoSub = gId => {
          const lim = gId === 'evento' ? 4 : 3;
          const entries = Object.entries(sub[gId] || {}).sort((a, b) => b[1] - a[1]).slice(0, lim);
          return entries.length ? entries.map(([k, v]) => `${k}: ${fmt(v)}`).join(' · ') : 'Sem registros no recorte';
        };

        const cardsLinha2 = [
          {
            label: 'ATMs individuais',
            value: fmt(counts.individual || 0),
            accent: coresGraf.categorias.individual,
            sub: resumoSub('individual')
          },
          {
            label: 'Rodas de Diálogo',
            value: fmt(counts.roda || 0),
            accent: coresGraf.categorias.roda,
            sub: resumoSub('roda')
          },
          {
            label: 'MUPS, Oficinas, SICON e Encontros',
            value: fmt(counts.evento || 0),
            accent: coresGraf.categorias.evento,
            sub: resumoSub('evento')
          },
          {
            label: 'Última atividade no período',
            value: fmtDate(ultimo),
            accent: C.verdeAgua,
            sub: 'data mais recente dos registros filtrados'
          }
        ];

        cardsLinha2.forEach((c, idx) => {
          drawKpiCardGeral(pdf, m.left + (cardW + cardGap) * idx, cy, cardW, cardH, c);
        });

        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      if (secId === 'mensal') {
        const months = AT_REF.monthsBetween(from, to);
        const lista = GR.filter(g => (!filtros.groups || filtros.groups[g.id]) && registros.some(r => r.grupo === g.id));
        const idxMap = {};
        months.forEach((mo, i) => { idxMap[mo] = i; });
        const dados = {};
        lista.forEach(g => { dados[g.id] = months.map(() => 0); });
        registros.forEach(r => {
          if (r.ym in idxMap && dados[r.grupo]) dados[r.grupo][idxMap[r.ym]]++;
        });

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total no período: ${fmt(registros.length)} atendimentos  |  Meses analisados: ${months.length}`, m.left, cy + 3.5);
        cy += 8;

        const chartH = pageH - cy - 22;
        const img = renderChartImage(contentW, chartH, scale => ({
          type: 'bar',
          data: {
            labels: months.map(AT_REF.ymLabel),
            datasets: lista.map(g => ({
              label: (g.id === 'evento' && eventoParcial) ? `${g.nome} (${subInfoGeral.ativas.join(', ')})` : g.nome,
              data: dados[g.id],
              backgroundColor: coresGraf.categorias[g.id] || '#1b2a4a',
              borderRadius: 2 * scale,
              maxBarThickness: 36 * scale
            }))
          },
          options: {
            layout: { padding: { top: 22 * scale, left: 6 * scale, right: 6 * scale, bottom: 4 * scale } },
            scales: {
              x: {
                stacked: true,
                grid: { display: false },
                ticks: {
                  color: coresGraf.textoEscuro,
                  font: { size: 11 * scale, weight: '600' },
                  maxRotation: 0,
                  autoSkip: true,
                  maxTicksLimit: 18
                }
              },
              y: {
                stacked: true,
                beginAtZero: true,
                grid: { color: coresGraf.gradeSuave, lineWidth: 1 * scale },
                ticks: {
                  color: coresGraf.textoEscuro,
                  font: { size: 11 * scale }
                }
              }
            },
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: coresGraf.textoEscuro,
                  usePointStyle: true,
                  boxWidth: 10 * scale,
                  padding: 16 * scale,
                  font: { size: 12 * scale, weight: '600' }
                }
              }
            }
          },
          plugins: [pluginBarLabels(scale, coresGraf, { stacked: true })]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, contentW, chartH, undefined, 'MEDIUM');
        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      if (secId === 'modalidade' || secId === 'tipo') {
        const entries = AT_REF.countBy(registros, secId);
        drawDonutComLegenda(pdf, { entries, coresGraf, m, cy, pageH, contentW });
        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      if (secId === 'gerencia') {
        const entries = AT_REF.countBy(registros, 'gerencia');
        const total = registros.length;

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total: ${fmt(total)} atendimentos  |  Gerências com registro: ${entries.length}`, m.left, cy + 3.5);
        cy += 8;

        const chartH = pageH - cy - 22;
        const img = renderChartImage(contentW, chartH, scale => ({
          type: 'bar',
          data: {
            labels: entries.map(e => e[0]),
            datasets: [{
              data: entries.map(e => e[1]),
              backgroundColor: '#1b2a4a',
              borderRadius: 3 * scale,
              maxBarThickness: 48 * scale
            }]
          },
          options: {
            layout: { padding: { top: 24 * scale, left: 6 * scale, right: 6 * scale, bottom: 4 * scale } },
            scales: {
              y: {
                beginAtZero: true,
                grid: { color: coresGraf.gradeSuave, lineWidth: 1 * scale },
                ticks: { color: coresGraf.textoEscuro, font: { size: 11 * scale } }
              },
              x: {
                grid: { display: false },
                ticks: { color: coresGraf.textoEscuro, font: { size: 11 * scale, weight: '600' }, autoSkip: false, maxRotation: 0 }
              }
            },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginBarLabels(scale, coresGraf, { total })]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, contentW, chartH, undefined, 'MEDIUM');
        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      if (secId === 'porte') {
        const entries = (AT_REF.PORTES || []).map(p => [p, registros.filter(r => r.porte === p).length]);
        const total = registros.length;

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total: ${fmt(total)} atendimentos distribuídos pelos portes municipais`, m.left, cy + 3.5);
        cy += 8;

        const chartH = pageH - cy - 22;
        const img = renderChartImage(contentW, chartH, scale => ({
          type: 'bar',
          data: {
            labels: entries.map(e => e[0]),
            datasets: [{
              data: entries.map(e => e[1]),
              backgroundColor: '#0d9488',
              borderRadius: 3 * scale,
              maxBarThickness: 28 * scale
            }]
          },
          options: {
            indexAxis: 'y',
            layout: { padding: { right: 85 * scale, left: 6 * scale, top: 6 * scale, bottom: 6 * scale } },
            scales: {
              x: {
                beginAtZero: true,
                grid: { color: coresGraf.gradeSuave, lineWidth: 1 * scale },
                ticks: { color: coresGraf.textoEscuro, font: { size: 11 * scale } }
              },
              y: {
                grid: { display: false },
                ticks: { color: coresGraf.textoEscuro, font: { size: 12 * scale, weight: '600' }, autoSkip: false }
              }
            },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginBarLabels(scale, coresGraf, { total, showPct: true })]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, contentW, chartH, undefined, 'MEDIUM');
        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      if (secId === 'rd') {
        const aggS = AT_REF.aggregate(registros);
        const entries = (AT_REF.RD_LIST || []).map(r => [
          r.replace(/^RD\s+0?(\d+)\s*-\s*/, 'RD $1 · '),
          (aggS.rd[r] || {}).total || 0,
          (AT_REF.RD_COLORS && AT_REF.RD_COLORS[r]) || '#1b2a4a'
        ]);
        const total = registros.length;

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total: ${fmt(total)} atendimentos nas 12 Regiões de Desenvolvimento`, m.left, cy + 3.5);
        cy += 8;

        const chartH = pageH - cy - 22;
        const img = renderChartImage(contentW, chartH, scale => ({
          type: 'bar',
          data: {
            labels: entries.map(e => e[0]),
            datasets: [{
              data: entries.map(e => e[1]),
              backgroundColor: entries.map(e => e[2]),
              borderRadius: 3 * scale,
              maxBarThickness: 18 * scale
            }]
          },
          options: {
            indexAxis: 'y',
            layout: { padding: { right: 80 * scale, left: 6 * scale, top: 4 * scale, bottom: 4 * scale } },
            scales: {
              x: {
                beginAtZero: true,
                grid: { color: coresGraf.gradeSuave, lineWidth: 1 * scale },
                ticks: { color: coresGraf.textoEscuro, font: { size: 10.5 * scale } }
              },
              y: {
                grid: { display: false },
                ticks: { color: coresGraf.textoEscuro, font: { size: 11 * scale, weight: '600' }, autoSkip: false }
              }
            },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginBarLabels(scale, coresGraf, { total, showPct: true })]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, contentW, chartH, undefined, 'MEDIUM');
        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
      }
    }

    const nomeArquivo = `Pernambuco_Apoios_Tecnicos_Geral_${ymdToIso(from)}_${ymdToIso(to)}.pdf`;
    pdf.save(nomeArquivo);
    return nomeArquivo;
  }

  window.RP = window.RP || {};
  window.RP.gerarPDFGeral = gerarPDFGeral;
})();
