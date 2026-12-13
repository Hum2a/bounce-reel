import { useMemo } from 'react';
import { styleRegistry, type StyleFactory } from '../styles';

/** Optional accent swatches for known styles; unknown ids get a hash palette. */
const KNOWN_SWATCHES: Record<string, { from: string; to: string; accent: string }> = {
  classic: { from: '#141b30', to: '#070a14', accent: '#ffd166' },
  'ring-escape': { from: '#0b1a2a', to: '#123a52', accent: '#7cf0ff' },
  grow: { from: '#1a1024', to: '#3b1054', accent: '#ff6bcb' },
  'gravity-flip': { from: '#101820', to: '#1c2e24', accent: '#e8ff47' },
};

function hashSwatch(id: string): { from: string; to: string; accent: string } {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return {
    from: `hsl(${hue} 32% 14%)`,
    to: `hsl(${(hue + 40) % 360} 40% 8%)`,
    accent: `hsl(${(hue + 80) % 360} 85% 62%)`,
  };
}

function swatchFor(id: string) {
  return KNOWN_SWATCHES[id] ?? hashSwatch(id);
}

interface StyleGalleryProps {
  selectedId: string;
  onSelect: (factory: StyleFactory) => void;
  disabled?: boolean;
  /** Injected list for tests; defaults to live registry so new styles appear automatically. */
  styles?: StyleFactory[];
}

/**
 * Scene-style picker driven by `styleRegistry.list()`.
 * Any factory registered in `src/styles/` shows up here with its own params panel.
 */
export function StyleGallery({
  selectedId,
  onSelect,
  disabled,
  styles: stylesProp,
}: StyleGalleryProps) {
  const styles = useMemo(
    () => stylesProp ?? styleRegistry.list(),
    [stylesProp],
  );

  return (
    <div className="style-gallery" role="listbox" aria-label="Scene style">
      {styles.map((factory) => {
        const selected = factory.id === selectedId;
        const swatch = swatchFor(factory.id);
        return (
          <button
            key={factory.id}
            type="button"
            role="option"
            aria-selected={selected}
            className={`style-tile${selected ? ' is-selected' : ''}`}
            disabled={disabled}
            title={factory.description}
            onClick={() => onSelect(factory)}
          >
            <span
              className="style-tile-swatch"
              style={{
                background: `linear-gradient(160deg, ${swatch.from}, ${swatch.to})`,
              }}
              aria-hidden="true"
            >
              <span className="style-tile-ball" style={{ background: swatch.accent }} />
              <span className="style-tile-ring" style={{ borderColor: swatch.accent }} />
            </span>
            <span className="style-tile-copy">
              <span className="style-tile-label">{factory.title}</span>
              <span className="style-tile-blurb">{factory.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
