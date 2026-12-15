# Fluxo e Arquitetura do Sistema — Dashboard Gestão ATM

Este documento apresenta o fluxo completo de dados, módulos e renderização do **Dashboard Gestão ATM**, desde a consulta ao banco de dados no Supabase até a exibição no navegador e geração de relatórios em PDF.

---

## 1. Arquitetura Geral e Fluxo de Dados

```mermaid
flowchart TD
    subgraph DB["☁️ Camada de Dados (Supabase)"]
        SUPA["PostgreSQL / View<br/>vw_apoio_tecnico_dashboard"]
    end

    subgraph CFG["⚙️ Configuração & Cadastro"]
        CONF["src/config/config.js<br/>(URL, Chave Pública, Cache)"]
        MUN["src/data/municipios.js<br/>(185 Municípios, RDs, Portes, Aliases)"]
        RCFG["src/config/relatorio-config.js<br/>(Estilos e Medidas PDF)"]
    end

    subgraph CORE["🧠 Núcleo Compartilhado"]
        COREJS["src/core/core.js (window.AT)<br/>• Paginação REST (1000/req)<br/>• Normalização & Grupos<br/>• Cache (sessionStorage 10min)<br/>• Filtros em 2 níveis"]
    end

    subgraph PAGES["🖥️ Controladores de Página"]
        PAINEL["src/pages/painel.js<br/>(index.html — Painel Geral)"]
        MUNI["src/pages/municipio.js<br/>(municipio.html — Consulta Municipal)"]
    end

    subgraph COMP["🧩 Componentes & Visualização"]
        MAPA["src/components/mapa-pe.js<br/>(Leaflet PE + Noronha)"]
        CRONO["src/components/cronologia.js<br/>(Cronologia de Atividades / Tabela)"]
        CHARTS["Chart.js<br/>(Evolução Mensal, Donuts, Barras)"]
    end

    subgraph PDF["📄 Relatórios PDF (Client-Side)"]
        RBASE["src/reports/relatorio-base.js<br/>(Fontes Carlito + Gráficos Offscreen)"]
        RGERAL["src/reports/relatorio-geral.js<br/>(PDF Geral)"]
        RMUN["src/reports/relatorio-municipal.js<br/>(PDF Municipal)"]
    end

    SUPA -->|"REST API (SELECT / anon)"| COREJS
    CONF --> COREJS
    MUN --> COREJS

    COREJS --> PAINEL
    COREJS --> MUNI

    PAINEL --> MAPA
    PAINEL --> CRONO
    PAINEL --> CHARTS
    MUNI --> CRONO
    MUNI --> CHARTS

    RCFG --> RBASE
    RBASE --> RGERAL
    RBASE --> RMUN
    PAINEL -->|"Dados filtrados em memória"| RGERAL
    MUNI -->|"Dados filtrados em memória"| RMUN
```

---

## 2. Fluxo de Execução no Navegador

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuário
    participant HTML as index.html / municipio.html
    participant CORE as core.js (AT)
    participant CACHE as sessionStorage
    participant SUPA as Supabase REST API
    participant UI as painel.js / municipio.js
    participant COMP as mapa-pe.js / cronologia.js / Chart.js

    U->>HTML: Acessa o painel
    HTML->>CORE: Inicializa núcleo (lê config.js e municipios.js)
    CORE->>CACHE: Verifica cache (apoio_cache_v1, TTL 10 min)
    alt Cache válido
        CACHE-->>CORE: Retorna registros em memória
    else Cache expirado ou ausente
        CORE->>SUPA: GET /rest/v1/vw_apoio_tecnico_dashboard (paginado)
        SUPA-->>CORE: JSON com registros
        CORE->>CORE: Normaliza textos, datas, municípios e categorias
        CORE->>CACHE: Salva registros normalizados
    end

    CORE-->>UI: Entrega base pronta e aplica período padrão (ano atual)
    UI->>UI: Aplica filtros (filterBase + filterGroups)
    UI->>COMP: Atualiza KPIs, Mapa, Gráficos e Cronologia/Tabela

    opt Usuário altera filtros ou busca
        U->>UI: Seleciona período, gerência, modalidade, porte ou categoria
        UI->>UI: Recalcula agregações em memória (sem nova chamada à API)
        UI->>COMP: Re-renderiza componentes
    end

    opt Usuário exporta PDF
        U->>UI: Clica em Gerar PDF
        UI->>COMP: Renderiza gráficos offscreen (relatorio-base.js)
        COMP-->>U: Baixa PDF gerado no navegador (jsPDF)
    end
```

---

## 3. Responsabilidades por Camada

| Camada | Arquivos | Papel Principal |
|---|---|---|
| **Páginas** | `index.html`, `municipio.html` | Estrutura HTML semântica, carregamento de CDNs (Leaflet, Chart.js, jsPDF) e scripts locais. |
| **Estilos** | `assets/css/apoio.css` | Tema visual, grid responsivo, sidebar retrátil e layout adaptativo (incluindo empilhamento de `.donut-box` no mobile). |
| **Configuração** | `src/config/config.js`, `src/config/relatorio-config.js` | Credenciais públicas do Supabase, nome da view/tabela, tempo de cache e identidade visual dos PDFs. |
| **Dados** | `src/data/municipios.js` | Cadastro estático dos 185 municípios de Pernambuco, RDs, portes, paleta de cores e aliases. |
| **Núcleo** | `src/core/core.js` | Busca paginada, fallback de ordenação, normalização, classificação em grupos, cache e utilitários compartilhados (`window.AT`). |
| **Componentes** | `src/components/mapa-pe.js`, `src/components/cronologia.js` | Mapa interativo Leaflet (com recorte de Fernando de Noronha) e visualização compartilhada de Cronologia/Tabela de atividades. |
| **Controladores** | `src/pages/painel.js`, `src/pages/municipio.js` | Orquestração de eventos, filtros, KPIs, gráficos e tabelas específicas de cada página. |
| **Relatórios** | `src/reports/relatorio-base.js`, `relatorio-geral.js`, `relatorio-municipal.js` | Geração de PDFs no cliente (A4 paisagem) usando os dados já filtrados em memória. |
