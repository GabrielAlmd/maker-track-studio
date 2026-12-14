export function FieldError({ id, children, className = 'ui-text-danger text-xs mt-1' }) {
  return typeof children === 'string' && children ? <p id={id} role="alert" className={className}>{children}</p> : null;
}

export function FormError({ children }) {
  return <FieldError className="page-form-error">{children}</FieldError>;
}
