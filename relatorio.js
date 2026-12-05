/* ==========================================================
   Relatório PDF · geração
   Réplica do modelo Word (A4 paisagem, Calibri/Carlito)
   Uso municipal: await RP.gerarPDF({ municipio, registros, registrosHistorico, years, from, to, filtros, graficos, hasOutros })
   Uso geral:     await RP.gerarPDFGeral({ registros, registrosBase, municipiosEscopo, from, to, filtros, secoes, hasOutros })
   ========================================================== */
(function () {
  'use strict';

  const CFG = window.RELATORIO_CONFIG || {};

  /* ---------- Utilidades ---------- */
  function mergeDeep(target, source) {
    for (const k in source) {
      if (source[k] && typeof source[k] === 'object' && !Array.isArray(source[k])) {
        if (!target[k]) target[k] = {};
        mergeDeep(target[k], source[k]);
      } else if (source[k] !== undefined) {
        target[k] = source[k];
      }
    }
    return target;
  }
  const R = mergeDeep({}, CFG);

  function hexToRgb(hex) {
    const m = (hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
  }
  function fmtDate(v) {
    if (!v) return '—';
    const d = String(v % 100).padStart(2, '0');
    const m = String(Math.floor(v / 100) % 100).padStart(2, '0');
    const y = Math.floor(v / 10000);
    return `${d}/${m}/${y}`;
  }
  function ymdToIso(v) {
    if (!v) return '';
    const d = String(v % 100).padStart(2, '0');
    const m = String(Math.floor(v / 100) % 100).padStart(2, '0');
    const y = Math.floor(v / 10000);
    return `${y}-${m}-${d}`;
  }
  function anoLabel(from, to) {
    const y1 = Math.floor(from / 10000), y2 = Math.floor(to / 10000);
    return y1 === y2 ? String(y1) : `${y1}–${y2}`;
  }
  function dataHoraGeracao(d) {
    const tz = (R.formato && R.formato.fusoHorario) || undefined;
    const monta = (opts) => {
      const p = {};
      new Intl.DateTimeFormat('pt-BR', Object.assign({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, opts))
        .formatToParts(d).forEach(x => { p[x.type] = x.value; });
      return p;
    };
    let p;
    try { p = monta(tz ? { timeZone: tz } : {}); } catch (e) { p = monta({}); }
    const conector = (R.textos && R.textos.geradoEmConector) || 'às';
    return `${p.day}/${p.month}/${p.year} ${conector} ${p.hour}:${p.minute}`;
  }
  function titleCase(s) {
    return String(s || '').toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
  }
  const SUB_EVENTO_LABEL = {
    Encontro: 'Encontros',
    MUPS: 'MUPS',
    Oficina: 'Oficinas',
    SICON: 'SICON'
  };
  function subEventosAtivos(filtros) {
    const AT_REF = window.AT || {};
    const todos = (AT_REF.SUB_EVENTO && AT_REF.SUB_EVENTO.length)
      ? AT_REF.SUB_EVENTO
      : ['Encontro', 'MUPS', 'Oficina', 'SICON'];
    const map = filtros && filtros.subEventos;
    if (!map) return { todos, ativas: todos.slice(), parcial: false };
    const ativas = todos.filter(s => map[s] !== false);
    const parcial = ativas.length > 0 && ativas.length < todos.length;
    return { todos, ativas, parcial };
  }

  /* ---------- Métricas (Calibri: linha = 1,22 × corpo; linha de base = 0,93 × corpo) ---------- */
  const PT = 0.3528;
  const lineH = pt => pt * PT * 1.22;
  const base = pt => pt * PT * 0.93;
  const tw = twips => twips * 0.017639;

  /* ---------- Fontes ---------- */
  let fallbackMode = false;
  let hasItalic = false;
  const FONT_CACHE_KEY = 'relatorio_fonts_carlito_v1';
  const FONT = () => (fallbackMode ? 'helvetica' : R.fontes.familia);

  function stripAccents(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function txt(pdf, str, x, y, opts) {
    pdf.text(fallbackMode ? stripAccents(str) : str, x, y, opts);
  }
  function stripMatrix(m) {
    if (!fallbackMode) return m;
    return m.map(row => row.map(cell => stripAccents(cell)));
  }

  async function tryLoadFont(urls) {
    if (!urls) return null;
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(FONT_CACHE_KEY) || '{}'); } catch (e) {}
    const list = Array.isArray(urls) ? urls : [urls];
    for (const url of list) {
      if (cache[url]) return cache[url];
      try {
        const res = await fetch(url, { mode: 'cors', cache: 'force-cache' });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
        }
        const b64 = btoa(bin);
        cache[url] = b64;
        try { localStorage.setItem(FONT_CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
        return b64;
      } catch (e) {}
    }
    return null;
  }

  async function registerFonts(pdf) {
    fallbackMode = false;
    hasItalic = false;
    const reg = await tryLoadFont(R.fontesArquivo.regular);
    const bold = await tryLoadFont(R.fontesArquivo.bold);
    const italic = await tryLoadFont(R.fontesArquivo.italic);

    if (!reg && !bold) {
      fallbackMode = true;
      pdf.setFont('helvetica', 'normal');
      console.warn('[relatorio] Fonte personalizada indisponível. Usando Helvetica sem acentos.');
      return;
    }
    pdf.addFileToVFS('Relatorio-Regular.ttf', reg || bold);
    pdf.addFont('Relatorio-Regular.ttf', R.fontes.familia, 'normal');
    pdf.addFileToVFS('Relatorio-Bold.ttf', bold || reg);
    pdf.addFont('Relatorio-Bold.ttf', R.fontes.familia, 'bold');
    if (italic) {
      pdf.addFileToVFS('Relatorio-Italic.ttf', italic);
      pdf.addFont('Relatorio-Italic.ttf', R.fontes.familia, 'italic');
      hasItalic = true;
    }
    pdf.setFont(R.fontes.familia, 'normal');
  }

  /* ---------- Helpers de desenho ---------- */
  function rect(pdf, x, y, w, h, hex) {
    pdf.setFillColor.apply(pdf, hexToRgb(hex));
    pdf.rect(x, y, w, h, 'F');
  }
  function setText(pdf, style, size, hex) {
    pdf.setFont(FONT(), style);
    pdf.setFontSize(size);
    pdf.setTextColor.apply(pdf, hexToRgb(hex));
  }

  function drawCard(pdf, x, y, w, label, linhas, forcarAltura) {
    const C = R.cores, F = R.fontes;
    const pad = tw(120), padL = 2.75, barra = 1.06;
    const h = pad + lineH(F.labelCard) + linhas.length * lineH(F.valorCard) + pad;
    const altura = Math.max(h, forcarAltura || 0);

    rect(pdf, x, y, w, altura, C.fundoCard);
    rect(pdf, x, y, barra, altura, C.verdeAgua);

    setText(pdf, 'normal', F.labelCard, C.textoSecundario);
    txt(pdf, label, x + barra + padL, y + pad + base(F.labelCard));

    setText(pdf, 'bold', F.valorCard, C.azulEscuro);
    let ty = y + pad + lineH(F.labelCard);
    linhas.forEach(l => {
      txt(pdf, l, x + barra + padL, ty + base(F.valorCard));
      ty += lineH(F.valorCard);
    });
    return altura;
  }

  function drawTituloBloco(pdf, texto, y) {
    const m = R.layout.margem, F = R.fontes;
    setText(pdf, 'bold', F.tituloBloco, R.cores.azulEscuro);
    txt(pdf, texto, m.left, y + base(F.tituloBloco));
    return y + lineH(F.tituloBloco) + tw(120);
  }

  /* =====================================================================
     RELATÓRIO MUNICIPAL — RP.gerarPDF(opts)
     ===================================================================== */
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
    let mods = Object.keys(modsObj).filter(k => modsObj[k]);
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
    setText(pdf, hasItalic ? 'italic' : 'normal', F.subtituloSecao, cor);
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
    const fmt1 = AT_REF.fmt1 || (n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    const pct = AT_REF.pct || ((a, b) => (b ? (a / b) * 100 : 0));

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

        let items = entries.slice();
        if (items.length > 7) {
          const rest = items.slice(6).reduce((s, e) => s + e[1], 0);
          items = items.slice(0, 6).concat([['Outros', rest]]);
        }
        const cores = items.map((_, i) => coresGraf.series[i % coresGraf.series.length]);

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total analisado: ${fmt(total)} registros`, m.left, cy + 3.5);
        cy += 9;

        const areaH = pageH - cy - 22;
        const donutW = 132;
        const img = renderChartImage(donutW, areaH, scale => ({
          type: 'doughnut',
          data: {
            labels: items.map(e => e[0]),
            datasets: [{
              data: items.map(e => e[1]),
              backgroundColor: cores,
              borderColor: coresGraf.bordaFatia,
              borderWidth: 2.5 * scale
            }]
          },
          options: {
            cutout: '62%',
            layout: { padding: 10 * scale },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginDonutCenter(scale, coresGraf, total)]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, donutW, areaH, undefined, 'MEDIUM');

        const legX = m.left + donutW + 10;
        const legW = contentW - donutW - 10;
        let ly = cy + 8;
        items.forEach(([nome, qtd], idx) => {
          const share = fmt1(pct(qtd, total)) + '%';
          pdf.setFillColor.apply(pdf, hexToRgb(C.fundoCard));
          pdf.setDrawColor.apply(pdf, hexToRgb(C.bordaTabela));
          pdf.setLineWidth(0.25);
          pdf.roundedRect(legX, ly, legW, 13, 2, 2, 'FD');

          pdf.setFillColor.apply(pdf, hexToRgb(cores[idx]));
          pdf.roundedRect(legX + 4, ly + 4, 5, 5, 1, 1, 'F');

          setText(pdf, 'bold', 11, coresGraf.textoEscuro);
          txt(pdf, String(nome), legX + 12, ly + 8.2);

          setText(pdf, 'bold', 11, C.azulEscuro);
          txt(pdf, `${fmt(qtd)}  (${share})`, legX + legW - 4, ly + 8.2, { align: 'right' });

          ly += 15.5;
        });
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

  /* =====================================================================
     RELATÓRIO GERAL (PAINEL PERNAMBUCO) — RP.gerarPDFGeral(opts)
     ===================================================================== */
  function drawBannerGeral(pdf, x, y, w, num, info) {
    const F = R.fontes, C = R.cores;
    const hT = lineH(F.tituloSecao);
    rect(pdf, x, y, w, hT, info.cor);
    setText(pdf, 'bold', F.tituloSecao, C.textoFaixa);
    txt(pdf, `  ${num}.  ${info.titulo.toUpperCase()}`, x, y + base(F.tituloSecao));
    y += hT;

    const hS = lineH(F.subtituloSecao);
    rect(pdf, x, y, w, hS, info.corClara);
    setText(pdf, hasItalic ? 'italic' : 'normal', F.subtituloSecao, info.cor);
    txt(pdf, `  ${info.subtitulo}`, x, y + base(F.subtituloSecao));
    return y + hS + 4.5;
  }

  function drawRodapeGeral(pdf, m, pageW, pageH, prefixo, geradoEm, pagina) {
    const F = R.fontes, C = R.cores, T = R.textos;
    pdf.setDrawColor.apply(pdf, hexToRgb(C.bordaTabela));
    pdf.setLineWidth(0.2);
    pdf.line(m.left, pageH - 13, pageW - m.right, pageH - 13);
    setText(pdf, 'normal', F.rodape, C.textoRodape);
    const noRodape = !(R.formato && R.formato.geradoEmNoRodape === false);
    const foot = `${prefixo}` +
      (noRodape ? `${T.rodapeSeparador}${T.geradoEm || 'Gerado em'} ${geradoEm}` : '') +
      `${T.rodapeSeparador}${T.rodapePrefixoPagina} ${pagina}`;
    txt(pdf, foot, pageW - m.right, pageH - 8.5, { align: 'right' });
  }

  function renderChartImage(wMm, hMm, buildConfig) {
    const scale = 2;
    const pxPerMm = 3.7795275591;
    const wPx = Math.round(wMm * pxPerMm * scale);
    const hPx = Math.round(hMm * pxPerMm * scale);

    const canvas = document.createElement('canvas');
    canvas.width = wPx;
    canvas.height = hPx;
    const ctx = canvas.getContext('2d', { alpha: false });

    const whiteBgPlugin = {
      id: 'paperWhiteBg',
      beforeDraw(chart) {
        const c = chart.ctx;
        c.save();
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, chart.width, chart.height);
        c.restore();
      }
    };

    const cfg = buildConfig(scale);
    cfg.options = cfg.options || {};
    cfg.options.responsive = false;
    cfg.options.animation = false;
    cfg.options.devicePixelRatio = 1;
    cfg.plugins = (cfg.plugins || []).concat([whiteBgPlugin]);

    const chart = new Chart(ctx, cfg);
    const dataUrl = canvas.toDataURL('image/png');
    chart.destroy();
    return dataUrl;
  }

  function pluginBarLabels(scale, cfgCores, opts) {
    opts = opts || {};
    const AT_REF = window.AT || {};
    const fmt = AT_REF.fmt || (n => (Number(n) || 0).toLocaleString('pt-BR'));
    const fmt1 = AT_REF.fmt1 || (n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    const pct = AT_REF.pct || ((a, b) => (b ? (a / b) * 100 : 0));

    return {
      id: 'pdfBarLabels',
      afterDatasetsDraw(chart) {
        const { ctx } = chart;
        const horiz = chart.options.indexAxis === 'y';
        ctx.save();
        ctx.font = `700 ${11 * scale}px "IBM Plex Sans", Arial, sans-serif`;
        ctx.fillStyle = cfgCores.valorNegrito;

        if (opts.stacked) {
          const metaLast = chart.getDatasetMeta(chart.data.datasets.length - 1);
          const totals = chart.data.labels.map((_, idx) =>
            chart.data.datasets.reduce((sum, ds) => sum + (Number(ds.data[idx]) || 0), 0)
          );
          metaLast.data.forEach((bar, i) => {
            const tot = totals[i];
            if (!tot) return;
            let topY = bar.y;
            chart.data.datasets.forEach((_, di) => {
              const el = chart.getDatasetMeta(di).data[i];
              if (el && el.y < topY) topY = el.y;
            });
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(fmt(tot), bar.x, topY - 4 * scale);
          });
        } else {
          const totalGeral = opts.total || 0;
          chart.data.datasets.forEach((ds, di) => {
            chart.getDatasetMeta(di).data.forEach((bar, i) => {
              const v = Number(ds.data[i]) || 0;
              const txtVal = opts.showPct && totalGeral
                ? `${fmt(v)} (${fmt1(pct(v, totalGeral))}%)`
                : fmt(v);
              if (horiz) {
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(txtVal, bar.x + 6 * scale, bar.y);
              } else {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(txtVal, bar.x, bar.y - 4 * scale);
              }
            });
          });
        }
        ctx.restore();
      }
    };
  }

  function pluginDonutCenter(scale, cfgCores, total) {
    const AT_REF = window.AT || {};
    const fmt = AT_REF.fmt || (n => (Number(n) || 0).toLocaleString('pt-BR'));
    return {
      id: 'pdfDonutCenter',
      afterDraw(chart) {
        const { ctx, chartArea: a } = chart;
        const cx = (a.left + a.right) / 2;
        const cy = (a.top + a.bottom) / 2;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cfgCores.valorNegrito;
        ctx.font = `700 ${22 * scale}px "IBM Plex Sans", Arial, sans-serif`;
        ctx.fillText(fmt(total), cx, cy - 8 * scale);
        ctx.fillStyle = '#5b6577';
        ctx.font = `500 ${11 * scale}px "IBM Plex Sans", Arial, sans-serif`;
        ctx.fillText('registros', cx, cy + 14 * scale);
        ctx.restore();
      }
    };
  }

  function drawKpiCardGeral(pdf, x, y, w, h, opts) {
    const C = R.cores;
    pdf.setFillColor.apply(pdf, hexToRgb(C.fundoCard));
    pdf.setDrawColor.apply(pdf, hexToRgb(C.bordaTabela));
    pdf.setLineWidth(0.35);
    pdf.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

    rect(pdf, x, y, w, 2.2, opts.accent || C.verdeAgua);

    setText(pdf, 'bold', 9.5, C.textoSecundario);
    const titleLines = pdf.splitTextToSize(fallbackMode ? stripAccents(opts.label) : opts.label, w - 8);
    pdf.text(titleLines, x + 4, y + 8);

    const valY = titleLines.length > 1 ? y + 21 : y + 18.5;
    setText(pdf, 'bold', opts.big ? 23 : 19, C.azulEscuro);
    txt(pdf, String(opts.value), x + 4, valY);

    if (opts.valueSuffix) {
      const vw = pdf.getTextWidth(fallbackMode ? stripAccents(String(opts.value)) : String(opts.value));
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
      const subLines = pdf.splitTextToSize(fallbackMode ? stripAccents(String(opts.sub)) : String(opts.sub), w - 8);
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

    /* =========================================================
       PÁGINA 1 — CAPA (FILTROS APLICADOS + RESUMO POR CATEGORIA)
       ========================================================= */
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

    /* =========================================================
       PÁGINAS SEGUINTES — UMA PÁGINA INDEPENDENTE POR SEÇÃO
       ========================================================= */
    let secNum = 0;

    for (const secId of secoes) {
      secNum++;
      pdf.addPage();
      pagina++;

      const info = secCfg[secId];
      let cy = drawBannerGeral(pdf, m.left, m.top, contentW, secNum, info);

      /* ---------- SEÇÃO: INDICADORES DO PERÍODO ---------- */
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

      /* ---------- SEÇÃO: EVOLUÇÃO MENSAL DOS APOIOS ---------- */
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

      /* ---------- SEÇÕES DE ROSCA: MODALIDADE OU TIPO ---------- */
      if (secId === 'modalidade' || secId === 'tipo') {
        const entries = AT_REF.countBy(registros, secId);
        const total = entries.reduce((s, e) => s + e[1], 0);
        let items = entries.slice();
        if (items.length > 7) {
          const rest = items.slice(6).reduce((s, e) => s + e[1], 0);
          items = items.slice(0, 6).concat([['Outros', rest]]);
        }
        const cores = items.map((_, i) => coresGraf.series[i % coresGraf.series.length]);

        setText(pdf, 'bold', 10.5, C.azulEscuro);
        txt(pdf, `Total analisado: ${fmt(total)} registros`, m.left, cy + 3.5);
        cy += 9;

        const areaH = pageH - cy - 22;
        const donutW = 132;
        const img = renderChartImage(donutW, areaH, scale => ({
          type: 'doughnut',
          data: {
            labels: items.map(e => e[0]),
            datasets: [{
              data: items.map(e => e[1]),
              backgroundColor: cores,
              borderColor: coresGraf.bordaFatia,
              borderWidth: 2.5 * scale
            }]
          },
          options: {
            cutout: '62%',
            layout: { padding: 10 * scale },
            plugins: { legend: { display: false } }
          },
          plugins: [pluginDonutCenter(scale, coresGraf, total)]
        }));

        pdf.addImage(img, 'PNG', m.left, cy, donutW, areaH, undefined, 'MEDIUM');

        const legX = m.left + donutW + 10;
        const legW = contentW - donutW - 10;
        let ly = cy + 8;
        items.forEach(([nome, qtd], idx) => {
          const share = fmt1(pct(qtd, total)) + '%';
          pdf.setFillColor.apply(pdf, hexToRgb(C.fundoCard));
          pdf.setDrawColor.apply(pdf, hexToRgb(C.bordaTabela));
          pdf.setLineWidth(0.25);
          pdf.roundedRect(legX, ly, legW, 13, 2, 2, 'FD');

          pdf.setFillColor.apply(pdf, hexToRgb(cores[idx]));
          pdf.roundedRect(legX + 4, ly + 4, 5, 5, 1, 1, 'F');

          setText(pdf, 'bold', 11, coresGraf.textoEscuro);
          txt(pdf, String(nome), legX + 12, ly + 8.2);

          setText(pdf, 'bold', 11, C.azulEscuro);
          txt(pdf, `${fmt(qtd)}  (${share})`, legX + legW - 4, ly + 8.2, { align: 'right' });

          ly += 15.5;
        });

        drawRodapeGeral(pdf, m, pageW, pageH, cfgGeral.rodapePrefixo, geradoEm, pagina);
        continue;
      }

      /* ---------- SEÇÃO: ATENDIMENTOS POR GERÊNCIA ---------- */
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

      /* ---------- SEÇÃO: ATENDIMENTOS POR PORTE ---------- */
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

      /* ---------- SEÇÃO: ATENDIMENTOS POR REGIÃO DE DESENVOLVIMENTO ---------- */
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

  window.RP = { gerarPDF, gerarPDFGeral };
})();