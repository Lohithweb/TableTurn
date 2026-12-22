import { ORDER_SOURCES, type OrderSource } from '../types/order';
type Props = { value: OrderSource; onChange: (value: OrderSource) => void; disabled: boolean };
export default function OrderSource({ value, onChange, disabled }: Props) {
  return (
    <fieldset className="source-field" disabled={disabled}>
      <legend>Order source</legend>
      <div className="source-grid">
        {ORDER_SOURCES.map(source => (
          <label key={source.value} className={'source-option' + (value === source.value ? ' selected' : '')}>
            <input type="radio" name="source" value={source.value} checked={value === source.value}
              onChange={() => onChange(source.value)} />
            <span>{source.label}</span>
          </label>
        ))}
      </div>
      <p className="hint">Source classification only; no dine-in workflow.</p>
    </fieldset>
  );
}
