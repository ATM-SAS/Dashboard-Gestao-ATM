/* ==========================================================
   Relatório PDF · base compartilhada
   Utilitários, métricas, carregamento da fonte Carlito,
   primitivas de desenho e renderização offscreen de gráficos.
   ========================================================== */
(function () {
  'use strict';

  const CFG = window.RELATORIO_CONFIG || {};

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
  const state = { fallbackMode: false, hasItalic: false };
  const FONT_CACHE_KEY = 'relatorio_fonts_carlito_v1';
  const FONT = () => (state.fallbackMode ? 'helvetica' : R.fontes.familia);

  function stripAccents(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function txt(pdf, str, x, y, opts) {
    pdf.text(state.fallbackMode ? stripAccents(str) : str, x, y, opts);
  }
  function stripMatrix(m) {
    if (!state.fallbackMode) return m;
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
    state.fallbackMode = false;
    state.hasItalic = false;
    const reg = await tryLoadFont(R.fontesArquivo.regular);
    const bold = await tryLoadFont(R.fontesArquivo.bold);
    const italic = await tryLoadFont(R.fontesArquivo.italic);

    if (!reg && !bold) {
      state.fallbackMode = true;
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
      state.hasItalic = true;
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

  function drawBannerGeral(pdf, x, y, w, num, info) {
    const F = R.fontes, C = R.cores;
    const hT = lineH(F.tituloSecao);
    rect(pdf, x, y, w, hT, info.cor);
    setText(pdf, 'bold', F.tituloSecao, C.textoFaixa);
    txt(pdf, `  ${num}.  ${info.titulo.toUpperCase()}`, x, y + base(F.tituloSecao));
    y += hT;

    const hS = lineH(F.subtituloSecao);
    rect(pdf, x, y, w, hS, info.corClara);
    setText(pdf, state.hasItalic ? 'italic' : 'normal', F.subtituloSecao, info.cor);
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

  /* ---------- Gráficos offscreen para PDF ---------- */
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

  function drawDonutComLegenda(pdf, { entries, coresGraf, m, cy, pageH, contentW }) {
    const AT_REF = window.AT || {};
    const fmt = AT_REF.fmt || (n => (Number(n) || 0).toLocaleString('pt-BR'));
    const fmt1 = AT_REF.fmt1 || (n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    const pct = AT_REF.pct || ((a, b) => (b ? (a / b) * 100 : 0));
    const C = R.cores;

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
  }

  window.RP = window.RP || {};
  window._RP_BASE = {
    R, state, lineH, base, tw,
    hexToRgb, fmtDate, ymdToIso, anoLabel, dataHoraGeracao, titleCase,
    SUB_EVENTO_LABEL, subEventosAtivos,
    FONT, stripAccents, txt, stripMatrix, registerFonts,
    rect, setText, drawCard, drawTituloBloco, drawBannerGeral, drawRodapeGeral,
    renderChartImage, pluginBarLabels, pluginDonutCenter, drawDonutComLegenda
  };
})();
