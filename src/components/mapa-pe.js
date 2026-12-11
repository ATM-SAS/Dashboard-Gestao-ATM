/* ==========================================================
   Mapa interativo de Pernambuco (Leaflet + Fernando de Noronha)
   ========================================================== */
(function () {
  'use strict';

  function createMapController(ctx) {
    const { esc, fmt, norm, MUN, RD_COLORS, RD_LIST } = AT;
    const FN_KEY = 'fernando de noronha';
    const STOPS = ['#ccfbf1', '#5eead4', '#14b8a6', '#134e4a'];
    const HOVER = { fillColor: '#2dd4bf', weight: 2.5, color: '#fff', fillOpacity: .95 };
    const SELECTED = { fillColor: '#fbbf24', weight: 3.5, color: '#fff', fillOpacity: 1 };

    let map = null, geoLayer = null, fitAllFn = () => {};
    const items = {};
    let selLayerKey = null, selRD = null;
    let viewMode = 'municipality', colorMode = 'vol';
    const munLabels = L.layerGroup(), rdLabels = L.layerGroup();
    const rdMarkers = {};

    let miniMap = null, miniLayer = null, miniLayerRef = null, miniLabel = null;
    let maxVal = 1;
    let mapTip = null, hoveredIt = null, hoveredRD = null, hoverClearTimer = null;

    const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
    function scale(t) {
      t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
      const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i;
      const a = hex(STOPS[i]), b = hex(STOPS[i + 1]);
      return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',') + ')';
    }

    const valueOf = it => {
      const { aggS } = ctx.getAgg();
      return viewMode === 'rd' ? ((aggS.rd[it.info.rd] || {}).total || 0) : ((aggS.mun[it.key] || {}).total || 0);
    };

    function baseStyle(it) {
      const ST = ctx.getState();
      const outScope = ST.porte && it.info.porte !== ST.porte;
      if (colorMode === 'rd') {
        return {
          fillColor: RD_COLORS[it.info.rd] || '#94a3b8',
          fillOpacity: outScope ? .14 : .92,
          color: outScope ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.6)',
          weight: outScope ? .5 : .85,
          opacity: outScope ? .4 : 1
        };
      }
      if (outScope) {
        return { fillColor: 'transparent', fillOpacity: 0, color: '#1e3554', weight: .6, opacity: .45 };
      }
      const v = valueOf(it);
      if (v === 0) {
        return { fillColor: 'transparent', fillOpacity: 0, color: '#3d5a80', weight: .9, dashArray: '4,3', opacity: 1 };
      }
      return { fillColor: scale(Math.sqrt(v / maxVal)), fillOpacity: .92, color: 'rgba(255,255,255,.35)', weight: .85, opacity: 1 };
    }

    const isSel = it => viewMode === 'rd' ? selRD === it.info.rd : selLayerKey === it.key;

    function tipMun(it) {
      const rdc = RD_COLORS[it.info.rd] || 'var(--accent)';
      return `<div class="tip-card" style="--rdc:${rdc}">
        <div class="tip-title">${esc(it.info.nome)}</div>
        <div class="tip-meta">
          <div class="tip-row"><span class="tip-k">Região</span><span class="tip-v tip-rd"><i></i>${esc(it.info.rd)}</span></div>
          <div class="tip-row"><span class="tip-k">Porte</span><span class="tip-v">${esc(it.info.porte)}</span></div>
        </div>
      </div>`;
    }

    function tipRD(rd) {
      const { aggB, aggS } = ctx.getAgg();
      const b = aggB.rd[rd] || { g: {} }, s = aggS.rd[rd] || { total: 0, g: {} };
      const g = ctx.catCounts(b.g, s.g);
      const rdc = RD_COLORS[rd] || 'var(--accent)';
      const rows = ctx.getGR().map(x => `<div class="tip-row" style="grid-template-columns:1fr auto"><span class="tip-k">${esc(x.curto)}</span><span class="tip-v">${fmt(g[x.id] || 0)}</span></div>`).join('');
      return `<div class="tip-card" style="--rdc:${rdc}">
        <div class="tip-title tip-rd"><i></i>${esc(rd)}</div>
        <div class="tip-meta">
          ${rows}
          <div class="tip-row tip-total"><span class="tip-k">Total exibido</span><span class="tip-v">${fmt(s.total)}</span></div>
        </div>
      </div>`;
    }

    const labelIcon = (cls, v) => cls === 'rd-label'
      ? L.divIcon({ className: 'rd-label' + (v === 0 ? ' zero' : ''), html: `<span>${v}</span>`, iconSize: [62, 26], iconAnchor: [31, 13] })
      : L.divIcon({ className: 'mun-label' + (v === 0 ? ' zero' : ''), html: `<span>${v}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] });

    /* Ponto do rótulo DENTRO do município: o ponto interno mais afastado das bordas
       (o centro do retângulo envolvente pode cair fora ou na borda de áreas irregulares). */
    function labelPoint(layer) {
      const ll = layer.getLatLngs();
      const polys = (ll[0] && ll[0][0] instanceof L.LatLng) ? [ll] : ll;
      let ring = null, best = -1;
      polys.forEach(p => {
        const r = p[0]; let a0 = 1e9, a1 = -1e9, o0 = 1e9, o1 = -1e9;
        r.forEach(q => { a0 = Math.min(a0, q.lat); a1 = Math.max(a1, q.lat); o0 = Math.min(o0, q.lng); o1 = Math.max(o1, q.lng); });
        const area = (a1 - a0) * (o1 - o0); if (area > best) { best = area; ring = r; }
      });
      if (!ring) return layer.getBounds().getCenter();
      const k = Math.cos(ring[0].lat * Math.PI / 180);
      const P = ring.map(q => [q.lng * k, q.lat]);
      const inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
      const dist = (x, y) => { let d = 1e18; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i]; const dx = b[0] - a[0], dy = b[1] - a[1]; let t = (dx || dy) ? ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy) : 0; t = Math.max(0, Math.min(1, t)); const ex = a[0] + t * dx - x, ey = a[1] + t * dy - y; d = Math.min(d, ex * ex + ey * ey); } return d; };
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      let bx = null, by = null, bd = -1;
      const scan = (xa, xb, ya, yb, n) => { for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const x = xa + (xb - xa) * i / n, y = ya + (yb - ya) * j / n; if (!inside(x, y)) continue; const d = dist(x, y); if (d > bd) { bd = d; bx = x; by = y; } } };
      scan(x0, x1, y0, y1, 16);
      if (bx !== null) { const sx = (x1 - x0) / 16, sy = (y1 - y0) / 16; scan(bx - sx, bx + sx, by - sy, by + sy, 8); }
      return bx === null ? layer.getBounds().getCenter() : L.latLng(by, bx / k);
    }

    /* Evita sobreposição: mostra primeiro os maiores valores e esconde o que colidiria.
       A fonte cresce com o zoom; ao aproximar, mais números aparecem. */
    function declutterLabels() {
      if (!map || viewMode !== 'municipality') return;
      const ST = ctx.getState();
      const { aggS } = ctx.getAgg();
      const z = map.getZoom();
      const fs = Math.round(Math.max(11, Math.min(17, 11 + (z - 7.5) * 1.6)));
      map.getContainer().style.setProperty('--lbl-fs', fs + 'px');
      const size = map.getSize(), placed = [];
      const inPorte = it => !ST.porte || it.info.porte === ST.porte;
      Object.values(items).forEach(it => {
        if (it.label && !inPorte(it)) {
          const el = it.label.getElement();
          if (el) el.classList.add('lbl-hide');
        }
      });
      const lista = Object.values(items).filter(it => it.label && inPorte(it)).map(it => ({ it, v: (aggS.mun[it.key] || {}).total || 0 }));
      lista.sort((a, b) => (isSel(b.it) - isSel(a.it)) || (b.v - a.v));
      lista.forEach(({ it, v }) => {
        const el = it.label.getElement(); if (!el) return;
        const p = map.latLngToContainerPoint(it.label.getLatLng());
        const w = String(v).length * fs * 0.64 + 12, h = fs + 8, m = 3;
        const r = { x1: p.x - w / 2 - m, x2: p.x + w / 2 + m, y1: p.y - h / 2 - m, y2: p.y + h / 2 + m };
        const ok = r.x2 > 0 && r.x1 < size.x && r.y2 > 0 && r.y1 < size.y && !placed.some(q => r.x1 < q.x2 && r.x2 > q.x1 && r.y1 < q.y2 && r.y2 > q.y1);
        el.classList.toggle('lbl-hide', !ok);
        if (ok) placed.push(r);
      });
    }

    async function loadGeo() {
      const urls = [
        'https://cdn.jsdelivr.net/gh/tbrugz/geodata-br@master/geojson/geojs-26-mun.json',
        'https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-26-mun.json',
        'https://servicodados.ibge.gov.br/api/v3/malhas/estados/26?formato=application/vnd.geo+json&qualidade=intermediaria&estrutura=municipio'
      ];
      for (const u of urls) {
        try { const r = await fetch(u); if (!r.ok) continue; const d = await r.json(); if (d && d.features && d.features.length > 50) return d; } catch (e) { /* tenta a próxima fonte */ }
      }
      throw new Error('malha');
    }

    function applyRDHover(rd) {
      Object.values(items).forEach(t => {
        if (isSel(t)) return;
        if (t.info.rd === rd) {
          t.layer.setStyle(baseStyle(t));
        } else {
          const bs = baseStyle(t);
          t.layer.setStyle({ fillColor: bs.fillColor, fillOpacity: Math.min(bs.fillOpacity, .15), color: bs.color, weight: bs.weight, opacity: .25 });
        }
      });
    }
    function clearRDHover() {
      Object.values(items).forEach(t => {
        if (isSel(t)) return;
        t.layer.setStyle(baseStyle(t));
      });
    }

    function clearMapHover() {
      clearTimeout(hoverClearTimer);
      if (hoveredIt) {
        if (!isSel(hoveredIt)) hoveredIt.layer.setStyle(baseStyle(hoveredIt));
        hoveredIt = null;
      }
      if (hoveredRD) {
        hoveredRD = null;
        clearRDHover();
      }
      if (mapTip && map && map.hasLayer(mapTip)) {
        map.removeLayer(mapTip);
      }
      if (miniLayer) {
        miniLayer.closeTooltip();
      }
    }

    function onLayerOver(it, e) {
      clearTimeout(hoverClearTimer);
      if (viewMode === 'rd') {
        if (hoveredIt) {
          if (!isSel(hoveredIt)) hoveredIt.layer.setStyle(baseStyle(hoveredIt));
          hoveredIt = null;
        }
        const rd = it.info.rd;
        if (hoveredRD !== rd) { hoveredRD = rd; applyRDHover(rd); }
        mapTip.setContent(tipRD(rd));
      } else {
        if (hoveredRD) { hoveredRD = null; clearRDHover(); }
        if (hoveredIt && hoveredIt !== it && !isSel(hoveredIt)) {
          hoveredIt.layer.setStyle(baseStyle(hoveredIt));
        }
        hoveredIt = it;
        if (!isSel(it)) {
          it.layer.setStyle(HOVER);
          it.layer.bringToFront();
        }
        mapTip.setContent(tipMun(it));
      }
      mapTip.setLatLng(e.latlng);
      if (!map.hasLayer(mapTip)) mapTip.addTo(map);
    }

    function onLayerOut(it) {
      clearTimeout(hoverClearTimer);
      if (viewMode === 'rd') {
        const rd = it.info.rd;
        hoverClearTimer = setTimeout(() => {
          if (hoveredRD === rd) clearMapHover();
        }, 50);
      } else {
        if (!isSel(it)) it.layer.setStyle(baseStyle(it));
        hoverClearTimer = setTimeout(() => {
          if (hoveredIt === it) clearMapHover();
        }, 50);
      }
    }

    function initNoronhaMini(geo) {
      const wrap = document.getElementById('mapNoronhaWrap');
      const container = document.getElementById('mapNoronha');
      if (!wrap || !container || !items[FN_KEY]) {
        if (wrap) wrap.style.display = 'none';
        return;
      }

      const fnFeature = geo.features.find(f => {
        const p = f.properties || {};
        const raw = p.name || p.nome || p.NM_MUN || '';
        const key = AT.munKey(raw) || norm(raw);
        return key === FN_KEY;
      });
      if (!fnFeature) { wrap.style.display = 'none'; return; }

      miniLayerRef = items[FN_KEY];

      miniMap = L.map(container, {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        touchZoom: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomSnap: .25,
        minZoom: 9,
        maxZoom: 14
      });

      miniLayer = L.geoJSON(fnFeature, {
        style: () => isSel(miniLayerRef) ? SELECTED : baseStyle(miniLayerRef),
        onEachFeature: (f, layer) => {
          layer.bindTooltip(function () { return tipMun(miniLayerRef); }, {
            className: 'tip', sticky: true, direction: 'top'
          });
          layer.on({
            mouseover: () => {
              if (!isSel(miniLayerRef)) layer.setStyle(HOVER);
              layer.bringToFront();
              if (miniLabel) miniLabel.bringToFront();
            },
            mouseout: () => {
              layer.setStyle(isSel(miniLayerRef) ? SELECTED : baseStyle(miniLayerRef));
            },
            click: () => ctx.onOpenMunModal(miniLayerRef)
          });
        }
      }).addTo(miniMap);

      miniMap.getContainer().addEventListener('mouseleave', () => {
        if (miniLayer) miniLayer.closeTooltip();
      });

      const { aggS } = ctx.getAgg();
      const center = miniLayer.getBounds().getCenter();
      miniLabel = L.marker(center, {
        interactive: false,
        keyboard: false,
        icon: labelIcon('mun-label', (aggS.mun[FN_KEY] || {}).total || 0)
      }).addTo(miniMap);

      miniMap.fitBounds(miniLayer.getBounds(), { padding: [12, 12], maxZoom: 12 });

      setTimeout(() => {
        miniMap.invalidateSize({ animate: false });
        miniLabel.setLatLng(miniLayer.getBounds().getCenter());
      }, 150);
    }

    function paintMiniMap() {
      if (!miniLayer || !miniLayerRef) return;
      const { aggS } = ctx.getAgg();
      miniLayer.setStyle(isSel(miniLayerRef) ? SELECTED : baseStyle(miniLayerRef));
      if (miniLabel) {
        miniLabel.setIcon(labelIcon('mun-label', (aggS.mun[FN_KEY] || {}).total || 0));
      }
    }

    function paintLegend() {
      const ST = ctx.getState();
      const el = document.getElementById('mapLegend');
      let h;
      if (colorMode === 'rd') {
        h = '<h4>Regiões</h4>' + RD_LIST.map(r => `<span class="lg-item"><i style="background:${RD_COLORS[r]}"></i>${esc(ctx.shortRD(r))}</span>`).join('');
      } else {
        h = `<h4>Apoios ${viewMode === 'rd' ? 'por região' : 'por município'}${ST.porte ? ` (recorte: ${esc(ST.porte)})` : ''}</h4><span class="lg-scale-wrap">1 <span class="lg-scale"></span> ${fmt(maxVal)}</span><span class="lg-zero"><i></i>Sem apoios no período</span>`;
      }
      h += '<span class="lg-note">Passe o mouse para destacar · clique para detalhes</span>';
      el.innerHTML = h;
    }

    function paintMap() {
      if (!map) return;
      const ST = ctx.getState();
      const { aggS } = ctx.getAgg();
      const inPorte = it => !ST.porte || it.info.porte === ST.porte;
      const vals = Object.values(items).filter(inPorte).map(valueOf);
      maxVal = Math.max(1, ...vals);
      Object.values(items).forEach(it => {
        it.layer.setStyle(isSel(it) ? (viewMode === 'rd' ? Object.assign({}, baseStyle(it), { weight: 2.6, color: '#fff' }) : SELECTED) : baseStyle(it));
        if (it.label) it.label.setIcon(labelIcon('mun-label', (aggS.mun[it.key] || {}).total || 0));
      });
      Object.entries(rdMarkers).forEach(([rd, m]) => m.setIcon(labelIcon('rd-label', (aggS.rd[rd] || {}).total || 0)));
      if (viewMode === 'municipality') { map.removeLayer(rdLabels); munLabels.addTo(map); } else { map.removeLayer(munLabels); rdLabels.addTo(map); }
      paintLegend();
      paintMiniMap();
      declutterLabels();
    }

    function clearSel() {
      selLayerKey = null; selRD = null;
      if (!map) return;
      Object.values(items).forEach(it => it.layer.setStyle(baseStyle(it)));
      paintMiniMap();
    }

    function selectMun(key, modal) {
      const it = items[key]; if (!it || !map) return;
      clearSel(); selLayerKey = key; selRD = null;
      it.layer.setStyle(SELECTED); it.layer.bringToFront();
      map.fitBounds(it.layer.getBounds(), { maxZoom: 10, padding: [30, 30] });
      paintMiniMap();
      if (modal) ctx.onOpenMunModal(it);
    }

    function selectRD(rd, modal) {
      if (!map) return;
      clearSel(); selRD = rd; selLayerKey = null;
      Object.values(items)
        .filter(x => x.info.rd === rd)
        .forEach(x => { x.layer.setStyle(Object.assign({}, baseStyle(x), { weight: 2.6, color: '#fff' })); x.layer.bringToFront(); });
      paintMiniMap();
      if (modal) ctx.onOpenRDModal(rd);
    }

    function initMap(geo) {
      map = L.map('map', {
        zoomControl: true,
        attributionControl: false,
        minZoom: 6,
        maxZoom: 13,
        zoomSnap: .25,
        zoomDelta: .5,
        maxBounds: [[-11.5, -42.5], [-5.5, -32.5]],
        maxBoundsViscosity: 1.0
      }).setView([-8.38, -37.86], 7);

      mapTip = L.tooltip({ className: 'tip', sticky: true, direction: 'top', offset: [0, -12] });

      const continent = [];
      geoLayer = L.geoJSON(geo, {
        style: () => ({ fillColor: '#1b2a47', fillOpacity: .9, color: '#3a4f7d', weight: .85 }),
        onEachFeature: (f, layer) => {
          const p = f.properties || {};
          const raw = p.name || p.nome || p.NM_MUN || '';
          const key = AT.munKey(raw) || norm(raw);
          const cad = MUN[key];
          const it = { key, layer, info: { nome: cad ? cad.nome : raw, rd: cad ? cad.rd : 'Não informada', porte: cad ? cad.porte : 'Não informado', ibge: p.id || p.codarea || '' } };
          items[key] = it;
          layer.on({
            mouseover: (e) => onLayerOver(it, e),
            mouseout:  ()  => onLayerOut(it),
            mousemove: (e) => { if (mapTip && map.hasLayer(mapTip)) mapTip.setLatLng(e.latlng); },
            click: () => viewMode === 'rd' ? selectRD(it.info.rd, true) : selectMun(it.key, true)
          });
          if (key !== FN_KEY) continent.push(layer);
          const mk = L.marker(labelPoint(layer), { interactive: false, keyboard: false, icon: labelIcon('mun-label', 0) });
          it.label = mk; munLabels.addLayer(mk);
        }
      }).addTo(map);
      const fg = L.featureGroup(continent);
      fitAllFn = () => { map.invalidateSize({ animate: false }); map.fitBounds(fg.getBounds(), { padding: [10, 10], animate: false }); };
      fitAllFn();
      setTimeout(fitAllFn, 300);
      map.on('zoomend moveend resize', declutterLabels); setTimeout(declutterLabels, 400);

      // Limpa tooltip e destaque ao sair do mapa ou trocar de tela/janela
      map.getContainer().addEventListener('mouseleave', clearMapHover);
      window.addEventListener('blur', clearMapHover);
      document.addEventListener('visibilitychange', () => { if (document.hidden) clearMapHover(); });

      const porRD = {};
      Object.values(items).forEach(it => { if (it.key !== FN_KEY) (porRD[it.info.rd] = porRD[it.info.rd] || []).push(it.layer); });
      Object.entries(porRD).forEach(([rd, ls]) => { rdMarkers[rd] = L.marker(L.featureGroup(ls).getBounds().getCenter(), { interactive: false, keyboard: false, icon: labelIcon('rd-label', 0) }); rdLabels.addLayer(rdMarkers[rd]); });
      munLabels.addTo(map);

      initNoronhaMini(geo);
    }

    async function loadAndInit() {
      try {
        const geo = await loadGeo();
        initMap(geo);
        paintMap();
      } catch (e) {
        document.getElementById('map').innerHTML = '<div class="empty-state"><h2>Não foi possível carregar o mapa</h2>As fronteiras dos municípios não foram baixadas. Verifique a conexão e recarregue a página. Os demais indicadores continuam disponíveis.</div>';
      }
      window.addEventListener('resize', () => { if (map) map.invalidateSize({ animate: false }); });
    }

    return {
      loadAndInit,
      paintMap,
      selectMun,
      selectRD,
      clearSel,
      clearHover: clearMapHover,
      fitAll: () => fitAllFn(),
      fitRD: (rd) => {
        if (!map) return;
        const ls = Object.values(items).filter(x => x.info.rd === rd).map(x => x.layer);
        if (ls.length) map.fitBounds(L.featureGroup(ls).getBounds(), { padding: [20, 20] });
      },
      clearSelIfOutOfPorte: (porte) => {
        if (selLayerKey && porte && MUN[selLayerKey] && MUN[selLayerKey].porte !== porte) {
          selLayerKey = null;
        }
      },
      resetSelection: () => { selLayerKey = selRD = null; },
      hasItem: key => !!items[key],
      getItemRD: key => (items[key] && items[key].info.rd) || null,
      getViewMode: () => viewMode,
      setViewMode: v => { viewMode = v; },
      getColorMode: () => colorMode,
      setColorMode: c => { colorMode = c; }
    };
  }

  window.ATMap = { createMapController };
})();
