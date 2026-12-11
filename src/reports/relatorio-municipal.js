/* ==========================================================
   Relatório PDF Municipal — RP.gerarPDF(opts)
   ========================================================== */
(function () {
  'use strict';

  const B = window._RP_BASE;
  const {
    R, state, lineH, base, tw,
    hexToRgb, fmtDate, anoLabel, dataHoraGeracao, titleCase,
    SUB_EVENTO_LABEL, subEventosAtivos,
    FONT, txt, stripMatrix, registerFonts,
    rect, setText, drawCard, drawTituloBloco, drawBannerGeral,
    renderChartImage, pluginBarLabels, drawDonutComLegenda
  } = B;

  function drawCapa(pdf, o) {
    const { municipio, from, to, registros, contagem, hasOutros, filtros } = o;
    const m = R.layout.margem, F = R.fontes, C = R.cores, L = R.layout;
    const pageW = pdf.internal.pageSize.getWidth();
    const contentW = pageW - m.left - m.right;
    let y = m.top;

    setText(pdf, 'bold', F.tituloPrincipal, C.azulEscuro);
    txt(pdf, municipio.nome.toUpperCase(), m.left, y + base(F.tituloPrincipal));
    y += lineH(F.tituloPrincipal) + tw(40);

    setText(pdf, 'normal', F.subtituloPrincipal, C.textoSecundario);
    txt(pdf, R.textos.subtituloPrincipal, m.left, y + base(F.subtituloPrincipal));
    if (o.geradoEm && !(R.formato && R.formato.geradoEmNaCapa === false)) {
      setText(pdf, 'normal', F.geradoEm || 11, C.textoSecundario);
      txt(pdf, `${R.textos.geradoEm || 'Gerado em'} ${o.geradoEm}`, pageW - m.right, y + base(F.subtituloPrincipal), { align: 'right' });
    }
    y += lineH(F.subtituloPrincipal) + tw(120);
    rect(pdf, m.left, y, contentW, 0.79, C.verdeAgua);
    y += 0.79 + tw(160);

    const x0 = m.left + L.recuoTabela + 0.4;
    drawCard(pdf, x0, y, L.larguraCard, R.textos.labelRD, [municipio.rd || '—']);
    const hCards = drawCard(pdf, x0 + L.larguraCard, y, L.larguraCard, R.textos.labelPorte, [municipio.porte || '—']);
    y += hCards + 14.0;

    y = drawTituloBloco(pdf, R.textos.tituloFiltros, y);
    const periodo = [fmtDate(from), 'a', fmtDate(to)];
    const modsObj = (filtros && filtros.modalidades) || {};
    const mods = Object.keys(modsObj).filter(k => modsObj[k]);
    const modsLinhas = mods.length
      ? mods.map((k, i) => k + (i === mods.length - 1 ? '.' : ';'))
      : [R.textos.nenhumaModalidade];
    const ger = (filtros && filtros.gerencia) ? [filtros.gerencia] : [R.textos.todasGerencia];

    const nLinhas = Math.max(periodo.length, modsLinhas.length, ger.length);
    const hFiltros = tw(120) * 2 + lineH(F.labelCard) + nLinhas * lineH(F.valorCard);
    drawCard(pdf, x0, y, L.larguraCard, R.textos.labelFiltroPeriodo, periodo, hFiltros);
    drawCard(pdf, x0 + L.larguraCard, y, L.larguraCard, R.textos.labelFiltroModalidades, modsLinhas, hFiltros);
    drawCard(pdf, x0 + L.larguraCard * 2, y, L.larguraCard, R.textos.labelFiltroGerencia, ger, hFiltros);
    y += hFiltros + 14.15;

    y = drawTituloBloco(pdf, R.textos.tituloResumo, y);

    const subInfo = subEventosAtivos(filtros);
    const eventoAtivo = !(filtros && filtros.grupos && filtros.grupos.evento === false);
    const nomeSecao3 = (eventoAtivo && subInfo.parcial)
      ? `${R.textos.secao3.tituloCurto} (${subInfo.ativas.join(', ')})`
      : R.textos.secao3.tituloCurto;

    const linhas = [
      { nome: R.textos.secao1.tituloCurto, n: contagem.individual || 0, i: 0 },
      { nome: R.textos.secao2.tituloCurto, n: contagem.roda || 0, i: 1 },
      { nome: nomeSecao3, n: contagem.evento || 0, i: 2 }
    ];
    if (hasOutros && (contagem.outros || 0) > 0) {
      linhas.push({ nome: R.textos.secao4.tituloCurto, n: contagem.outros, i: 3 });
    }
    const corpo = linhas.map(l => [l.nome, String(l.n)]);
    corpo.push([R.textos.linhaTotalGeral, String(registros.length)]);

    const wRes = L.larguraResumo[0] + L.larguraResumo[1];
    const left = (pageW - wRes) / 2;
    const pad = { top: tw(90), bottom: tw(90), left: tw(120), right: tw(120) };

    pdf.autoTable({
      startY: y,
      head: stripMatrix([[R.textos.colCategoria, R.textos.colTotal]]),
      body: stripMatrix(corpo),
      margin: { left: left, right: left, top: m.top, bottom: m.bottom },
      tableWidth: wRes,
      theme: 'grid',
      styles: {
        font: FONT(), fontSize: F.tabela, cellPadding: pad, valign: 'middle',
        textColor: hexToRgb(C.textoPrincipal), lineColor: hexToRgb(C.bordaTabela), lineWidth: 0.18,
        lineHeightFactor: 1.22
      },
      headStyles: { fillColor: hexToRgb(C.azulEscuro), textColor: 255, fontStyle: 'bold', fontSize: F.tabela, minCellHeight: 7.6 },
      bodyStyles: { fontStyle: 'bold', minCellHeight: 8.5 },
      columnStyles: {
        0: { cellWidth: L.larguraResumo[0] },
        1: { cellWidth: L.larguraResumo[1], halign: 'center' }
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 1) data.cell.styles.halign = 'center';
        if (data.section !== 'body') return;
        const ultima = data.row.index === corpo.length - 1;
        data.cell.styles.fillColor = ultima ? hexToRgb(C.fundoCard)
          : (data.column.index === 0 ? hexToRgb(C.secoesClaras[linhas[data.row.index].i]) : [255, 255, 255]);
        if (data.column.index === 0 && !ultima) {
          data.cell.styles.textColor = hexToRgb(C.secoes[linhas[data.row.index].i]);
        }
        if (data.column.index === 1) data.cell.styles.fontSize = F.resumoNumero;
      }
    });
  }

  function drawFaixasSecao(pdf, cfg, idxCor, y0) {
    const m = R.layout.margem, F = R.fontes, C = R.cores;
    const pageW = pdf.internal.pageSize.getWidth();
    const contentW = pageW - m.left - m.right;
    const cor = C.secoes[idxCor], clara = C.secoesClaras[idxCor];
    let y = y0;

    const hT = lineH(F.tituloSecao);
    rect(pdf, m.left, y, contentW, hT, cor);
    setText(pdf, 'bold', F.tituloSecao, C.textoFaixa);
    txt(pdf, '  ' + cfg.titulo.replace(/^(\d+\.)\s*/, '$1  ').toUpperCase(), m.left, y + base(F.tituloSecao));
    y += hT;

    const hS = lineH(F.subtituloSecao);
    rect(pdf, m.left, y, contentW, hS, clara);
    setText(pdf, state.hasItalic ? 'italic' : 'normal', F.subtituloSecao, cor);
    txt(pdf, '  ' + cfg.subtitulo, m.left, y + base(F.subtituloSecao));
    y += hS + tw(120) - 1.0;

    y += tw(60);
    setText(pdf, 'normal', F.descricaoSecao, C.textoDescricao);
    txt(pdf, cfg.descricao, m.left, y + base(F.descricaoSecao));
    y += lineH(F.descricaoSecao) + tw(40);
    return y;
  }

  function drawLinhaTotais(pdf, texto, cor, y) {
    const m = R.layout.margem, F = R.fontes;
    setText(pdf, 'bold', F.linhaTotais, cor);
    txt(pdf, texto, m.left, y + base(F.linhaTotais));
    return y + lineH(F.linhaTotais) + tw(160);
  }

  function drawTabela(pdf, o) {
    const { head, body, widths, cor, clara, y } = o;
    const m = R.layout.margem, F = R.fontes, C = R.cores, L = R.layout;
    const total = widths.reduce((a, b) => a + b, 0);
    const colStyles = {};
    widths.forEach((w, i) => { colStyles[i] = { cellWidth: w }; });
    colStyles[0].fontStyle = 'bold';

    pdf.autoTable({
      startY: y,
      head: stripMatrix([head]),
      body: stripMatrix(body),
      margin: { left: m.left + L.recuoTabela, right: m.right, top: m.top, bottom: m.bottom + 8 },
      tableWidth: total,
      theme: 'grid',
      styles: {
        font: FONT(), fontSize: F.tabela, valign: 'middle',
        cellPadding: { top: tw(90), bottom: tw(90), left: tw(120), right: tw(120) },
        textColor: hexToRgb(C.textoPrincipal), lineColor: hexToRgb(C.bordaTabela), lineWidth: 0.18,
        lineHeightFactor: 1.27
      },
      headStyles: { fillColor: hexToRgb(cor), textColor: 255, fontStyle: 'bold', fontSize: F.tabela },
      columnStyles: colStyles,
      didParseCell: (data) => {
        if (data.section === 'body') {
          data.cell.styles.fillColor = data.row.index % 2 === 1 ? hexToRgb(clara) : [255, 255, 255];
          data.cell.styles.minCellHeight = 7.7;
        }
      }
    });
    return pdf.lastAutoTable.finalY;
  }

  function drawSecaoPadrao(pdf, o) {
    const { cfg, idx, registros } = o;
    const m = R.layout.margem, C = R.cores, L = R.layout;
    let y = drawFaixasSecao(pdf, cfg, idx, m.top);

    if (registros.length === 0) {
      setText(pdf, 'normal', R.fontes.corpo || 10, C.textoSecundario);
      txt(pdf, R.textos.semRegistros, m.left, y + 6);
      return;
    }
    const porMod = {};
    registros.forEach(r => { porMod[r.modalidade] = (porMod[r.modalidade] || 0) + 1; });
    const linha = ['Total: ' + registros.length]
      .concat(Object.keys(porMod).map(k => `${k}: ${porMod[k]}`)).join('  |  ');
    y = drawLinhaTotais(pdf, linha, C.secoes[idx], y);

    drawTabela(pdf, {
      head: ['Data', 'Evento', 'Modalidade', 'Tipo', 'Gerência'],
      body: registros.map(r => [fmtDate(r.ymd), r.evento || '—', r.modalidade, r.tipo, r.gerencia]),
      widths: L.colunas5, cor: C.secoes[idx], clara: C.secoesClaras[idx], y
    });
  }

  function drawSubsecao(pdf, o) {
    const { titulo, idx, linhas, y: y0 } = o;
    const m = R.layout.margem, F = R.fontes, C = R.cores, L = R.layout;
    const pageH = pdf.internal.pageSize.getHeight();
    let y = y0;
    const hTit = lineH(F.tituloSubsecao);
    if (y + hTit + 30 > pageH - m.bottom - 8) { pdf.addPage(); y = m.top; }

    rect(pdf, m.left - tw(160) - 1.06, y, 1.06, hTit, C.secoes[idx]);
    setText(pdf, 'bold', F.tituloSubsecao, C.azulEscuro);
    txt(pdf, titulo, m.left, y + base(F.tituloSubsecao));
    y += hTit + tw(100);

    const fim = drawTabela(pdf, {
      head: ['Data', 'Evento', 'Gerência'],
      body: linhas, widths: L.colunas3, cor: C.secoes[idx], clara: C.secoesClaras[idx], y
    });
    return fim + tw(160);
  }

  function drawGraficosMunicipio(pdf, opts, secNumBase) {
    const graficos = Array.isArray(opts.graficos) ? opts.graficos : [];
    if (!graficos.length) return;

    const AT_REF = window.AT || {};
    const fmt = AT_REF.fmt || (n => (Number(n) || 0).toLocaleString('pt-BR'));

    const coresGraf = (R.geral && R.geral.coresGraficos) || {
      fundoPapel: '#ffffff',
      textoEscuro: '#1e293b',
      valorNegrito: '#1b2a4a',
      gradeSuave: 'rgba(27, 42, 74, 0.13)',
      bordaFatia: '#ffffff',
      series: ['#1b2a4a', '#0d9488', '#6f42c1', '#d6336c', '#d97706', '#1d4ed8', '#047857', '#475569'],
      categorias: { individual: '#1f9d6b', roda: '#d6336c', evento: '#6f42c1', outros: '#475569' }
    };

    const GRAF_INFO = {
      mensal: {
        titulo: 'EVOLUÇÃO MENSAL NO PERÍODO',
        subtitulo: 'Série histórica mensal empilhada por categoria de atendimento',
        cor: '#0d9488',
        corClara: '#e6f5f3'
      },
      modalidade: {
        titulo: 'ATENDIMENTO POR MODALIDADE',
        subtitulo: 'Proporção entre atendimentos presenciais no município, SEASS e remotos',
        cor: '#1f9d6b',
        corClara: '#e6f5ee'
      },
      tipo: {
        titulo: 'ATENDIMENTO POR TIPO',
        subtitulo: 'Classificação dos atendimentos quanto à abordagem técnica',
        cor: '#6f42c1',
        corClara: '#eee8fa'
      },
      gerencia: {
        titulo: 'ATENDIMENTOS POR GERÊNCIA',
        subtitulo: 'Distribuição dos apoios técnicos executados por área responsável',
        cor: '#1b2a4a',
        corClara: '#eef4ff'
      },
      devolutiva: {
        titulo: 'SITUAÇÃO DE DEVOLUTIVA',
        subtitulo: 'Proporção de registros conforme situação da devolutiva',
        cor: '#d6336c',
        corClara: '#fce8ef'
      },
      anos: {
        titulo: 'HISTÓRICO POR ANO',
        subtitulo: 'Evolução anual de apoios considerando toda a base (respeitando categorias e modalidades)',
        cor: '#0d9488',
        corClara: '#e6f5f3'
      }
    };

    const m = R.layout.margem, C = R.cores;
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const contentW = pageW - m.left - m.right;
    const registros = opts.registros || [];
    const filtros = opts.filtros || {};
    const GR = (AT_REF.GRUPOS || []).concat(opts.hasOutros ? [AT_REF.OUTROS] : []);
    let secNum = secNumBase;

    for (const gId of graficos) {
      const info = GRAF_INFO[gId];
      if (!info) continue;

      secNum++;
      pdf.addPage();
      let cy = drawBannerGeral(pdf, m.left, m.top, contentW, secNum, info);

      if (gId === 'mensal') {
        const months = AT_REF.monthsBetween ? AT_REF.monthsBetween(opts.from, opts.to) : [];
        const groupsFilter = filtros.grupos || filtros.groups;
        const lista = GR.filter(g => (!groupsFilter || groupsFilter[g.id]) && registros.some(r => r.grupo === g.id));

        if (!months.length || !lista.length) {
          setText(pdf, 'normal', 10.5, C.textoSecundario);
          txt(pdf, 'Sem dados disponíveis para este gráfico no período selecionado.', m.left, cy + 6);
          continue;
        }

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
        const subInfoMun = subEventosAtivos(filtros);
        const img = renderChartImage(contentW, chartH, scale => ({
          type: 'bar',
          data: {
            labels: months.map(AT_REF.ymLabel),
            datasets: lista.map(g => ({
              label: (g.id === 'evento' && subInfoMun.parcial) ? `${g.nome} (${subInfoMun.ativas.join(', ')})` : g.nome,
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
                ticks: { color: coresGraf.textoEscuro, font: { size: 11 * scale } }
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
        continue;
      }

      if (gId === 'modalidade' || gId === 'tipo' || gId === 'devolutiva') {
        const entries = AT_REF.countBy ? AT_REF.countBy(registros, gId) : [];
        const total = entries.reduce((s, e) => s + e[1], 0);

        if (!total) {
          setText(pdf, 'normal', 10.5, C.textoSecundario);
          txt(pdf, 'Sem dados disponíveis para este gráfico no período selecionado.', m.left, cy + 6);
          continue;
        }

        drawDonutComLegenda(pdf, { entries, coresGraf, m, cy, pageH, contentW });
        continue;
      }

      if (gId === 'gerencia') {
        const entries = AT_REF.countBy ? AT_REF.countBy(registros, 'gerencia') : [];
        const total = registros.length;

        if (!entries.length) {
          setText(pdf, 'normal', 10.5, C.textoSecundario);
          txt(pdf, 'Sem dados disponíveis para este gráfico no período selecionado.', m.left, cy + 6);
          continue;
        }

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
        continue;
      }

      if (gId === 'anos') {
        const hist = opts.registrosHistorico || registros;
        const years = (opts.years && opts.years.length)
          ? opts.years
          : Array.from(new Set(hist.map(r => r.y).filter(Boolean))).sort((a, b) => a - b);

        if (!years.length || !hist.length) {
          setText(pdf, 'normal', 10.5, C.textoSecundario);
          txt(pdf, 'Sem dados históricos disponíveis para este gráfico.', m.left, cy + 6);
          continue;
        }

        const entries = years.map(y => [String(y), hist.filter(r => r.y === y).length]);
        const total = hist.length;

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total histórico: ${fmt(total)} atendimentos  |  Anos na base: ${years.join(', ')}`, m.left, cy + 3.5);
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
              maxBarThickness: 54 * scale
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
                ticks: { color: coresGraf.textoEscuro, font: { size: 12 * scale, weight: '600' }, autoSkip: false, maxRotation: 0 }
              }
            },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginBarLabels(scale, coresGraf, { total })]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, contentW, chartH, undefined, 'MEDIUM');
      }
    }
  }

  async function gerarPDF(opts) {
    const { municipio, registros, from, to, filtros } = opts;
    const ano = anoLabel(from, to);
    const geradoEm = dataHoraGeracao(new Date());
    const ord = g => registros.filter(r => r.grupo === g).slice().sort((a, b) => a.ymd - b.ymd || a.i - b.i);

    const individuais = ord('individual');
    const rodas = ord('roda');
    const eventos = ord('evento');
    const outros = ord('outros');
    const contagem = { individual: individuais.length, roda: rodas.length, evento: eventos.length, outros: outros.length };

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
      unit: 'mm',
      format: 'a4',
      orientation: R.layout.orientacao || 'landscape',
      compress: true
    });
    await registerFonts(pdf);
    pdf.setLineHeightFactor(1.255);
    pdf.setProperties({ title: `${titleCase(municipio.nome)} · Apoios Técnicos ${ano}`, subject: `Gerado em ${geradoEm}` });

    const m = R.layout.margem, F = R.fontes, C = R.cores, T = R.textos;
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    drawCapa(pdf, { municipio, from, to, registros, contagem, hasOutros: opts.hasOutros, filtros, geradoEm });

    pdf.addPage();
    drawSecaoPadrao(pdf, { cfg: T.secao1, idx: 0, registros: individuais });

    pdf.addPage();
    drawSecaoPadrao(pdf, { cfg: T.secao2, idx: 1, registros: rodas });

    pdf.addPage();
    const subInfo = subEventosAtivos(filtros);
    const sec3Cfg = subInfo.parcial
      ? Object.assign({}, T.secao3, {
          subtitulo: `Subcategorias filtradas: ${subInfo.ativas.map(s => SUB_EVENTO_LABEL[s] || s).join(', ')}`
        })
      : T.secao3;
    let y = drawFaixasSecao(pdf, sec3Cfg, 2, m.top);
    if (eventos.length === 0) {
      setText(pdf, 'normal', 10, C.textoSecundario);
      txt(pdf, T.semRegistros, m.left, y + 6);
    } else {
      const subsLista = subInfo.ativas.length ? subInfo.ativas : subInfo.todos;
      const gruposSub = subsLista.map(sub => ({
        titulo: SUB_EVENTO_LABEL[sub] || sub,
        itens: eventos.filter(r => r.sub === sub)
      }));
      const outrosEv = eventos.filter(r => !subInfo.todos.includes(r.sub));
      if (outrosEv.length) {
        gruposSub.push({ titulo: 'Outros eventos', itens: outrosEv });
      }

      const linhaTot = ['Total: ' + eventos.length]
        .concat(gruposSub.map(g => `${g.titulo}: ${g.itens.length}`))
        .join('  |  ');
      y = drawLinhaTotais(pdf, linhaTot, C.secoes[2], y) - tw(160) + 3.0;

      const linhasDe = arr => arr.map(r => [fmtDate(r.ymd), r.evento || '—', r.gerencia]);
      gruposSub.forEach(g => {
        if (!g.itens.length) return;
        y = drawSubsecao(pdf, { titulo: `${g.titulo} (${g.itens.length})`, idx: 2, linhas: linhasDe(g.itens), y });
      });
    }

    let secNumBase = 3;
    if (outros.length > 0) {
      secNumBase = 4;
      pdf.addPage();
      drawSecaoPadrao(pdf, { cfg: T.secao4, idx: 3, registros: outros });
    }

    drawGraficosMunicipio(pdf, opts, secNumBase);

    const total = pdf.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      pdf.setPage(i);
      setText(pdf, 'normal', F.rodape, C.textoRodape);
      const nome = titleCase(municipio.nome);
      const noRodape = !(R.formato && R.formato.geradoEmNoRodape === false);
      const foot = `${nome} · Apoios Técnicos ${ano}` +
        (noRodape ? `${T.rodapeSeparador}${T.geradoEm || 'Gerado em'} ${geradoEm}` : '') +
        `${T.rodapeSeparador}${T.rodapePrefixoPagina} ${i}`;
      txt(pdf, foot, pageW - m.right, pageH - tw(708) - lineH(F.rodape) + base(F.rodape), { align: 'right' });
    }

    const nomeArq = `${municipio.nome.replace(/\s+/g, '_')}_Apoios_Tecnicos_${ano.replace(/[^\d-]/g, '_')}.pdf`;
    pdf.save(nomeArq);
    return nomeArq;
  }

  window.RP = window.RP || {};
  window.RP.gerarPDF = gerarPDF;
})();
