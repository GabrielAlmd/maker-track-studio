import { useController } from 'react-hook-form';
import SearchableSelect from './SearchableSelect';

export default function FormSelect({ control, name, onSelect, component = SearchableSelect, ...props }) {
  const { field, fieldState } = useController({ control, name });
  const Select = component;
  return <Select {...field} invalid={fieldState.invalid} {...props} onChange={value => {
    field.onChange(value);
    onSelect?.(value);
  }} />;
}
