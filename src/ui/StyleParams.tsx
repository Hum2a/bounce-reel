import type { StyleParam } from '../styles';

interface StyleParamsProps {
  params: StyleParam[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  disabled?: boolean;
}

/** Renders the active style's `StyleParam[]` controls from the registry. */
export function StyleParams({ params, values, onChange, disabled }: StyleParamsProps) {
  if (params.length === 0) return null;

  return (
    <div className="style-params">
      {params.map((param) => {
        const value = values[param.key] ?? param.default;

        if (param.type === 'toggle') {
          return (
            <label key={param.key} className="toggle">
              <input
                type="checkbox"
                checked={Boolean(value)}
                disabled={disabled}
                onChange={(e) => onChange(param.key, e.target.checked)}
              />
              <span>{param.label}</span>
            </label>
          );
        }

        if (param.type === 'select') {
          return (
            <label key={param.key} className="field">
              <span>{param.label}</span>
              <select
                value={String(value)}
                disabled={disabled}
                onChange={(e) => onChange(param.key, e.target.value)}
              >
                {(param.options ?? []).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          );
        }

        if (param.type === 'color') {
          return (
            <label key={param.key} className="field colour-field">
              <span>{param.label}</span>
              <input
                type="color"
                value={String(value)}
                disabled={disabled}
                onChange={(e) => onChange(param.key, e.target.value)}
              />
            </label>
          );
        }

        if (param.type === 'text') {
          return (
            <label key={param.key} className="field">
              <span>{param.label}</span>
              <input
                type="text"
                value={String(value)}
                disabled={disabled}
                onChange={(e) => onChange(param.key, e.target.value)}
              />
            </label>
          );
        }

        // range
        return (
          <label key={param.key} className="field slider">
            <span>
              {param.label} <output>{String(value)}</output>
            </span>
            <input
              type="range"
              min={param.min ?? 0}
              max={param.max ?? 100}
              step={param.step ?? 1}
              value={Number(value)}
              disabled={disabled}
              onChange={(e) => onChange(param.key, Number(e.target.value))}
            />
          </label>
        );
      })}
    </div>
  );
}
