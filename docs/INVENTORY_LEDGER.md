# Inventory ledger

[Read in English](#english) · [Ler em português](#português)

## English

After setting up a workspace or importing history, weigh the remaining
filament and count finished pieces. In **Inventory**, choose **Record count**
for each item to verify its balance. Purchases, verified material consumption
and accepted finished goods then post their movements automatically.

Use the [count procedure](#physical-stock-reconciliation) for a discrepancy.
For available pieces and orders, see [finished goods](#finished-goods).
For catalog labels and types, see [filament types](FILAMENT_TYPES.md).

The ledger uses integer milligrams for filament and whole pieces for models.
Before an opening balance or physical count, the balance reflects recorded
changes and carries `verified: false`. Adjustments preserve the original entries
and record an audit reason.

### Local API

Submit JSON to `POST /v2/inventory/adjustments`. This example records 250.5 grams of opening stock. Substitute the catalog item's UUID and generate two stable UUIDs for the request and physical event.

```json
{
  "operation_id": "695d30ea-c86b-4273-9aca-526dfbc81088",
  "source_id": "577479b3-32d9-4aff-8f92-46abfa7cf027",
  "item_type": "filament",
  "item_id": "0bb55686-46e5-4759-aebf-4fd9c138d3fb",
  "kind": "opening",
  "quantity": 250500,
  "reason": "Opening workshop count",
  "actor": "Workshop operator"
}
```

- Use `filament` or `model`. Each item accepts one nonnegative opening quantity. Opening quantity represents stock at the start of recorded history. If movements already exist, account for those deltas when reconstructing the opening count. Later corrections use `kind: "adjustment"` and a nonzero signed quantity. Quantities and totals must fit the JavaScript safe integer range.
- A successful request returns HTTP 201 with the movement, server timestamp, sequence and balance at that sequence. Retry with the original body to recover the same receipt. Reuse of either ID with a changed body returns 409. Invalid fields return 400 and unknown items return 404. Deleting a catalog item with ledger history returns 409.
- Read `GET /v2/inventory/balances/{item_type}/{item_id}` for on-hand, reserved and available amounts, verification status, negative-stock warning and revision. Read `GET /v2/inventory/movements/{item_type}/{item_id}?after=0` for up to 100 entries oldest first. Pass the last sequence as the next cursor.
- Both runtimes use the same SQLite transaction boundary. Desktop uses the existing loopback API and Self-Hosted uses its authenticated LAN proxy. The actor is an operator-supplied audit label. Access control comes from the runtime.

### Integration and recovery

Physical movements own on-hand stock. Reservations use a separate availability contract. A hold reduces availability, release restores it, and dispatch consumes the hold and posts a physical deduction in one transaction. Consumers must check verification and revision before reserving. See the [Business architecture contract](architecture/BUSINESS_V1_1.md).

New purchases and completed/failed v2 production runs supply material events. Verified completed runs also supply finished model stock. The ledger writer participates in the source transaction. Each source line and revision needs a stable event identity across retries. Historical purchases, recorded usage and financial snapshots are preserved during upgrade. Stock is never seeded from counters or cost factors.

Schema 8 adds indexed source references to the schema 7 ledger and advances the core inventory marker to version 2. A full backup preserves posting order, identity and audit metadata. Restoring a pre-ledger archive begins with an empty ledger. Before downgrading, use the pre-upgrade backup with its matching build. See [SQLite recovery](SQLITE_RECOVERY.md).

### Automatic material postings (INV-05)

Purchase `amount` stays in kilograms in the existing API. New individual and batch purchases post `round(amount × 1,000,000)` milligrams. Values rounding to zero or exceeding the safe integer range are rejected. Price/date-only edits and identical PUT retries do not post again. Quantity edits append the difference; changing filament compensates the old identity and credits the new one. Deletion compensates the posted contribution and retains audit history. Source records and all movements commit or roll back together.

Completing, failing or cancelling an in-progress v2 run posts `-round(weight_used × 1,000)` for each **verified** material row. `weight_used` includes physical waste, which is not added again. The financial waste factor and model weight do not affect stock. In-progress runs, unstarted cancellations, estimates and legacy-unverified records do not deduct stock. Terminal runs are immutable; both operation retries and later commands retaining those runs avoid duplicate deductions. Unrecorded actuals remain estimated/unverified; no zero actual is invented. A physical opening count verifies the ledger baseline, not missing production measurements.

Movement `source_key` is `purchase:<purchase UUID>` or `material:<PrintJobFilament UUID>`. Automatic kinds are `purchase`, `consumption` and `compensation`; the adjustment endpoint cannot forge these. Source/event identities and source keys survive backup/restore, including after a purchase is deleted. Existing manual movements retain empty source keys.

`GET /filaments?page=1&low_stock=true` selects active, tracked filaments with warnings enabled and a verified balance at or below their configured threshold.

### Physical stock reconciliation

After an upgrade or historical import, count each material in milligrams or each finished model in whole pieces. Read the item's balance and keep its revision while counting. Submit the observed total to `POST /v2/inventory/adjustments` with fresh operation and source UUIDs. For example, an operator who weighs 250.5 g and reads revision 17 would submit this request.

```json
{
  "operation_id": "73d7d2bc-032d-4a92-95cb-5dbb9a963ea8",
  "source_id": "81cdf374-fa37-4e86-bc74-a7cb4a86622c",
  "item_type": "filament",
  "item_id": "0bb55686-46e5-4759-aebf-4fd9c138d3fb",
  "kind": "count",
  "counted_quantity": 250500,
  "expected_revision": 17,
  "reason": "Weighed remaining PLA",
  "actor": "Workshop operator"
}
```

Use revision 0 for an item with no movements. Supply both count fields explicitly, including for an empty shelf. Omit `quantity`; the server records the signed difference. If the prior on-hand value was 300000 mg, the movement is −49500 mg and verified on-hand becomes 250500 mg. A matching count still records verification. A later recount uses the latest revision. Both the observed total and the signed difference must fit the ledger's safe integer range.

On a lost response, repeat the identical request to retrieve its original receipt, including after restoring a backup. A stale revision returns 409. Refresh the balance and confirm the count against any intervening movements before submitting a new event. Historical purchases, job material rows, and reported production units retain their provenance. Subsequent startup and archive restore preserve posted movements and their IDs without replaying these records.

### Inventory screen and thresholds (INV-07)

Inventory is always available in the core navigation, including with Business disabled.
Open **Inventory → Materials** for a paginated catalogue. Search the material
name or filter by brand, type, color and stock status. Sort by any of the three
catalogue fields. Physical ledger movements determine the on-hand, reserved and
available amounts. An unverified material shows its recorded changes in
**Details** until a physical count verifies the balance. Paused materials show
that tracking is off and retain their history.

Open **Details** to change lifecycle settings or the warning threshold, record
the total counted grams with a reason and an operator, and review movement
history. Counts use the displayed ledger revision. Concurrent movements require
reloading and recounting, and an identical retry keeps its operation identifiers.
History shows the local date and time, signed quantity, source, reason and
operator in ledger order. **Load more movements** continues after the last shown
entry, and retry resumes from the same entry. Use **Finished goods** in the same
workspace to see on-hand, reserved and available pieces and record shelf counts.

Set a per-material warning threshold in grams (zero by default). Verified stock
at or below the threshold warns on Inventory and Dashboard. Print planning also
compares selected material estimates with available stock, without blocking or
posting deductions. Finished-goods reservations use the Inventory contract below.

`GET /v2/inventory/materials` returns material identity, `threshold_mg` and the
existing balance projection. A request without query parameters returns the
original array. List requests use `page`, `pageSize` (1–100), `sort`
(`brand`, `type`, `color`), and `direction` (`asc`, `desc`). Optional
`search`, `brand`, `type` and `color` match literal substrings.
`status` accepts `tracked`, `untracked`, `archived`, `unverified` or
`low_stock`. The low-stock filter includes verified, tracked and unarchived
materials with warnings enabled and available stock at or below their threshold.
List requests return `{items, total, page, page_size}`. This read path requires
no SQLite or backup format migration, and rolling back the UI needs no data conversion.

`PUT /v2/inventory/thresholds/:id` accepts
`{"threshold_mg": 100000}`: a required nonnegative safe integer in milligrams.
It returns 204, 400 for invalid input, or 404 for an unknown identity.

The additive `filaments.stock_threshold_mg` column defaults to zero. Backup schema
10 includes thresholds and rejects schema-10 archives missing that column;
older accepted archives restore with zero thresholds. IDs, financial history and
ledger data remain unchanged. Older app versions reject schema-10 backups;
retain a pre-upgrade backup for rollback and restore it with the older binary.

### Finished goods

Select the catalog model for each output on a planned run. When you complete
the run, each accepted quantity posts once to that model in whole pieces. A
mixed plate credits each item separately. Rejected pieces, failed runs and
commercial orders contribute zero. Uncatalogued output remains in production
history until an explicit identity can be established. The model name alone
cannot establish that identity.

Inventory lists models with recorded movements under **Finished goods**. Use
**Count** to verify a shelf total. A count below an active hold is rejected.
Before a count, the displayed change covers recorded movements only.

`GET /v2/inventory/finished-goods` returns model IDs, names and balances.
Model movement history uses `source_key=output:<run-item UUID>` to link a
credit and all subsequent fulfilment events to its original run item.
The run item carries the parent run UUID. A completed run remains immutable.

Business integrations call `inventory.OutputAvailability` for a verified
source and `inventory.ApplyFulfilment` in the same SQLite transaction as
their own writes. Each command supplies a stable operation UUID, unique
external line-event UUID, model, run item, expected lot revision, positive
units, reason and actor. The receipt sequence becomes the next lot revision.
The reserve operation UUID identifies the hold. Dispatch operation UUIDs
identify shipments at line level. Identical retries return the original receipt.

| Kind | Reference | Physical effect |
| --- | --- | --- |
| reserve | Opaque owner UUID | Hold available accepted units |
| release | Reserve operation UUID | Release remaining held units |
| dispatch | Reserve operation UUID | Remove units from both on-hand and held |
| restock | Dispatch operation UUID | Add inspected, accepted returns to on-hand |
| reject_return | Dispatch operation UUID | Record inspected rejects against the remaining returnable units |

Both the run-item capacity and the aggregate model balance limit a hold.
A discrepancy in the historical opening balance still requires a physical
count. A multi-line shipment must use one transaction and stable per-line
event IDs. The commercial integration belongs to #26.

Schema 11 adds units and reference fields to inventory movements and advances
the core inventory marker to 4. Older movements default to zero units and an
empty reference. Upgrades and imports preserve recorded stock, IDs and
financial snapshots. Runs completed before the upgrade may already be included
in shelf counts, so historical completions are never automatically replayed.
Use the pre-upgrade backup with its original application version for rollback.

### Filament lifecycle

Open a material in Inventory to pause or resume physical tracking, mute or enable warnings, or archive or restore its catalogue entry. Each control preserves the other two settings. Archiving hides a filament from new material choices and alerts. Existing purchases, production rows, budget snapshots and their IDs remain available. Untracked active filaments remain available for costing. A zero threshold warns at zero verified stock. Use **Mute warnings** to silence threshold, negative, unknown and planning alerts.

Pausing records a zero-quantity transition in the ledger and invalidates the last verified count. Purchases and verified production usage during a pause keep their original financial and production records. New sources created during a pause contribute no stock, including on subsequent edits or retries. Existing posted purchases can still reverse outstanding credits. A quantity increase during the pause adds no credit. Resuming records another transition. Confirm a fresh shelf count before relying on the balance.

After a tracking gap, each physical count settles the earlier source contributions for that filament. Later edits apply only the change in quantity and reversals can remove only credit posted since that count. For example, if a 1 kg purchase was posted before a pause and the operator counts 400 g after resuming, deleting that purchase leaves the shelf count at 400 g. An additional tracked 100 g on that purchase can be reversed. Before the count, deletion still reverses its outstanding credit. Moving a purchase transfers only its outstanding physical credit, adjusted for any simultaneous quantity change.

Send one or more booleans to `PATCH /v2/inventory/materials/:id` using `tracking_enabled`, `warnings_enabled`, and `archived`. Include the displayed balance's `expected_revision` when changing tracking. Success returns 204. A stale transition returns 409. Reload the inventory and review the count or setting before retrying. The material list includes all three settings. During a pause, balance quantities represent historical ledger totals and `verified` is false.

Backup schema 21 retains settings and ledger transitions. Earlier databases default to active filaments with tracking and warnings enabled. Keep a pre-upgrade backup with its compatible binary for rollback.


### Supplier details and reorder links

In **Filaments**, edit a material to set its reusable product URL. The catalog
and **Inventory** material details show **Reorder** when a valid product URL is
available. In **Purchases**, select the same catalog material when buying it
from a different store. Each purchase line can store its own supplier, reference
and purchase URL. Use **Edit** in purchase history to correct those details.
Catalog URL changes leave past purchase links intact.

**Reorder** in purchase history opens that purchase's link. Desktop opens the
system browser and Self-Hosted opens a new tab. Reordering opens the link on
request and leaves purchase records and stock alone.

Use **Record New Purchase** in Inventory or Filaments to open the same
batch editor with that active filament selected. Each line shows its latest
compatible purchase. You can recover a saved draft from Purchases. Apply
details and quantity to blank fields,
then confirm the previous total price separately if the purchase details and
quantity match. Review copied details after changing supplier or filament and review a copied
price after changing the line details or quantity.
The prior date is optional and applies to the whole batch. Review the actual
date and price before recording a new purchase.

For material and finished-goods counts, select **Remember operator on this
device** to save the entered operator after a successful count. You can edit
the operator for any count or clear the remembered name. Enter the reason
separately for each count. The preference belongs to the current Desktop
installation or browser profile and stays outside SQLite backups. Recorded
operators and reasons remain part of the stock ledger and its backups.

## Português

Depois de configurar o espaço de trabalho ou importar o histórico, pesa o filamento restante e conta as peças acabadas. Em **Inventário**, escolhe **Registar contagem** para verificar o saldo de cada artigo. As compras, o consumo verificado e as peças acabadas aceites passam a gerar movimentos automaticamente.

Em caso de divergência, segue o [procedimento de contagem](#reconciliação-do-stock-físico). Para peças disponíveis e encomendas, consulta [produtos acabados](#produtos-acabados). Para etiquetas e tipos de catálogo, vê [tipos de filamento](FILAMENT_TYPES.md).

O registo usa miligramas inteiros para filamento e peças inteiras para modelos. Antes de um saldo inicial ou de uma contagem física, o saldo representa movimentos registados e apresenta `verified: false`. Os ajustes preservam os movimentos originais e incluem um motivo para auditoria.

### API local

Envia JSON para `POST /v2/inventory/adjustments`. O exemplo regista 250,5 g de saldo inicial. Substitui o UUID pelo do artigo do catálogo e gera dois UUIDs estáveis para o pedido e para o evento físico.

```json
{
  "operation_id": "695d30ea-c86b-4273-9aca-526dfbc81088",
  "source_id": "577479b3-32d9-4aff-8f92-46abfa7cf027",
  "item_type": "filament",
  "item_id": "0bb55686-46e5-4759-aebf-4fd9c138d3fb",
  "kind": "opening",
  "quantity": 250500,
  "reason": "Opening workshop count",
  "actor": "Workshop operator"
}
```

- Usa `filament` ou `model`. Cada artigo aceita um saldo inicial não negativo, representativo do início do histórico. Se existirem movimentos, considera essas diferenças ao reconstituir o saldo. Correções posteriores usam `kind: "adjustment"` e uma quantidade com sinal diferente de zero. As quantidades e os totais têm de caber no intervalo de inteiros seguros do JavaScript.
- Em caso de sucesso, a resposta HTTP 201 inclui o movimento, a hora do servidor, a sequência e o saldo nessa sequência. Repete o corpo original para obter o mesmo recibo. Reutilizar qualquer um dos IDs com um corpo diferente devolve 409. Campos inválidos devolvem 400 e artigos desconhecidos devolvem 404. Eliminar um artigo de catálogo com histórico de movimentos devolve 409.
- Consulta `GET /v2/inventory/balances/{item_type}/{item_id}` para stock físico, reservado e disponível, estado de verificação, aviso de saldo negativo e revisão. `GET /v2/inventory/movements/{item_type}/{item_id}?after=0` devolve até 100 entradas, da mais antiga à mais recente. Usa a última sequência como cursor seguinte.
- As duas distribuições usam a mesma fronteira transacional do SQLite. Desktop usa a API local em loopback e Self-Hosted usa o proxy autenticado da LAN. O operador é uma etiqueta de auditoria fornecida no pedido. O controlo de acesso pertence à distribuição.

### Integração e recuperação

Os movimentos físicos determinam o stock em mão. As reservas têm um contrato de disponibilidade próprio. Reservar reduz o disponível, libertar repõe-no e expedir consome a reserva e lança a dedução física na mesma transação. As integrações têm de verificar o estado e a revisão antes de reservar. Consulta o [contrato de arquitetura de Negócio](architecture/BUSINESS_V1_1.md).

Compras novas e execuções v2 concluídas ou falhadas geram eventos de material. Execuções concluídas e verificadas também alimentam o stock de modelos acabados. O lançamento participa na transação de origem. Cada linha e revisão da origem precisa de uma identidade de evento estável entre tentativas. As atualizações preservam compras históricas, consumo registado e valores financeiros históricos. Contadores e fatores de custo ficam fora do cálculo inicial de stock.

O esquema 8 acrescenta referências de origem indexadas ao registo do esquema 7 e avança o marcador de inventário para a versão 2. A cópia completa preserva ordem dos lançamentos, identidade e auditoria. Restaurar uma cópia anterior ao registo começa com o registo vazio. Para regressar a uma versão anterior, usa a cópia pré-atualização com a versão correspondente. Consulta [recuperação do SQLite](SQLITE_RECOVERY.md).

### Lançamentos automáticos de material (INV-05)

A API mantém `amount` das compras em quilogramas. Compras novas, individuais ou em lote, lançam `round(amount × 1,000,000)` miligramas. Quantidades arredondadas a zero ou fora do intervalo de inteiros seguros são rejeitadas. Alterar apenas preço ou data, ou repetir um PUT idêntico, dispensa um novo lançamento. Editar a quantidade acrescenta a diferença. Trocar de filamento compensa o anterior e credita o novo. Eliminar a compra compensa a contribuição lançada e mantém o histórico de auditoria. Registos de origem e movimentos são confirmados ou revertidos em conjunto.

Concluir, falhar ou cancelar uma execução v2 em curso lança `-round(weight_used × 1,000)` por linha de material **verificada**. `weight_used` já inclui desperdício físico. O fator financeiro de desperdício e o peso do modelo ficam fora do saldo. Execuções em curso, cancelamentos antes do início, estimativas e registos antigos por verificar ficam fora das deduções. Os estados finais são imutáveis. Repetir operações ou enviar pedidos posteriores que preservem essas execuções evita duplicar deduções. Valores reais por registar continuam estimados ou por verificar. A contagem inicial verifica a base do saldo e deixa por confirmar as medições de produção em falta.

A `source_key` do movimento é `purchase:<UUID da compra>` ou `material:<UUID de PrintJobFilament>`. Os tipos automáticos são `purchase`, `consumption` e `compensation`, reservados aos lançamentos automáticos. As identidades e chaves de origem sobrevivem a cópias e restauros, inclusive após eliminar uma compra. Movimentos manuais anteriores conservam a chave vazia.

`GET /filaments?page=1&low_stock=true` seleciona filamentos ativos e monitorizados, com avisos ativos e saldo verificado igual ou inferior ao limiar configurado.

### Reconciliação do stock físico

Após atualizar ou importar histórico, pesa cada material ou conta as peças inteiras de cada modelo acabado. Consulta o saldo e conserva a revisão enquanto fazes a contagem. Envia o total observado para `POST /v2/inventory/adjustments`, com UUIDs novos para a operação e para a origem. O exemplo pesa 250,5 g e usa a revisão 17.

```json
{
  "operation_id": "73d7d2bc-032d-4a92-95cb-5dbb9a963ea8",
  "source_id": "81cdf374-fa37-4e86-bc74-a7cb4a86622c",
  "item_type": "filament",
  "item_id": "0bb55686-46e5-4759-aebf-4fd9c138d3fb",
  "kind": "count",
  "counted_quantity": 250500,
  "expected_revision": 17,
  "reason": "Weighed remaining PLA",
  "actor": "Workshop operator"
}
```

Usa a revisão 0 para um artigo sem movimentos. Indica explicitamente a quantidade contada e a revisão, mesmo para uma prateleira vazia. Omite `quantity`: o servidor regista a diferença com sinal. Se antes existiam 300000 mg, o movimento é −49500 mg e o saldo verificado passa a 250500 mg. Uma contagem igual ao saldo também regista a verificação. Para recontar, usa a revisão mais recente. Tanto o total observado como a diferença têm de caber no intervalo de inteiros seguros do registo.

Se perderes a resposta, repete o pedido idêntico para obter o recibo original, inclusive após restauro. Uma revisão antiga devolve 409. Atualiza o saldo e confirma a contagem face aos novos movimentos antes de enviar outro evento. Compras históricas, linhas de material e unidades declaradas conservam a sua origem. O arranque e o restauro preservam movimentos e IDs já lançados sem repetir esses registos.

### Ecrã de inventário e limiares (INV-07)

O Inventário está sempre na navegação principal, inclusive com Negócio desativado. **Inventário → Materiais** abre o catálogo paginado. Pesquisa o material, filtra por marca, tipo, cor ou stock e ordena pelos três campos de catálogo. Os movimentos físicos determinam as quantidades em mão, reservadas e disponíveis. Sem verificação, **Detalhes** mostra os movimentos registados até uma contagem confirmar o saldo. Materiais em pausa mostram o estado da monitorização e conservam o histórico.

Abre **Detalhes** para alterar definições de ciclo de vida ou o limiar, registar os gramas contados com motivo e operador e consultar os movimentos. A contagem usa a revisão mostrada. Havendo movimentos concorrentes, atualiza e reconta. Uma repetição idêntica conserva os IDs da operação. O histórico apresenta data e hora locais, quantidade com sinal, origem, motivo e operador na ordem do registo. **Carregar mais movimentos** e a opção de repetir prosseguem a partir da última entrada. Em **Produtos acabados**, consulta quantidades em mão, reservadas e disponíveis, e regista contagens físicas.

O limiar por material usa gramas e começa a zero. Um saldo verificado igual ou inferior ao limiar avisa no Inventário e no Painel. O planeamento também compara estimativas de material com o stock disponível, sem bloquear o fluxo nem deduzir stock. As reservas de peças seguem o [contrato de produtos acabados](#produtos-acabados).

`GET /v2/inventory/materials` devolve a identidade, `threshold_mg` e a projeção de saldo existente. Sem parâmetros devolve o array original. Os pedidos de lista usam `page`, `pageSize` (1–100), `sort` (`brand`, `type`, `color`) e `direction` (`asc`, `desc`). Os filtros opcionais `search`, `brand`, `type` e `color` usam correspondência literal de segmentos. `status` aceita `tracked`, `untracked`, `archived`, `unverified` e `low_stock`. Este último inclui materiais verificados, monitorizados, por arquivar, com avisos ativos e saldo disponível igual ou inferior ao limiar. A lista devolve `{items, total, page, page_size}`. Este caminho de leitura dispensa migração do SQLite e do formato de cópia, e reverter a interface dispensa conversão.

`PUT /v2/inventory/thresholds/:id` aceita `{"threshold_mg": 100000}`, um inteiro seguro não negativo obrigatório em miligramas. Devolve 204, 400 para entrada inválida ou 404 para identidade desconhecida.

A coluna `filaments.stock_threshold_mg` assume zero. O esquema 10 das cópias requer essa coluna em arquivos do próprio esquema. Arquivos anteriores aceites restauram limiares a zero. IDs, histórico financeiro e movimentos são preservados. Versões antigas rejeitam cópias do esquema 10. Para reverter, conserva a cópia anterior e restaura-a com a versão antiga.

### Produtos acabados

Seleciona o modelo de catálogo de cada peça numa execução planeada. Ao concluir, cada quantidade aceite é lançada uma única vez em peças inteiras. Uma placa mista credita os artigos em separado. Peças rejeitadas, execuções falhadas e encomendas comerciais contribuem com zero. Produção sem entrada de catálogo fica no histórico até estabelecer explicitamente a identidade do modelo. O nome do modelo, por si só, é insuficiente.

O Inventário lista modelos com movimentos em **Produtos acabados**. Usa **Contagem** para verificar o total numa prateleira. Uma contagem inferior a uma reserva ativa é rejeitada. Antes da contagem, o saldo apresentado corresponde aos movimentos registados.

`GET /v2/inventory/finished-goods` devolve IDs, nomes e saldos. O histórico usa `source_key=output:<UUID do artigo da execução>` para ligar o crédito e os eventos de expedição e devolução ao artigo original. O artigo contém o UUID da execução. Uma execução concluída é imutável.

As integrações de Negócio chamam `inventory.OutputAvailability` para uma origem verificada e `inventory.ApplyFulfilment` na mesma transação SQLite das escritas próprias. Cada comando inclui UUID estável da operação, UUID externo único do evento de linha, modelo, artigo da execução, revisão esperada do lote, unidades positivas, motivo e operador. A sequência do recibo passa a revisão do lote. O UUID da operação de reserva identifica a retenção. Os UUIDs de expedição identificam envios por linha. Pedidos idênticos devolvem o recibo original.

| Tipo | Referência | Efeito físico |
| --- | --- | --- |
| `reserve` | UUID opaco do titular | Reserva unidades aceites disponíveis |
| `release` | UUID da operação de reserva | Liberta as unidades ainda reservadas |
| `dispatch` | UUID da operação de reserva | Deduz unidades em mão e reservadas |
| `restock` | UUID da operação de expedição | Repõe devoluções inspecionadas e aceites |
| `reject_return` | UUID da operação de expedição | Regista devoluções rejeitadas contra as unidades ainda devolvíveis |

A capacidade do artigo da execução e o saldo agregado do modelo limitam a reserva. Uma discrepância no saldo de abertura exige uma contagem física. Um envio com várias linhas usa uma transação e IDs de evento estáveis por linha. A integração comercial pertence à tarefa #26.

O esquema 11 acrescenta unidades e campos de referência aos movimentos e avança o marcador de inventário para 4. Movimentos anteriores assumem zero unidades e referência vazia. Atualizações e importações preservam stock registado, IDs e valores financeiros históricos. Execuções históricas podem já estar incluídas em contagens físicas, pelo que são excluídas do lançamento automático. Para reverter, usa a cópia anterior com a versão original.

### Ciclo de vida do filamento

No Inventário, abre um material para pausar ou retomar a monitorização física, silenciar ou ativar avisos, ou arquivar ou restaurar a entrada do catálogo. Cada opção preserva as duas restantes. Arquivar retira o filamento das novas seleções e avisos. Compras, produção, valores históricos de orçamentos e os respetivos IDs continuam disponíveis. Filamentos ativos sem monitorização continuam disponíveis para cálculo de custos. Um limiar de zero avisa quando o saldo verificado chega a zero. Usa **Silenciar avisos** para omitir alertas de limiar, saldo negativo, saldo desconhecido e planeamento.

Pausar regista uma transição de quantidade zero e invalida a contagem verificada. Compras e consumos verificados durante a pausa mantêm os registos financeiros e produtivos originais. Origens criadas em pausa ficam sem contribuição física, inclusive após edições ou repetições. Compras já lançadas podem reverter créditos em aberto. Um aumento de quantidade durante a pausa fica sem crédito. Ao retomar, regista-se outra transição. Faz uma nova contagem antes de usar o saldo.

Após uma interrupção, cada contagem fecha as contribuições anteriores desse filamento. Edições posteriores aplicam só a variação e reversões só removem créditos posteriores à contagem. Por exemplo, se uma compra de 1 kg foi lançada antes da pausa e a contagem após retoma foi de 400 g, eliminar a compra mantém os 400 g. Um acréscimo monitorizado de 100 g nessa compra pode ser revertido. Antes da contagem, eliminar a compra ainda reverte o crédito em aberto. Mudar uma compra de filamento transfere só o crédito físico em aberto, ajustado por uma eventual alteração simultânea de quantidade.

Envia um ou mais booleanos para `PATCH /v2/inventory/materials/:id` nos campos `tracking_enabled`, `warnings_enabled` e `archived`. Ao mudar a monitorização, inclui a `expected_revision` do saldo mostrado. O sucesso devolve 204 e uma transição com revisão desatualizada devolve 409. Recarrega o Inventário e revê a contagem ou definição antes de repetir. A lista inclui as três definições. Em pausa, as quantidades representam o histórico e `verified` fica falso.

O esquema 21 das cópias preserva as definições e transições. Bases antigas começam com filamentos ativos, monitorização e avisos ligados. Conserva uma cópia anterior e a versão compatível para reverter.

### Fornecedores e ligações para voltar a comprar

Em **Filamentos**, edita o material para guardar o URL reutilizável do produto. O catálogo e os detalhes no Inventário mostram a opção de voltar a comprar quando existe um URL válido. Em **Compras**, usa o mesmo material para compras noutra loja. Cada linha pode ter fornecedor, referência e URL próprios. Corrige estes dados através de **Editar** no histórico. Alterar o URL do catálogo preserva as ligações das compras anteriores.

A opção de voltar a comprar no histórico abre a ligação da compra, no navegador do sistema em Desktop ou num novo separador em Self-Hosted. A abertura deixa os registos e o stock intactos.

Escolhe **Registar nova compra** no Inventário ou em Filamentos para abrir o editor de lote com esse filamento ativo selecionado. Cada linha mostra a compra compatível mais recente. Podes recuperar um rascunho guardado em Compras. Aplica os dados e a quantidade aos campos vazios. Confirma o preço total anterior em separado quando os detalhes e a quantidade coincidirem. Revê os dados copiados ao mudar de fornecedor ou filamento e revê o preço copiado se alterares os detalhes ou a quantidade. A data anterior é opcional e aplica-se ao lote. Confirma a data e o preço efetivos antes de registar.

Nas contagens de materiais e produtos acabados, a opção de memorizar o operador neste dispositivo guarda o nome depois de uma contagem bem-sucedida. Podes editar o operador de cada contagem ou limpar o nome memorizado. Indica o motivo separadamente em cada contagem. A preferência pertence à instalação Desktop ou ao perfil do navegador e fica fora das cópias SQLite. Os operadores e motivos registados fazem parte do registo de stock e das respetivas cópias.
