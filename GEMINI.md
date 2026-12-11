# Regras do Projeto — Dashboard Gestão ATM

## 1. Fluxo obrigatório de Git e GitHub (CRÍTICO)
- **NUNCA** edite código, faça commit ou dê `git push` diretamente na branch `main` (ela publica em produção).
- Antes de qualquer alteração, verifique `git status` e `git branch`, atualize a `main` local (`git checkout main && git pull`) se estiver limpa e crie uma nova branch descritiva:
  - Nova funcionalidade: `feat/<descricao-curta>`
  - Correção de bug: `fix/<descricao-curta>`
  - Refatoração/organização: `refactor/<descricao-curta>`
  - Documentação/configuração: `docs/<descricao-curta>`
- Apresente um plano curto antes de alterar múltiplos arquivos.
- **Após editar os arquivos, pare e aguarde confirmação explícita do usuário** para testar localmente antes de rodar `git add`, `git commit` e `git push -u origin <branch>`.
- Nunca execute `git push --force`, `git reset --hard` ou comandos destrutivos sem autorização expressa.

## 2. Arquitetura Atual do Repositório
- Aplicação web estática em HTML, CSS e JavaScript vanilla (sem build nem back-end próprio).
- Estrutura do repositório:
  - Raiz: `index.html` (painel geral), `municipio.html` (consulta municipal), `README.md`, `GEMINI.md`
  - `assets/css/`: `apoio.css` (estilos)
  - `src/config/`: `config.js` (configuração Supabase), `relatorio-config.js` (configuração visual dos PDFs)
  - `src/data/`: `municipios.js` (cadastro dos 185 municípios, RDs, portes e aliases)
  - `src/core/`: `core.js` (núcleo compartilhado)
  - `src/components/`: `mapa-pe.js` (mapa Leaflet de Pernambuco e mini-mapa de Fernando de Noronha), `cronologia.js` (componente compartilhado de Cronologia/Tabela de atividades)
  - `src/pages/`: `painel.js` (lógica de `index.html`), `municipio.js` (lógica de `municipio.html`)
  - `src/reports/`: `relatorio-base.js` (base compartilhada), `relatorio-municipal.js` (PDF municipal), `relatorio-geral.js` (PDF geral)
- Dados: `src/core/core.js` consulta a view `vw_apoio_tecnico_dashboard` no Supabase via API REST usando `src/config/config.js`, lê o cadastro dos 185 municípios de `src/data/municipios.js` e faz normalização, cache, filtros e agregações no navegador.
- Bibliotecas via CDN: Leaflet (mapas), Chart.js (gráficos), jsPDF e jspdf-autotable (relatórios PDF gerais e municipais no cliente).

## 3. Diretrizes de Código e Segurança
- **Segurança:** jamais inserir chaves privilegiadas (`service_role`, tokens pessoais ou chaves de API de IA) no código, HTML ou arquivos versionados. O front-end deve usar apenas a chave pública (`anon`/`publishable`) protegida por RLS no Supabase.
- **Responsividade:** preservar a legibilidade e o redimensionamento de grids, tabelas, mapa e gráficos em telas desktop e mobile.
- **Relatórios PDF:** manter intactos o layout e os filtros dos PDFs gerais e municipais ao modificar estado ou filtros da interface.
- **Escopo enxuto:** aplicar apenas o que foi pedido, seguindo o padrão visual e de nomenclatura já adotado nos arquivos atuais.
