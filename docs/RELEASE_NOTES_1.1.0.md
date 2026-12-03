# Maker Track Studio v1.1.0 release notes

Draft for the upcoming release. v1.0.1 remains the [published stable release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.0.1). The changes below are in the candidate source. Final qualification and publication are pending. [Qualification record](RELEASE_READINESS_1.1.0.md)

## Production and Inventory

Plan a job as a set of physical runs. A plate can contain different models and materials. Review suggested material and time from the model or import supported slicer estimates. Start the run on the printer actually used, record measured time and material, then enter accepted and rejected quantities. Record a reprint as another run. [Production lifecycle](PRODUCTION_LIFECYCLE.md) · [Slicer formats and limits](SLICER_IMPORT.md)

Inventory records purchases, measured consumption, physical counts and accepted finished goods. Use a physical count to establish a verified stock balance after upgrading. Estimated consumption and historical piece counts cannot establish a shelf balance. Material tracking can be paused and resumed, low-stock warnings configured, and unused catalogue entries archived. Supplier details and reorder links are optional. [Inventory guide](INVENTORY_LEDGER.md) · [Model requirements](MODEL_MATERIALS.md)

## Optional Business Operations

Enable Business Operations in **Settings > Features** to prepare an internal budget, issue a priced customer proposal or PDF, and confirm the accepted revision as an order. Record a customer's rejection with a reason and time in the proposal's revision history. Plan production across printers, allocate accepted units, then reserve, ship or restock inspected returns. Orders retain agreed prices, attachments, invoice entries, payments, refunds and recorded fulfilment costs. Quick Sale supports made-to-order demand and immediate dispatch from an available lot. [Budgets](BUSINESS_BUDGETS.md) · [Proposals](BUSINESS_PROPOSALS.md) · [Quick Sale](BUSINESS_QUICK_SALE.md) · [Orders and finance](BUSINESS_PROPOSALS.md#record-invoices-and-payments)

## Costs, history and workflow improvements

- Quick Sale freezes the actual production cost of units dispatched from verified stock when captured evidence covers those units. Cost estimation is optional. If the evidence is incomplete, the agreed amount remains payable and actual cost and margin are unavailable. [Quick Sale stock dispatch](BUSINESS_QUICK_SALE.md#actual-cost-for-dispatch-from-stock)
- Compare estimates using a selected printer or an accepted-unit-weighted mix. A 60:40 mix at €1.51 and €1.31 gives €1.43 per unit. Starting a run captures the physical printer’s rates. Actual costs use recorded production evidence, including measured waste. [Printer costs](PRINTER_PROFILES.md)
- Budgets and Quick Sales share calculation rules. A margin is a fraction of selling price. A markup is a fraction of cost. An €8 cost gives €10.00 at 20% margin or €9.60 at 20% markup. Order discounts and mixed-run costs retain residual cents when allocated. Historical accepted prices stay frozen. [Cost contracts and worked examples](architecture/REGRESSION_GATES_V1_1.md)
- Reports distinguish estimates from actual costs. Incomplete evidence can leave profitability unavailable. Retrying a committed production or fulfilment operation reuses its recorded result. Stale revisions require review before another save. [Reports and exports](REPORT_EXPORT.md)
- Search catalogue entries from forms, reuse prior purchase details, and review suggested model materials or commercial prices before saving. Supported forms offer opt-in local draft recovery. A recovered draft still needs review and submission. [Workflow contracts](architecture/CANONICAL_CONTRACTS_V1_1.md)

## Upgrade from v1.0.1

Use these steps when v1.1.0 artifacts are published. Use a disposable workspace for candidate testing.

1. Export a full ZIP under **Settings → Data & Backups**. Retain the prior installer or complete portable directory. For Self-Hosted, record the old image digest and retain cold copies of all persistent volumes, including TLS storage.
2. Close the running application. On Windows x64, upgrade the installer installation in place or extract the portable ZIP into a fresh directory. On Linux x64, extract the archive into a fresh directory. For Self-Hosted, use the published Linux AMD64 or ARM64 image pinned by digest. Obtain packages and checksums from the [official releases](https://github.com/GabrielAlmd/maker-track-studio/releases).
3. Open the migrated workspace twice. Compare existing printer, material and order records, accepted terms, attachments and settings with your pre-upgrade records. Review opening stock before using new reservations or dispatching goods.
4. For recovery, stop the application and preserve the upgraded workspace separately. Start the previous compatible build with a separate workspace and restore the **pre-upgrade** ZIP, or keep a separate copy of the upgraded volumes and restore the complete pre-upgrade volume set with the previous container digest. The restored workspace contains transactions through the backup date. ZIP format 1 now carries backup schema 27. [SQLite recovery](SQLITE_RECOVERY.md) · [Self-Hosted recovery](SELF_HOSTED.md)

## Desktop updates and limitations

v1.0.1 users install v1.1.0 manually. The Desktop update manager checks official GitHub releases on Stable, RC, Beta or Alpha channels, downloads the compatible package and verifies SHA-256. It can verify a recovery backup before closing for manual installation. A checksum verifies the bytes against the release metadata. Installation is manual because the updater cannot verify an independent publisher identity. Offline use continues with the installed version. Self-Hosted upgrades use Compose. [Desktop installation and updates](../apps/desktop/README-DISTRIBUTION.md)

Development packages from local, pull request and manual workflow builds show a version such as `1.1.0-dev` or `1.1.0-rc.2.dev` in the sidebar. Update those packages manually. Official packages use the exact protected release tag version, such as `1.1.0` or `1.1.0-rc.2`. [Build versioning](../apps/desktop/README.md)

The shared frontend build uses updated React Router and cookie parser dependencies. The build tool lockfile also uses a patched `cross-spawn`. [Dependency security and qualification](DEPENDENCY_SECURITY.md)

Slicer support covers specific text G-code summaries and Bambu-style 3MF plate layouts. Review unmapped models, quantities, material and time before saving. LAN deployments require an authenticated HTTPS proxy and one SQLite owner. Desktop and Self-Hosted exchange data through explicit backups. [Supported imports](SLICER_IMPORT.md) · [LAN deployment](LAN_SECURITY.md)

## Resumo em português

Notas provisórias. A v1.0.1 é a versão estável publicada. A qualificação e a publicação da v1.1.0 estão pendentes.

A v1.1.0 permite planear várias placas, registar a impressora realmente utilizada, medir o consumo de filamento e distinguir peças aceites de peças rejeitadas. O inventário regista compras, contagens físicas, reservas e expedições. Ao atualizar, faça uma contagem inicial antes de utilizar o stock histórico.

Ative o módulo opcional de Operações Comerciais para preparar orçamentos, emitir propostas em PDF, confirmar encomendas, afetar produção e registar pagamentos ou reembolsos. A recusa de uma proposta fica no histórico da revisão, com o motivo e a hora do registo. A Venda Rápida permite produzir por encomenda ou expedir de um lote disponível. As condições aceites ficam guardadas. Os custos estimados podem usar uma combinação de impressoras ponderada pela quantidade de peças aceites.

Na Venda Rápida a partir de stock verificado, a expedição fixa o custo real de produção das unidades expedidas quando existem dados de custo completos para essas unidades. A estimativa de custo é opcional. Se faltarem dados, o valor acordado continua a ser o valor a pagar e o custo real e a margem real ficam indisponíveis. [Expedição de stock na Venda Rápida (em inglês)](BUSINESS_QUICK_SALE.md#actual-cost-for-dispatch-from-stock)

Quando a v1.1.0 for publicada, exporte uma cópia ZIP e guarde o instalador anterior. Feche a aplicação e instale manualmente a nova versão. No servidor local, guarde também o identificador da imagem e uma cópia dos volumes com os serviços parados. Confira os registos após o arranque. Para recuar, preserve os dados atualizados e restaure a cópia anterior com a versão compatível num espaço separado.

O gestor de atualizações Desktop consulta os canais oficiais, verifica o pacote por SHA-256 e pode preparar uma cópia de recuperação. A instalação é manual. São suportados o instalador e o ZIP para Windows x64, o arquivo para Linux x64 e o servidor em LAN para Linux AMD64/ARM64. [Instalação e recuperação](../apps/desktop/README-DISTRIBUTION.md)

A barra lateral identifica os pacotes de desenvolvimento com uma versão como `1.1.0-dev`. Atualize esses pacotes manualmente. Os pacotes oficiais usam a versão exata da etiqueta de lançamento protegida. A v1.1.0 inclui correções de segurança nas dependências do frontend e das ferramentas de compilação. [Segurança das dependências](DEPENDENCY_SECURITY.md)
