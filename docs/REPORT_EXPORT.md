# Reports and CSV data export

[Read in English](#english) · [Ler em português](#português)

## English

The desktop application offers **Reports & Data Export** in the main navigation. A full export is a portable record archive. A period report is an analytical archive. Neither ZIP can be imported as a desktop backup; use **Settings → Data & Backups** for restoration.

Period reports can also be saved as a PDF. The PDF is a printable summary and monthly trend table for the selected categories, generated from the same SQLite snapshot and calculations as the CSV report. Each page carries the Maker Track Studio logo and app name, and the PDF metadata identifies the app. It uses the application's English or Portuguese interface language and a bundled Inter font for UTF-8 text. Metric identifiers are mapped to explicit report labels, printer IDs resolve to the printer names in that report snapshot, and values use localized units and currency formatting. PDF dates use the selected locale (`Jan 2, 2006` in English, `02/01/2006` in Portuguese); period boundaries, generated times, and monthly grouping use UTC, which is stated in the PDF. CSV dates and numeric values remain canonical and locale-independent. The PDF does not contain underlying records; choose the CSV ZIP when those records are needed. Full data export remains ZIP only.

The PDF summary shows localized basis labels (Actual, Recorded, Estimated and Snapshot in English, and Real, Registado, Estimado and Histórico in PT-PT). Monthly tables display the full localized month and year. Tables align values to the right, wrap text at word boundaries where it fits, and repeat their headings on continuation pages. Exceptionally long catalogue labels may break within a word or end in an ellipsis. Use the CSV ZIP to recover the full label.

### Archive contract

The ZIP contains UTF-8 CSV files and `manifest.json`. `format_version` and `schema_version` are both `1`. The manifest also records the application name and version, UTC creation timestamp, mode, included datasets, and, for reports, selected categories and inclusive calendar dates. CSV headers are stable lowercase `snake_case` identifiers. Empty datasets still contain a header row. IDs are the original UUIDs. Null values are empty cells; an empty stored string also becomes an empty cell, so a consumer needing that distinction should use the SQLite backup.

Timestamps are ISO 8601 UTC values. Dates are interpreted on the UTC calendar. Money is in EUR (`EUR_cents` for integer cent fields); the manifest records the currency. Numeric values use a period as decimal separator and no thousands separator. Text beginning with a spreadsheet formula character (`=`, `+`, `-`, `@`), after leading whitespace, receives a leading apostrophe so spreadsheet software treats it as text. Remove that apostrophe only in a trusted data processing environment.

The full export includes every stored record in the datasets below, with no date filter. `app_config.csv` contains only recognized application configuration keys; unknown keys may contain secrets and are excluded. Diagnostic logs and temporary runtime files are not application records and are never included. Printer notes, order notes, and expense descriptions may contain personal information, so review archives before sharing them.

| CSV | Columns | Relationships and units |
| --- | --- | --- |
| `printers.csv` | `id,name,manufacturer,model,notes,is_default,is_archived,cost_config,created_at,updated_at` | `cost_config` is the stored JSON map. |
| `filaments.csv` | `id,brand,type,color,avg_price,personal_score,times_used,times_purchased,created_at,updated_at` | `avg_price` is currency per kg. |
| `filament_purchases.csv` | `id,filament_id,price,amount,purchase_date,created_at,updated_at` | `filament_id` → filaments; `amount` is kg; `price` is total currency units. |
| `models.csv` | `id,name,image_url,material_weight,print_time,waste_material,is_multicolor,created_at,updated_at` | Weights are grams; time is minutes. |
| `model_material_requirements.csv` | `id,model_id,position,material_type,color,part_weight_g,waste_weight_g,preferred_filament_id,source_tool` | Position is zero-based within the model. Weights are per finished unit in grams. Empty waste means unknown. The optional preferred filament ID links to the catalogue. |
| `print_jobs.csv` | `id,printer_id,printer_cost,model_id,print_date,units_printed,labor_hours,print_time_minutes,created_at,updated_at` | Nullable IDs → printers/models. `printer_cost` is historical JSON; time is minutes. |
| `print_job_filaments.csv` | `id,print_job_id,filament_id,weight_used,created_at,updated_at` | IDs → print jobs/filaments; `weight_used` is grams. |
| `sales_channels.csv` | `id,name,notes,is_archived,created_at,updated_at` | Channel names and metadata. |
| `sales_orders.csv` | `id,reference,order_date,sales_channel_id,fulfilment_status,payment_status,packaging_cost_cents,shipping_cost_cents,platform_fee_cents,other_cost_cents,notes,production_cost_cents,total_cost_cents,net_profit_cents,margin_basis_points,created_at,updated_at` | Nullable channel ID → channels. Monetary fields are integer cents. Cost, profit, and margin fields are frozen snapshots when recorded. |
| `sales_order_items.csv` | `id,sales_order_id,model_id,model_name_snapshot,quantity,unit_price_cents,created_at,updated_at` | Order ID → orders; nullable model ID → models. Price is cents per unit. |
| `sales_order_allocations.csv` | `id,sales_order_item_id,print_job_id,units_allocated,production_cost_cents,created_at,updated_at` | Item ID → items; nullable job ID → print jobs. Cost is cents. |
| `app_config.csv` | `key,value,type,created_at,updated_at` | Only managed keys. `printer_equipment_costs` stores dated equipment expenses as JSON. |
| `equipment_expenses.csv` | `report_index,description,date,amount,category` | Flattened equipment expenses from `printer_equipment_costs`; entries have no persistent IDs. Dates can be empty. |

### Period reports

Monthly, quarterly, yearly, and custom ranges are inclusive on the displayed dates and implemented as `[start 00:00 UTC, day after end 00:00 UTC)`. Only selected categories appear. `summary.csv` has `category,metric,value,unit,kind`, where `kind` is `recorded`, `estimated`, or `snapshot`. `trends.csv` has `month,category,metric,value,unit,kind` and groups recorded activity by UTC calendar month; it contains no rows for months without recorded activity.

- Print jobs use `print_date`. Cost coverage identifies jobs without enough evidence. Legacy estimates retain the historical calculation rules and are reported separately from recorded actual production costs. Verified run costs use captured physical printer rates and captured valuations for measured material.
- Materials use the linked job's `print_date`. Consumption totals group by material type in grams. Consumed material cost is explicitly estimated from the current filament average price, since a historical per-job purchase price is not stored. The catalogue CSV is included as lookup data.
- Filament purchases use `purchase_date`. Recorded expenditure and quantity come from purchase rows. Dated equipment expenses from `printer_equipment_costs` appear in `equipment_expenses.csv` and the summary; undated entries cannot be placed in a period.
- Sales use `order_date`. The existing `sales/completed_order_*` figures cover the legacy completed-order metric, using discounted line revenue and frozen cost and profit. The additional `business_v2` rows show current terms, payments, refunds, balance, dispatch and returns for V2 orders dated in the period. Compare `covered_orders` with `orders` before using covered profit. Empty cost, profit or margin cells indicate unavailable values. Monthly rows use the order month even when a payment or return happened later. See the [Business reconciliation contract](architecture/BUSINESS_V1_1.md#bus-15-financial-reconciliation).
- Printer usage counts each job once by its `print_date` in the period summary and monthly trends, including the PDF. A job with a captured run printer is credited to that physical printer. All runs on a job use the same physical printer. An unstarted or legacy job without a captured run printer uses its assigned printer, and a job without either assignment appears in the unassigned group. The printer catalogue is included to resolve IDs.
- Recent app events are optional and use the diagnostics logger's sanitized in-memory buffer from the current run only (up to 200 recent events). `application_events.csv` has `timestamp,level,event,component`; `summary.csv` reports the exported count. Retained diagnostic files, request IDs, messages, and free-form details are never exported. There is no historical activity database.

Catalogues without an event date (`models`, `model_material_requirements`, `filaments`, `printers`, `sales_channels`) are included in full when their category is selected. Their presence in a report does not imply activity within its period. Legacy job counts remain unverified. New print_runs and print_run_items datasets expose lifecycle, provenance and accepted/rejected output; print_jobs appends workflow_version/revision, and material rows append run identity and measurement provenance. Sales orders have no completion timestamp. Historical diagnostic files remain under their own privacy and retention rules and are excluded from this format.

`equipment_expenses.csv` uses `report_index,description,date,amount,category`; its index identifies a row within that report, not a persistent ID. Expenses are currently stored within the `printer_equipment_costs` configuration value.

### Compatibility

Consumers should select files by name and columns by header. Future incompatible CSV changes require a new `schema_version`; archive structure changes require a new `format_version`. Full export never runs reporting calculations and does not modify the source database. The implementation reads a consistent SQLite snapshot and writes a temporary ZIP before presenting the file.


The full CSV archive appends `product_url` to `filaments.csv` and
`supplier`, `supplier_reference` and `purchase_url` to
`filament_purchases.csv`. Other columns keep their existing positions. Supplier
text uses the same spreadsheet formula escaping as other exported text.

Production estimate totals sum the official rounded job costs. Coverage is
shown by the counts of jobs with and without a calculable estimate. The
separate current-average material valuation includes recorded grams and
excludes planned measurements. If some recorded materials lack a price, the
summary reports the count of unvalued rows alongside the available subtotal.

## Português

Na aplicação Desktop, abre **Relatórios e Exportação de Dados**. A exportação completa é um arquivo portátil dos registos. O relatório por período é um arquivo para análise. Para restaurar dados na aplicação, usa a cópia criada em **Definições → Dados e Cópias de Segurança**. Os ZIP de exportação e relatório destinam-se à consulta.

Os relatórios por período também podem ser guardados em PDF. O PDF contém um resumo e uma tabela de tendências mensais para as categorias selecionadas. Usa o mesmo instantâneo SQLite e os mesmos cálculos do CSV. Cada página mostra o logótipo e o nome Maker Track Studio. Os metadados identificam a aplicação. O idioma segue a interface (inglês ou português) e a fonte Inter incluída suporta UTF-8. Os identificadores das métricas aparecem como etiquetas explícitas. Os IDs das impressoras são resolvidos para os nomes do instantâneo. As unidades e a moeda são formatadas segundo o idioma. As datas do PDF usam o formato local (`Jan 2, 2006` ou `02/01/2006`). Os limites do período, as horas de geração e o agrupamento mensal seguem UTC, indicado no PDF. As datas e números CSV mantêm o formato canónico, independente do idioma. Para obter os registos de base, escolhe o ZIP CSV. A exportação completa existe apenas em ZIP.

O resumo PDF distingue **Real**, **Registado**, **Estimado** e **Histórico** (Actual, Recorded, Estimated e Snapshot em inglês). As tendências apresentam o nome completo do mês e o ano. As tabelas alinham valores à direita, partem o texto entre palavras quando há espaço e repetem cabeçalhos nas páginas seguintes. Etiquetas particularmente longas podem ser cortadas a meio de uma palavra ou terminar em reticências. O ZIP CSV conserva a etiqueta completa.

### Contrato do arquivo

O ZIP contém CSV em UTF-8 e `manifest.json`. `format_version` e `schema_version` são ambos `1`. O manifesto regista o nome e a versão da aplicação, a hora de criação em UTC, o modo, os conjuntos incluídos e, nos relatórios, as categorias selecionadas e as datas inclusivas. Os cabeçalhos CSV usam identificadores estáveis em `snake_case` minúsculo. Conjuntos vazios mantêm a linha de cabeçalho. Os IDs são os UUIDs originais. Uma célula vazia pode representar um valor nulo ou texto vazio. Usa a cópia SQLite se precisares dessa distinção.

As marcas temporais seguem ISO 8601 em UTC e as datas usam o calendário UTC. A moeda é EUR (`EUR_cents` para campos em cêntimos inteiros), indicada no manifesto. Os números usam ponto decimal e omitem separador de milhares. Se o texto, após espaços iniciais, começar por `=`, `+`, `-` ou `@`, recebe um apóstrofo inicial para a folha de cálculo o tratar como texto. Retira-o apenas num ambiente de processamento de confiança.

A exportação completa inclui todos os registos dos conjuntos abaixo, sem filtro de data. `app_config.csv` contém apenas chaves de configuração reconhecidas. Chaves desconhecidas podem conter segredos e são excluídas. Registos de diagnóstico e ficheiros temporários também ficam de fora. Antes de partilhar um arquivo, revê notas de impressoras, encomendas e descrições de despesas, que podem conter dados pessoais.

| CSV | Colunas | Relações e unidades |
| --- | --- | --- |
| `printers.csv` | `id,name,manufacturer,model,notes,is_default,is_archived,cost_config,created_at,updated_at` | `cost_config` é o mapa JSON guardado. |
| `filaments.csv` | `id,brand,type,color,avg_price,personal_score,times_used,times_purchased,created_at,updated_at` | `avg_price` é o preço por kg. |
| `filament_purchases.csv` | `id,filament_id,price,amount,purchase_date,created_at,updated_at` | `filament_id` liga ao filamento. `amount` usa kg e `price` é o preço total. |
| `models.csv` | `id,name,image_url,material_weight,print_time,waste_material,is_multicolor,created_at,updated_at` | Pesos em gramas e tempo em minutos. |
| `model_material_requirements.csv` | `id,model_id,position,material_type,color,part_weight_g,waste_weight_g,preferred_filament_id,source_tool` | A posição no modelo começa em zero. Pesos por peça acabada, em gramas. Desperdício vazio significa desconhecido. O filamento preferido opcional liga ao catálogo. |
| `print_jobs.csv` | `id,printer_id,printer_cost,model_id,print_date,units_printed,labor_hours,print_time_minutes,created_at,updated_at` | IDs opcionais ligam à impressora e ao modelo. `printer_cost` é JSON histórico. Tempo em minutos. |
| `print_job_filaments.csv` | `id,print_job_id,filament_id,weight_used,created_at,updated_at` | IDs ligam ao trabalho e filamento. `weight_used` usa gramas. |
| `sales_channels.csv` | `id,name,notes,is_archived,created_at,updated_at` | Nomes e metadados dos canais. |
| `sales_orders.csv` | `id,reference,order_date,sales_channel_id,fulfilment_status,payment_status,packaging_cost_cents,shipping_cost_cents,platform_fee_cents,other_cost_cents,notes,production_cost_cents,total_cost_cents,net_profit_cents,margin_basis_points,created_at,updated_at` | O ID opcional liga ao canal. Valores monetários em cêntimos inteiros. Custos, lucro e margem são fixados quando registados. |
| `sales_order_items.csv` | `id,sales_order_id,model_id,model_name_snapshot,quantity,unit_price_cents,created_at,updated_at` | O ID da encomenda liga à encomenda e o ID opcional do modelo liga ao modelo. Preço em cêntimos por unidade. |
| `sales_order_allocations.csv` | `id,sales_order_item_id,print_job_id,units_allocated,production_cost_cents,created_at,updated_at` | O ID do artigo liga ao artigo da encomenda. O ID opcional de trabalho liga ao trabalho de impressão. Custo em cêntimos. |
| `app_config.csv` | `key,value,type,created_at,updated_at` | Apenas chaves geridas. `printer_equipment_costs` guarda despesas de equipamento com data em JSON. |
| `equipment_expenses.csv` | `report_index,description,date,amount,category` | Despesas provenientes de `printer_equipment_costs`, sem IDs persistentes. As datas podem estar vazias. |

### Relatórios por período

Os intervalos mensais, trimestrais, anuais e personalizados incluem as datas indicadas. São implementados como `[início 00:00 UTC, dia seguinte ao fim 00:00 UTC)`. Só aparecem as categorias selecionadas. `summary.csv` contém `category,metric,value,unit,kind`, sendo `kind` igual a `recorded`, `estimated` ou `snapshot`. `trends.csv` contém `month,category,metric,value,unit,kind` e agrupa a atividade por mês UTC. Os meses sem atividade ficam de fora.

- **Trabalhos de impressão.** Usam `print_date`. A cobertura identifica trabalhos sem evidência suficiente. Estimativas antigas conservam as regras históricas e aparecem separadas dos custos reais registados. Execuções verificadas usam as taxas registadas da impressora física e as valorizações capturadas do material medido.
- **Materiais.** Usam a `print_date` do trabalho associado. O consumo é agrupado em gramas por tipo de material. Como o preço histórico de compra por trabalho é desconhecido, a valorização do consumo é estimada pelo preço médio atual do filamento. O CSV do catálogo serve de referência.
- **Compras de filamento.** Usam `purchase_date` e os valores das linhas de compra. As despesas de equipamento com data em `printer_equipment_costs` aparecem em `equipment_expenses.csv` e no resumo. Entradas sem data ficam fora do período.
- **Vendas.** Usam `order_date`. As métricas `sales/completed_order_*` cobrem as encomendas concluídas no formato anterior, com receita de linha após desconto e custo e lucro fixados. As linhas `business_v2` mostram condições atuais, pagamentos, reembolsos, saldo, expedição e devoluções de encomendas V2 datadas no período. Compara `covered_orders` com `orders` antes de usar o lucro coberto. Células vazias de custo, lucro ou margem indicam valores indisponíveis. O mês é o da encomenda, mesmo quando o pagamento ou a devolução ocorre mais tarde. Consulta o [contrato de reconciliação financeira](architecture/BUSINESS_V1_1.md#bus-15-financial-reconciliation).
- **Utilização de impressoras.** Cada trabalho conta uma vez pela `print_date`, no resumo e nas tendências, incluindo o PDF. Uma impressora física capturada recebe o crédito de todas as execuções desse trabalho. Um trabalho antigo ou ainda por iniciar usa a impressora atribuída quando não existe uma impressora capturada. Na ausência de ambas, entra no grupo sem atribuição. O catálogo de impressoras permite resolver os IDs.
- **Eventos recentes.** São opcionais e usam apenas o buffer sanitizado do diagnóstico da sessão atual, com até 200 eventos. `application_events.csv` contém `timestamp,level,event,component` e `summary.csv` indica o total exportado. Ficheiros de diagnóstico retidos, IDs de pedidos, mensagens e detalhes livres ficam de fora. A aplicação não guarda uma base histórica de atividade.

Os catálogos sem data de evento (`models`, `model_material_requirements`, `filaments`, `printers`, `sales_channels`) são incluídos por inteiro quando a categoria é selecionada. A sua presença não comprova atividade no período. Contagens de trabalhos antigos continuam por verificar. `print_runs` e `print_run_items` expõem ciclo de vida, origem e produção aceite ou rejeitada. `print_jobs` acrescenta versão do fluxo e revisão. As linhas de material acrescentam a identificação da execução e a proveniência da medição. As encomendas não têm data de conclusão. Os ficheiros históricos de diagnóstico seguem as suas próprias regras de privacidade e retenção e ficam fora deste formato.

Em `equipment_expenses.csv`, `report_index,description,date,amount,category` incluem um índice de linha válido só nesse relatório. As despesas são guardadas na configuração `printer_equipment_costs`.

### Compatibilidade

Seleciona os ficheiros pelo nome e as colunas pelo cabeçalho. Uma alteração incompatível nos CSV exige uma nova `schema_version`. Uma alteração na estrutura do arquivo exige uma nova `format_version`. A exportação completa lê um instantâneo consistente do SQLite e escreve um ZIP temporário antes de o apresentar. A base de dados de origem fica intacta e o processo dispensa os cálculos de relatórios.

A exportação completa acrescenta `product_url` a `filaments.csv` e `supplier`, `supplier_reference` e `purchase_url` a `filament_purchases.csv`. As restantes colunas conservam a posição. O texto do fornecedor segue a mesma proteção contra fórmulas de folha de cálculo.

Os totais das estimativas de produção somam os custos oficiais já arredondados por trabalho. A cobertura indica quantos trabalhos têm uma estimativa calculável. A valorização separada pelo preço médio atual do material inclui gramas registados e exclui medições planeadas. Se faltar o preço de algum material registado, o resumo indica quantas linhas ficaram sem valorização, juntamente com o subtotal disponível.
