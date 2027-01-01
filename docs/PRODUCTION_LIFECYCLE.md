# Production lifecycle (INV-03)

[Read in English](#english) · [Ler em português](#português)

## English

1. In **Print Jobs > Plan production**, add a run for each physical plate.
   Enter its models and quantities, or [import slicer estimates](SLICER_IMPORT.md).
2. Save the plan. Reopen it and start the run on the printer you use.
3. Record actual time, labor, measured material and the accepted and rejected
   pieces. Complete, fail or cancel the run.
4. Add a new run for a physical reprint. Check accepted pieces and measured
   consumption in [Inventory](INVENTORY_LEDGER.md).

This workflow is available in both distributions with Business Operations
disabled. **Add Print Job** creates a legacy record with unverified output.
Use a [physical count](INVENTORY_LEDGER.md#physical-stock-reconciliation)
to establish the current stock balance.

### States and quantities

- `planned → in_progress | cancelled`
- `in_progress → completed | failed | cancelled`
- Terminal executions cannot reopen, change quantities/materials or be deleted.
  Their source IDs remain available for Inventory and commercial references.
- Every item has positive planned units, with attempted at most planned and
  accepted + rejected at most attempted. Terminal counts must reconcile exactly.
- Failed/cancelled runs accept zero units. Their measured material remains
  consumed. Estimated grams never represent recorded physical consumption.
- Material weights are finite, positive and at most 1e9 grams. Included waste
  stays part of the total; the existing financial waste factor is cost-only.
- Completing a verified catalog item credits its accepted pieces to Inventory.
  See [finished goods](INVENTORY_LEDGER.md#finished-goods) for source tracing,
  reservations, dispatch and stock reconciliation.

Terminal runs retain their original output and source IDs. Use a new run to
record a reprint and a physical count to reconcile a shelf discrepancy.

### API contract

`POST /v2/production/jobs`, `GET /v2/production/jobs/:id`, and
`PUT /v2/production/jobs/:id` expose an aggregate. Writes contain:

```json
{
  "operation_id": "UUID generated once for this save attempt",
  "expected_revision": 0,
  "printer_id": "existing printer UUID",
  "print_date": "2026-11-17T00:00:00Z",
  "runs": [{
    "status": "planned",
    "labor_hours": 0,
    "print_time_minutes": null,
    "items": [{"planned": 2, "attempted": 0, "accepted": 0, "rejected": 0}],
    "materials": []
  }]
}
```

New runs/items/materials omit IDs; Go generates UUIDs. Subsequent writes send
the returned stable IDs and latest job revision. Responses contain job ID,
revision, run/item/material IDs and the operation ID. The same operation and
payload returns the exact committed response, including after backup restore.
Reusing the operation with changed content or a stale revision returns 409.
Omitting an existing run/item/material, supplying another parent's ID, or
changing terminal execution data also returns 409 without partial writes.
All reads/checks/writes and the replay record share SQLite's writer transaction.

Runs contain at most 100 items and 100 material rows, jobs at most 100 runs.
Counts and durations are bounded at 1e9, labor at 1e6 hours. Planned runs may
contain estimated material only and no actual time/labor. Blank duration is
unknown, distinct from measured zero. A job's printer is fixed after creation.
Recorded material cannot be erased or reduced after execution starts.

The current single-model API remains supported for legacy records. Reads of
new jobs expose `workflow_version: 2`, `legacy_write_supported: false`, revision,
no singular model ID and an accepted-unit total in the legacy count projection.
Their legacy job/material mutations are rejected. Core UI opens the run editor;
legacy Sales allocation cannot use their null singular model. #23 owns the
run-item allocation adapter and mixed-model financial attribution. Existing
commercial snapshots and legacy cost behavior remain unchanged.

In **Print Jobs**, select a model in **Filters** or search by its Catalogue
name to find legacy jobs and Production v2 runs linked to that model. A mixed
plate appears once in the results for each of its linked models. **Models**
uses the same links for the **Print Jobs** count and usage filters, including
planned and terminal runs. See the [Catalogue model usage contract](architecture/CANONICAL_CONTRACTS_V1_1.md#catalogue-model-usage-and-print-job-history).

### Migration, backups and rollback

Startup and older-backup restore create one synthetic `legacy_unverified`
run and item for each historical job. The original job and material IDs, reported
quantities and material links are preserved. Accepted output and opening stock
require verification.

Backup restore validates production relationships and restores runs, items,
material links and retry receipts in one transaction. The `core_production`
marker in `module_versions` lets older builds detect an incompatible workspace
independently of Business module composition.

See [SQLite recovery](SQLITE_RECOVERY.md#compatibility-and-upgrade-procedure)
for the schema history and [backup and recovery](SUPPORT.md) for rollback steps.

### Slicer estimates (INV-10)

See [supported slicer imports](SLICER_IMPORT.md) for editable plate/model and
material estimates. Runs now expose nullable `estimated_time_minutes`, separate
from actual time. Backup schema 19 adds this nullable column without changing
historical values or IDs; older backups restore it as unknown.

## Português

1. Em **Trabalhos de Impressão → Planear produção**, adiciona uma execução por placa física. Introduz os modelos e as quantidades ou [importa estimativas do slicer](SLICER_IMPORT.md).
2. Guarda o plano. Volta a abri-lo e inicia a execução na impressora que vais usar.
3. Regista o tempo real, a mão de obra, o material medido e as peças aceites e rejeitadas. Conclui a execução ou marca-a como falhada ou cancelada.
4. Adiciona uma execução para cada reimpressão física. Consulta as peças aceites e o consumo medido no [Inventário](INVENTORY_LEDGER.md#português).

Este fluxo está disponível nas duas distribuições mesmo com as Operações de Negócio desativadas. **Adicionar trabalho de impressão** cria um registo no formato anterior, com produção por verificar. Usa uma [contagem física](INVENTORY_LEDGER.md#reconciliação-do-stock-físico) para estabelecer o saldo atual.

### Estados e quantidades

- `planned → in_progress | cancelled`
- `in_progress → completed | failed | cancelled`
- As execuções em estado final conservam os IDs de origem usados pelo Inventário e pelas referências comerciais. Ficam bloqueadas para reabertura, alterações de quantidades ou materiais e eliminação.
- Cada artigo tem uma quantidade planeada positiva. A quantidade tentada é, no máximo, a planeada. A soma de aceites e rejeitadas é, no máximo, a tentada. No estado final, as contagens têm de coincidir exatamente.
- As execuções falhadas ou canceladas aceitam zero unidades. O material medido continua consumido. Os gramas estimados ficam fora do consumo físico registado.
- Os pesos dos materiais são finitos, positivos e limitados a 1e9 gramas. O desperdício medido faz parte do total. O fator financeiro de desperdício só afeta o custo.
- Ao concluir um artigo de catálogo verificado, as peças aceites entram no Inventário. Consulta [produtos acabados](INVENTORY_LEDGER.md#produtos-acabados) para rastrear a origem, reservar, expedir e reconciliar o stock.

Para registar uma reimpressão, cria uma execução. Para reconciliar uma divergência na prateleira, regista uma contagem física.

### Contrato da API

`POST /v2/production/jobs`, `GET /v2/production/jobs/:id` e `PUT /v2/production/jobs/:id` expõem um agregado. Os pedidos de escrita incluem:

```json
{
  "operation_id": "UUID gerado uma vez para esta tentativa",
  "expected_revision": 0,
  "printer_id": "UUID de uma impressora existente",
  "print_date": "2026-11-17T00:00:00Z",
  "runs": [{
    "status": "planned",
    "labor_hours": 0,
    "print_time_minutes": null,
    "items": [{"planned": 2, "attempted": 0, "accepted": 0, "rejected": 0}],
    "materials": []
  }]
}
```

As novas execuções, artigos e materiais omitem IDs. O Go gera os UUIDs. Nas escritas seguintes, envia os IDs devolvidos e a última revisão do trabalho. A resposta inclui o ID e a revisão do trabalho, os IDs das execuções, artigos e materiais e o ID da operação. A repetição da mesma operação com o mesmo conteúdo devolve a resposta original, inclusive após restaurar uma cópia. Reutilizar a operação com dados diferentes ou uma revisão desatualizada devolve 409. Omitir um elemento existente, usar o ID de outro agregado ou alterar dados de uma execução em estado final também devolve 409, sem escritas parciais. As leituras, validações, escritas e o registo de repetição usam a mesma transação de escrita do SQLite.

Cada execução aceita até 100 artigos e 100 linhas de material. Cada trabalho aceita até 100 execuções. As contagens e durações têm limite de 1e9 e a mão de obra de 1e6 horas. Execuções planeadas só aceitam materiais estimados e deixam por preencher o tempo e a mão de obra reais. Uma duração vazia significa desconhecida, enquanto zero é uma medição. A impressora é fixa após a criação. Depois do início da execução, o material registado fica protegido contra eliminação ou redução.

A API de modelo único continua a aceitar registos no formato anterior. As leituras de trabalhos novos expõem `workflow_version: 2`, `legacy_write_supported: false`, a revisão e o total aceite no campo de contagem antigo. O ID de modelo único fica vazio. As operações de alteração de trabalhos e materiais da API anterior são rejeitadas para estes trabalhos. A interface principal abre o editor de execuções. A alocação do módulo Vendas anterior fica indisponível para o modelo único vazio. A tarefa #23 abrange o adaptador de alocação por artigo da execução e a atribuição financeira das placas mistas. Os valores comerciais históricos e o cálculo de custos anterior são preservados.

Em **Trabalhos de Impressão**, escolhe um modelo em **Filtros** ou pesquisa pelo nome de catálogo. Os resultados incluem registos antigos e execuções de Produção v2 ligadas ao modelo. Uma placa mista aparece uma vez ao pesquisar qualquer um dos seus modelos. **Modelos** usa as mesmas ligações na contagem e nos filtros de utilização, incluindo execuções planeadas e em estado final. Consulta o [contrato de utilização dos modelos](architecture/CANONICAL_CONTRACTS_V1_1.md#catalogue-model-usage-and-print-job-history).

### Migração, cópias de segurança e reversão

No arranque e ao restaurar uma cópia anterior, a aplicação cria uma execução e um artigo sintéticos `legacy_unverified` para cada trabalho histórico. Os IDs originais do trabalho e dos materiais, as quantidades declaradas e as ligações aos materiais são preservados. A produção aceite e o stock inicial exigem verificação.

O restauro valida as relações e recupera execuções, artigos, ligações a materiais e recibos de repetição numa única transação. O marcador `core_production` em `module_versions` permite que versões antigas detetem um espaço incompatível, independentemente dos módulos de Negócio.

Consulta a [recuperação do SQLite](SQLITE_RECOVERY.md#compatibility-and-upgrade-procedure) para o histórico do esquema e [cópias de segurança](SUPPORT.md#português) para os passos de reversão.

### Estimativas do slicer (INV-10)

Consulta as [importações suportadas](SLICER_IMPORT.md) para editar estimativas por placa, modelo e material. As execuções expõem `estimated_time_minutes`, que admite um valor vazio e é independente do tempo real. O esquema 19 das cópias adiciona a coluna sem alterar valores ou IDs históricos. Cópias antigas restauram-na como desconhecida.
