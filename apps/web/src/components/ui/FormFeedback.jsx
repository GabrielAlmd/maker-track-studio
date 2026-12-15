export function FieldError({ id, children, className = 'field-error' }) {
  return typeof children === 'string' && children ? <p id={id} role="alert" className={className}>{children}</p> : null;
}

export function FormError({ children }) {
  return <FieldError className="page-form-error">{children}</FieldError>;
}
