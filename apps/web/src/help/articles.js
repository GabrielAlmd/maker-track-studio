import en from '../i18n/resources/en';
import pt from '../i18n/resources/pt-PT';

// IDs and section keys are shared across languages and releases.
const topicDescriptions = {
  'printer-cost-mode': ['Choose hourly machine cost inputs.', 'Escolha os dados do custo horário da máquina.'],
  'filament-waste-factor': ['Understand the material estimation multiplier.', 'Compreenda o multiplicador de estimativa de material.'],
  'material-consumption': ['Record measured and estimated material quantities.', 'Registe quantidades de material medidas e estimadas.'],
  discounts: ['Understand how discounts affect the net price and profit.', 'Compreenda como os descontos afetam o preço líquido e o lucro.'],
  'margin-markup': ['Understand the two pricing methods.', 'Compreenda os dois métodos de cálculo do preço.'],
  'inventory-stock-state': ['Interpret stock balances and physical counts.', 'Interprete saldos de stock e contagens físicas.'],
  'production-completion': ['Record accepted and rejected pieces.', 'Registe peças aceites e rejeitadas.'],
  'update-channels': ['Choose eligible Desktop updates.', 'Escolha as atualizações Desktop elegíveis.'],
};
const topic = (id, category, related, keywords, guidance) => ({
  id, category, related, content: Object.fromEntries([['en', en], ['pt-PT', pt]].map(([locale, resource], index) => [locale, {
    title: resource.helpTopics[id].title,
    description: topicDescriptions[id][index],
    keywords: keywords[index],
    sections: [{ id: 'overview', body: resource.helpTopics[id].body }, { id: 'practice', body: guidance[index] }],
  }]))
});
const article = (id, category, related, english, portuguese, availability = 'shared') => ({
  id, category, related, availability,
  content: Object.fromEntries([['en', english], ['pt-PT', portuguese]].map(([locale, [title, description, keywords, body]]) => [locale, {
    title, description, keywords, sections: [{ id: 'overview', body }],
  }]))
});

export const articles = [
  article('first-print', 'gettingStarted', ['printer-cost-mode', 'material-consumption'],
    ['Record your first print', 'Set up a printer, purchase material and record a job.', 'setup start first job', 'Open Settings and review Costs & Calculations. Add a printer in Printers, then record a filament purchase in Purchases. In Print Jobs, select the printer and enter total machine time, labour, material and units for the job. Review the cost breakdown before using it for pricing.'],
    ['Registar a primeira impressão', 'Configure uma impressora, compre material e registe um trabalho.', 'início configuração trabalho primeira', 'Abra as Definições e reveja Custos e Cálculos. Adicione uma impressora em Impressoras e registe uma compra de filamento em Compras. Em Trabalhos de impressão, selecione a impressora e introduza o tempo total de máquina, mão de obra, material e unidades do trabalho. Reveja os custos antes de definir preços.']),
  topic('printer-cost-mode', 'printers', ['first-print', 'filament-waste-factor'], ['electricity wear power tariff printer', 'eletricidade desgaste potência tarifa impressora'], ['Set defaults in Settings, then review each printer’s own costs. Changing defaults later does not replace existing printer profiles.', 'Configure os valores predefinidos nas Definições e reveja os custos de cada impressora. Alterar os valores predefinidos não substitui os perfis existentes.']),
  article('models-filaments', 'models', ['material-consumption', 'inventory-stock-state'],
    ['Prepare models and materials', 'Reuse model estimates and identify filament purchases.', 'model spool colour type catalogue', 'Create a model with expected printing time and material requirements. Select the actual filament when recording a job and review the suggested quantities. Record purchases in kilograms and consumption in grams.'],
    ['Preparar modelos e materiais', 'Reutilize estimativas de modelos e identifique compras de filamento.', 'modelo bobine cor tipo catálogo', 'Crie um modelo com o tempo de impressão previsto e as necessidades de material. Selecione o filamento utilizado ao registar um trabalho e reveja as quantidades sugeridas. Registe compras em quilogramas e consumo em gramas.']),
  topic('material-consumption', 'production', ['models-filaments', 'filament-waste-factor'], ['grams supports purge measured estimated', 'gramas suportes purga medido estimado'], ['Review total material for the entire job before saving. For multiple pieces, enter the total once.', 'Reveja o material total do trabalho antes de guardar. Para várias peças, introduza o total uma única vez.']),
  topic('production-completion', 'production', ['material-consumption', 'inventory-stock-state'], ['accepted rejected attempted run', 'aceites rejeitadas tentadas execução'], ['Review the actual result of each run before completing it. Record rejected pieces even when they cannot be sold.', 'Reveja o resultado real de cada execução antes de a concluir. Registe as peças rejeitadas mesmo quando não podem ser vendidas.']),
  topic('inventory-stock-state', 'inventory', ['models-filaments', 'production-completion'], ['physical count available reserved balance', 'contagem física disponível reservado saldo'], ['Use Inventory to review material movements. Reconcile a physical count when recorded stock is uncertain.', 'Utilize o Inventário para consultar movimentos de material. Reconcilie uma contagem física quando o stock registado for incerto.']),
  topic('filament-waste-factor', 'costs', ['material-consumption', 'printer-cost-mode'], ['estimate multiplier wastage', 'estimativa multiplicador desperdício'], ['Review this factor in cost settings before creating new estimates.', 'Reveja este fator nas definições de custos antes de criar novas estimativas.']),
  topic('margin-markup', 'costs', ['filament-waste-factor', 'business-orders'], ['profit price pricing percentage', 'lucro preço percentagem'], ['Review the cost basis before choosing a pricing method. Business proposals and Quick Sale can use these concepts when the Business module is enabled.', 'Reveja a base de custo antes de escolher um método de cálculo. As propostas e vendas rápidas podem utilizar estes conceitos quando o módulo de negócio está ativo.']),
  { ...topic('discounts', 'costs', ['margin-markup', 'business-orders'], ['line order discount net price', 'desconto linha encomenda preço líquido'], ['Review both discounts and the resulting net selling price before issuing a proposal or confirming a Quick Sale.', 'Reveja ambos os descontos e o preço líquido resultante antes de emitir uma proposta ou confirmar uma venda rápida.']), availability: 'business' },
  article('business-orders', 'business', ['margin-markup', 'production-completion'],
    ['Manage customer orders', 'Plan production and track fulfilment in Business Operations.', 'customer proposal budget quick sale payment shipment', 'With Business enabled, use budgets to prepare estimates and proposals to record customer prices. Confirm agreed proposals into orders. Review accepted production, reservations, shipments and payments separately as you fulfil an order.'],
    ['Gerir encomendas de clientes', 'Planeie a produção e acompanhe a satisfação de encomendas no módulo de negócio.', 'cliente proposta orçamento venda rápida pagamento expedição', 'Com o módulo de negócio ativo, utilize orçamentos para preparar estimativas e propostas para registar preços para clientes. Confirme propostas aceites em encomendas. Reveja separadamente a produção aceite, reservas, expedições e pagamentos.'], 'business'),
  article('backups', 'settings', ['update-channels', 'first-print'],
    ['Back up your workspace', 'Keep recoverable copies of your records before updates.', 'backup restore database recovery', 'Use the backup controls in Settings to export a copy of your workspace. Keep it in a separate safe location. Review restore prompts carefully and verify that the selected backup belongs to the intended workspace before confirming.'],
    ['Criar cópias de segurança', 'Guarde cópias recuperáveis dos registos antes de atualizar.', 'cópia segurança restauro base dados recuperação', 'Utilize os controlos de cópias de segurança nas Definições para exportar uma cópia da área de trabalho. Guarde-a num local seguro separado. Leia os avisos de restauro e confirme que selecionou a cópia da área de trabalho pretendida.']),
  { ...topic('update-channels', 'settings', ['backups'], ['desktop update version release stable', 'atualização versão lançamento estável'], ['The software update controls apply to supported Desktop distributions. Self-Hosted updates are managed through the deployment. Keep a backup before updating.', 'Os controlos de atualização aplicam-se às distribuições Desktop compatíveis. As atualizações Self-Hosted são geridas na instalação. Guarde uma cópia de segurança antes de atualizar.']), availability: 'desktop' },
  article('glossary', 'glossary', ['margin-markup', 'inventory-stock-state', 'material-consumption'],
    ['Common terms', 'Understand estimates, actuals and quantities.', 'glossary definition unit cost', 'Estimate: an expected quantity or cost based on inputs. Actual: a recorded result of work performed. Unit cost: cost attributed to one piece. Available stock: recorded stock less reservations. A missing measurement is unknown; a recorded zero is a known quantity.'],
    ['Termos comuns', 'Compreenda estimativas, valores reais e quantidades.', 'glossário definição custo unitário', 'Estimativa: quantidade ou custo previsto a partir dos dados introduzidos. Real: resultado registado do trabalho efetuado. Custo unitário: custo atribuído a uma peça. Stock disponível: saldo registado menos reservas. Uma medição em falta é desconhecida; um zero registado é uma quantidade conhecida.']),
];

export function localizedArticles(locale) {
  return articles.map(({ content, ...entry }) => ({ ...entry, ...(content[locale] ?? content.en) }));
}

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function searchArticles(entries, query) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return entries;
  return entries.map(entry => {
    const fields = [entry.title, entry.keywords, entry.description, ...entry.sections.map(section => section.body)].map(normalize);
    const score = terms.reduce((sum, term) => {
      const index = fields.findIndex(field => field.includes(term));
      return index < 0 || sum < 0 ? -1 : sum + ([12, 8, 4][index] ?? 1);
    }, 0);
    return { entry, score };
  }).filter(result => result.score >= 0).sort((a, b) => b.score - a.score).map(result => result.entry);
}
