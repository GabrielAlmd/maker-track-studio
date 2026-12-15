export default function SectionHeader({ id, title, description, children, as = 'h2', divided = false }) {
  const Heading = as;
  return <header className={divided ? 'section-header section-header-divided' : 'section-header'}>
    <div className="min-w-0">
      <Heading id={id}>{title}</Heading>
      {description && <p>{description}</p>}
    </div>
    {children}
  </header>;
}
