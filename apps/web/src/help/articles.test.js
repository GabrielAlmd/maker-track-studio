import { articles, localizedArticles, searchArticles } from './articles';
import en from '../i18n/resources/en';
import pt from '../i18n/resources/pt-PT';

it('resolves every contextual topic and related destination in both locales', () => {
  const ids = articles.map(entry => entry.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const resource of [en, pt]) {
    for (const id of Object.keys(resource.helpTopics)) expect(ids).toContain(id);
  }
  for (const entry of articles) {
    expect(entry.content.en.sections.map(section => section.id)).toEqual(entry.content['pt-PT'].sections.map(section => section.id));
    for (const [locale, resource] of [['en', en], ['pt-PT', pt]]) {
      const content = entry.content[locale];
      expect(content.title.trim()).not.toBe('');
      expect(content.description.trim()).not.toBe('');
      expect(content.keywords.trim()).not.toBe('');
      expect(new Set(content.sections.map(section => section.id)).size).toBe(content.sections.length);
      for (const section of content.sections) {
        expect(resource.help.sections[section.id]).toBeTruthy();
        expect(section.body.trim()).not.toBe('');
      }
    }
    for (const related of entry.related) expect(ids).toContain(related);
  }
  expect(localizedArticles('fr')).toEqual(localizedArticles('en'));
});

it('ranks title matches, searches content and handles accents and empty queries', () => {
  const portuguese = localizedArticles('pt-PT');
  expect(searchArticles(portuguese, 'CONSUMO DE MATERIAL')[0].id).toBe('material-consumption');
  expect(searchArticles(portuguese, 'contagem fisica')[0].id).toBe('inventory-stock-state');
  const english = localizedArticles('en');
  expect(searchArticles(english, 'margin markup')[0].id).toBe('margin-markup');
  expect(searchArticles(english, 'discounts')[0].id).toBe('discounts');
  expect(searchArticles(portuguese, 'descontos')[0].id).toBe('discounts');
  expect(searchArticles(english, '  ')).toEqual(english);
  expect(searchArticles(english, '<script>')).toEqual([]);
});

it('keeps the expanded discounts guide labelled as Business help in both locales', () => {
  for (const locale of ['en', 'pt-PT']) {
    const discounts = localizedArticles(locale).find(article => article.id === 'discounts');
    expect(discounts.availability).toBe('business');
    expect(discounts.sections.some(section => section.id === 'example')).toBe(true);
  }
});

it('indexes the new task guides in both supported languages', () => {
  for (const [locale, queries] of [['en', ['weighted reference', 'recovery ZIP', 'quick sale', 'period report']], ['pt-PT', ['referência ponderada', 'ZIP de recuperação', 'venda rápida', 'relatório de período']]]) {
    const entries = localizedArticles(locale);
    for (const query of queries) expect(searchArticles(entries, query).length).toBeGreaterThan(0);
  }
});
