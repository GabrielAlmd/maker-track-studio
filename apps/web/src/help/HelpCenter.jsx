import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BookOpen, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../contexts/featureState';
import PageHeader from '../components/ui/PageHeader';
import Modal from '../components/ui/Modal';
import { localizedArticles, searchArticles } from './articles';

const destination = (id, section = 'overview') => `/help/${id}/${section}`;

function Article({ entry, entries, section, onSelect }) {
  const { t } = useTranslation();
  const { features } = useFeatures();
  const anchor = useRef(null);
  const previous = useRef(onSelect ? entry.id : null);
  useEffect(() => {
    if (previous.current !== entry.id || !onSelect) anchor.current?.focus();
    previous.current = entry.id;
  }, [entry.id, section, onSelect]);
  return <article className="space-y-4 min-w-0">
    <h2 className="text-xl font-semibold ui-text-primary" tabIndex={-1} ref={section === 'overview' ? anchor : null}>{entry.title}</h2>
    {entry.availability && entry.availability !== 'shared' && <p className="text-sm ui-text-muted">{t(`help.availability.${entry.availability}`)}{entry.availability === 'business' && !features?.sales_orders && ` · ${t('help.disabled')}`}</p>}
    {entry.sections.map(item => <section key={item.id} id={item.id} className="space-y-2">
      <h3 ref={item.id === section && section !== 'overview' ? anchor : null} tabIndex={-1} className="font-semibold ui-text-primary">{t(`help.sections.${item.id}`)}</h3>
      <p className="whitespace-pre-line leading-relaxed ui-text-secondary">{item.body}</p>
    </section>)}
    <nav aria-label={t('help.related')} className="border-t ui-border-default pt-3 space-y-2">
      <h3 className="font-semibold ui-text-primary">{t('help.related')}</h3>
      <ul className="space-y-2">{entry.related.map(id => {
        const related = entries.find(item => item.id === id);
        return <li key={id}>{onSelect ? <button type="button" className="text-left ui-text-primary-action underline" onClick={() => onSelect(id)}>{related.title}</button> : <Link className="ui-text-primary-action underline" to={destination(id)}>{related.title}</Link>}</li>;
      })}</ul>
    </nav>
  </article>;
}

export function ContextualHelp({ topic, onClose }) {
  const { t, i18n } = useTranslation();
  const [id, setId] = useState(topic);
  const entries = localizedArticles(i18n.resolvedLanguage);
  const entry = entries.find(item => item.id === id);
  return <Modal title={t('help.title')} onClose={onClose} size="wide" focusTitle>
    <Article entry={entry} entries={entries} section="overview" onSelect={setId} />
  </Modal>;
}

export default function HelpCenter() {
  const { t, i18n } = useTranslation();
  const { features } = useFeatures();
  const { articleId, sectionId = 'overview' } = useParams();
  const [query, setQuery] = useState('');
  const entries = localizedArticles(i18n.resolvedLanguage);
  const results = searchArticles(entries, query);
  const entry = entries.find(item => item.id === articleId && item.sections.some(section => section.id === sectionId));
  const resultList = useRef(null);
  const input = useRef(null);
  function keyboard(event) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const links = [...resultList.current.querySelectorAll('a')];
    if (!links.length) return;
    event.preventDefault();
    const current = links.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? current + 1 : current - 1;
    (links[next] ?? input.current).focus();
  }
  return <div className="space-y-4">
    <PageHeader title={t('help.title')} icon={BookOpen} />
    <div className="grid gap-4 lg:grid-cols-[minmax(240px,1fr)_2fr] items-start">
      <section className="page-panel p-4 space-y-3 min-w-0" onKeyDown={keyboard}>
        <label className="block text-sm font-medium ui-text-primary" htmlFor="help-search">{t('help.search')}</label>
        <div className="relative"><Search aria-hidden="true" className="absolute left-3 top-3 h-4 w-4 ui-text-muted" /><input ref={input} id="help-search" type="search" className="w-full rounded-md border ui-border-default ui-surface-card py-2 pl-9 pr-3 text-sm ui-text-primary" value={query} onChange={event => setQuery(event.target.value)} /></div>
        <p role="status" className="text-sm ui-text-muted">{query.trim() ? t('help.results', { count: results.length }) : t('help.browse')}</p>
        <ul ref={resultList} className="max-h-[45vh] overflow-y-auto divide-y ui-border-default">
          {results.map(item => <li key={item.id} className="py-2"><Link aria-current={entry?.id === item.id ? 'page' : undefined} to={destination(item.id)} className={`block rounded p-1 ui-text-primary-action ${entry?.id === item.id ? 'ui-surface-nested' : ''}`}>
            <span className="block font-medium">{item.title}</span><span className="block text-xs ui-text-muted">{t(`help.categories.${item.category}`)}{item.availability === 'business' && !features?.sales_orders && ` · ${t('help.disabled')}`}{item.availability === 'desktop' && ` · ${t('help.availability.desktop')}`}</span>
            <span className="block text-sm ui-text-secondary line-clamp-2">{item.description}</span></Link></li>)}
        </ul>
      </section>
      <section className="page-panel p-4 min-w-0 self-start">
        {entry ? <Article entry={entry} entries={entries} section={sectionId} /> : <p className="ui-text-secondary">{t(articleId ? 'help.missing' : 'help.choose')}</p>}
      </section>
    </div>
  </div>;
}
