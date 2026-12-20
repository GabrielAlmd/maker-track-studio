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
