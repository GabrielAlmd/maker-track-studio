# Maker Track Studio v1.1.0 release notes

## English

### Production and Inventory

Plan a job as a set of physical runs. A plate can contain different models and materials. Review suggested material and time from the model or import supported slicer estimates. Start the run on the printer actually used, record measured time and material, then enter accepted and rejected quantities. Record a reprint as another run. [Production lifecycle](PRODUCTION_LIFECYCLE.md) · [Slicer formats and limits](SLICER_IMPORT.md)

Inventory records purchases, measured consumption, physical counts and accepted finished goods. Use a physical count to establish a verified stock balance after upgrading. Estimated consumption and historical piece counts cannot establish a shelf balance. Material tracking can be paused and resumed, low-stock warnings configured, and unused catalogue entries archived. Supplier details and reorder links are optional. [Inventory guide](INVENTORY_LEDGER.md) · [Model requirements](MODEL_MATERIALS.md)

### Optional Business Operations

Enable Business Operations in **Settings > Features** to prepare an internal budget, issue a priced customer proposal or PDF, and confirm the accepted revision as an order. Record a customer's rejection with a reason and time in the proposal's revision history. Plan production across printers, allocate accepted units, then reserve, ship or restock inspected returns. Orders retain agreed prices, attachments, invoice entries, payments, refunds and recorded fulfilment costs. Quick Sale supports made-to-order demand and immediate dispatch from an available lot. [Budgets](BUSINESS_BUDGETS.md) · [Proposals](BUSINESS_PROPOSALS.md) · [Quick Sale](BUSINESS_QUICK_SALE.md) · [Orders and finance](BUSINESS_PROPOSALS.md#record-invoices-and-payments)

### Costs, history and workflow improvements

- Quick Sale freezes the actual production cost of units dispatched from verified stock when captured evidence covers those units. Cost estimation is optional. If the evidence is incomplete, the agreed amount remains payable and actual cost and margin are unavailable. [Quick Sale stock dispatch](BUSINESS_QUICK_SALE.md#actual-cost-for-dispatch-from-stock)
- Compare estimates using a selected printer or an accepted-unit-weighted mix. A 60:40 mix at €1.51 and €1.31 gives €1.43 per unit. Starting a run captures the physical printer’s rates. Actual costs use recorded production evidence, including measured waste. [Printer costs](PRINTER_PROFILES.md)
- Budgets and Quick Sales share calculation rules. A margin is a fraction of selling price. A markup is a fraction of cost. An €8 cost gives €10.00 at 20% margin or €9.60 at 20% markup. Order discounts and mixed-run costs retain residual cents when allocated. Historical accepted prices stay frozen. [Cost contracts and worked examples](architecture/REGRESSION_GATES_V1_1.md)
- Reports distinguish estimates from actual costs. Incomplete evidence can leave profitability unavailable. Retrying a committed production or fulfilment operation reuses its recorded result. Stale revisions require review before another save. [Reports and exports](REPORT_EXPORT.md)
- Search catalogue entries from forms, reuse prior purchase details, and review suggested model materials or commercial prices before saving. Supported forms offer opt-in local draft recovery. A recovered draft still needs review and submission. [Workflow contracts](architecture/CANONICAL_CONTRACTS_V1_1.md)

### Integrated corrections and security

- Model filters and Catalogue usage now include linked production run items. Reports credit the printer that executed the run. Eligible legacy jobs remain available to legacy Sales. [Production lifecycle](PRODUCTION_LIFECYCLE.md)
- Dashboard, CSV and PDF agree on Business payable amounts, receipts, outstanding balances and covered profitability. Period PDFs use localized costing basis labels and wrap long labels and dates. Production cards and slicer errors use the active EN or PT-PT locale. [Reports and exports](REPORT_EXPORT.md)
- Declined proposals stay in revision history and cannot be accepted from the declined state. Workspace replacement verifies a recovery ZIP within the restore limits before replacing data. Desktop diagnostics preserve supported stable, preview and development version identifiers. [Proposals](BUSINESS_PROPOSALS.md) · [SQLite recovery](SQLITE_RECOVERY.md) · [Diagnostics](DIAGNOSTICS.md)
- Updated React Router, `set-cookie-parser`, i18next and the development dependency `cross-spawn` address known advisories. [Dependency security](DEPENDENCY_SECURITY.md)

### Upgrade, backup and recovery

Follow these steps when upgrading from v1.0.1.

1. Export a full ZIP under **Settings → Data & Backups**. Retain the prior installer or complete portable directory. For Self-Hosted, record the old image digest and retain cold copies of all persistent volumes, including TLS storage.
2. Close the running application. On Windows x64, upgrade the installer installation in place or extract the portable ZIP into a fresh directory. On Linux x64, extract the archive into a fresh directory. For Self-Hosted, use the published Linux AMD64 or ARM64 image pinned by digest. Obtain packages and checksums from the [official releases](https://github.com/GabrielAlmd/maker-track-studio/releases).
3. Open the migrated workspace twice. Compare existing printer, material and order records, accepted terms, attachments and settings with your pre-upgrade records. Review opening stock before using new reservations or dispatching goods.
4. For recovery, stop the application and preserve the upgraded workspace separately. Start the previous compatible build with a separate workspace and restore the **pre-upgrade** ZIP, or keep a separate copy of the upgraded volumes and restore the complete pre-upgrade volume set with the previous container digest. The restored workspace contains transactions through the backup date. ZIP format 1 now carries backup schema 27. [SQLite recovery](SQLITE_RECOVERY.md) · [Self-Hosted recovery](SELF_HOSTED.md)

### Desktop updates and limitations

v1.0.1 users install v1.1.0 manually. The Desktop update manager checks official GitHub releases on Stable, RC, Beta or Alpha channels, downloads the compatible package and verifies SHA-256. It can verify a recovery backup before closing for manual installation. A checksum verifies the bytes against the release metadata. Installation is manual because the updater cannot verify an independent publisher identity. Offline use continues with the installed version. Self-Hosted upgrades use Compose. [Desktop installation and updates](../apps/desktop/README-DISTRIBUTION.md#english)

Development packages from local, pull request and manual workflow builds show a version such as `1.1.0-dev` or `1.1.0-rc.2.dev` in the sidebar. Update those packages manually. Official packages use the exact protected release tag version, such as `1.1.0` or `1.1.0-rc.2`. [Build versioning](../apps/desktop/README.md)

Slicer support covers specific text G-code summaries and Bambu-style 3MF plate layouts. Review unmapped models, quantities, material and time before saving. [Supported imports](SLICER_IMPORT.md)

### Self-Hosted LAN

Use Self-Hosted only on a trusted LAN, through its authenticated HTTPS proxy, with one SQLite owner. Install and upgrade with Compose using the exact published image digest. Keep the API private and router port forwarding disabled. Desktop and Self-Hosted exchange data through explicit backups. [LAN deployment](LAN_SECURITY.md)

## Português (Portugal)

A v1.1.0 permite planear várias placas, registar a impressora realmente utilizada, medir o consumo de filamento e distinguir peças aceites de peças rejeitadas. O inventário regista compras, contagens físicas, reservas e expedições. Ao atualizar, faça uma contagem inicial antes de utilizar o stock histórico.

Ative o módulo opcional de Operações Comerciais para preparar orçamentos, emitir propostas em PDF, confirmar encomendas, afetar produção e registar pagamentos ou reembolsos. A recusa de uma proposta fica no histórico da revisão, com o motivo e a hora do registo. A Venda Rápida permite produzir por encomenda ou expedir de um lote disponível. As condições aceites ficam guardadas. Os custos estimados podem usar uma combinação de impressoras ponderada pela quantidade de peças aceites.

Na Venda Rápida a partir de stock verificado, a expedição fixa o custo real de produção das unidades expedidas quando existem dados de custo completos para essas unidades. A estimativa de custo é opcional. Se faltarem dados, o valor acordado continua a ser o valor a pagar e o custo real e a margem real ficam indisponíveis. [Expedição de stock na Venda Rápida (em inglês)](BUSINESS_QUICK_SALE.md#actual-cost-for-dispatch-from-stock)

### Correções integradas e segurança

- Os filtros por modelo e a utilização no catálogo incluem os itens associados às execuções de produção. Os relatórios atribuem o custo à impressora que executou o trabalho. Os trabalhos antigos elegíveis continuam disponíveis nas vendas do fluxo anterior. [Ciclo de produção (em inglês)](PRODUCTION_LIFECYCLE.md)
- O painel e os relatórios CSV e PDF apresentam os mesmos valores a pagar, recebimentos, saldos em aberto e rentabilidade das operações com custos apurados. Os PDF de período traduzem os critérios de custo e ajustam as designações longas e as datas. Os cartões de produção e os erros de importação usam o idioma ativo, em inglês ou português de Portugal. [Relatórios e exportações (em inglês)](REPORT_EXPORT.md)
- As propostas recusadas ficam no histórico e não podem ser aceites a partir desse estado. Antes de substituir dados, a aplicação verifica uma cópia ZIP de recuperação dentro dos limites de restauro. Os diagnósticos Desktop preservam os identificadores válidos das versões estáveis, de pré-lançamento e de desenvolvimento. [Propostas (em inglês)](BUSINESS_PROPOSALS.md) · [Recuperação SQLite (em inglês)](SQLITE_RECOVERY.md) · [Diagnósticos (em inglês)](DIAGNOSTICS.md)
- As atualizações de React Router, `set-cookie-parser`, i18next e da dependência de desenvolvimento `cross-spawn` corrigem vulnerabilidades conhecidas. [Segurança das dependências (em inglês)](DEPENDENCY_SECURITY.md)

### Atualização, cópia de segurança e recuperação

Antes de atualizar a partir da v1.0.1, exporte uma cópia ZIP completa em **Definições → Dados e cópias de segurança** e guarde o instalador anterior ou a pasta completa da versão portátil. No servidor local, registe o identificador SHA-256 da imagem anterior e copie todos os volumes, incluindo o armazenamento TLS, com os serviços parados.

Feche a aplicação e instale manualmente a nova versão. No Windows, atualize a instalação ou extraia o ZIP portátil para uma pasta nova. No Linux, extraia o arquivo para uma pasta nova. Abra o espaço de trabalho migrado duas vezes e confira os registos, condições aceites, anexos, definições e o stock inicial.

Para recuar, pare a aplicação e preserve os dados atualizados. Restaure o ZIP anterior à atualização num espaço de trabalho separado com a versão compatível. No servidor local, preserve os volumes atualizados em separado e restaure o conjunto completo dos volumes anteriores com o identificador SHA-256 da imagem anterior. O formato ZIP 1 inclui o esquema de cópia de segurança 27. [Recuperação SQLite (em inglês)](SQLITE_RECOVERY.md) · [Recuperação do servidor local (em inglês)](SELF_HOSTED.md)

### Atualizações Desktop

O gestor de atualizações Desktop consulta as versões oficiais do GitHub nos canais Estável, RC, Beta ou Alfa, descarrega o pacote compatível e verifica-o por SHA-256. Pode verificar uma cópia de recuperação antes de fechar a aplicação para a instalação manual. Pode continuar a trabalhar sem ligação. O SHA-256 confirma que o pacote corresponde à soma publicada. A instalação é manual porque a aplicação não consegue verificar de forma independente a identidade do editor. Obtenha o instalador ou o ZIP para Windows x64 e o arquivo para Linux x64 nas [versões oficiais](https://github.com/GabrielAlmd/maker-track-studio/releases). [Instalação e recuperação](../apps/desktop/README-DISTRIBUTION.md#português)

A barra lateral identifica os pacotes de desenvolvimento com uma versão como `1.1.0-dev` ou `1.1.0-rc.2.dev`. Atualize esses pacotes manualmente. Os pacotes oficiais usam a versão exata da etiqueta de lançamento protegida, como `1.1.0` ou `1.1.0-rc.2`. [Versões de compilação (em inglês)](../apps/desktop/README.md)

A importação aceita resumos G-code de texto específicos e disposições de placas 3MF compatíveis com Bambu. Reveja os modelos por associar, as quantidades, o material e o tempo antes de guardar. [Formatos de importação (em inglês)](SLICER_IMPORT.md)

### Servidor em LAN

Utilize o servidor apenas numa LAN de confiança, através do proxy HTTPS autenticado e com uma única instância responsável pela base de dados SQLite. Instale e atualize com Compose e com o identificador SHA-256 exato da imagem oficial para Linux AMD64 ou ARM64. Mantenha a API privada e o encaminhamento de portas do router desativado. Transfira dados entre Desktop e o servidor através de cópias de segurança explícitas. [Instalação em LAN (em inglês)](LAN_SECURITY.md)
