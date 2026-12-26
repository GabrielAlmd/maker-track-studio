import { Children } from 'react';

export default function PageHeader({ title, description, icon: Icon, children }) {
  return (
    <header className="page-header">
      <div className="min-w-0">
        <div className="page-heading">
          {Icon && <Icon aria-hidden="true" className="h-6 w-6 shrink-0 ui-text-secondary" />}
          <h1>{title}</h1>
        </div>
        {description && <p>{description}</p>}
      </div>
      {Children.toArray(children).length > 0 && <div className="page-header-actions">{children}</div>}
    </header>
  );
}
