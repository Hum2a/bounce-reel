import { VISUAL_STYLES, type VisualStyle } from '../themes';

interface StyleGalleryProps {
  selectedThemeKey: string;
  onSelect: (style: VisualStyle) => void;
  disabled?: boolean;
}

/**
 * Theme / visual-style picker. Structured as a gallery so more reel looks
 * can drop in later without redesigning the Look panel.
 */
export function StyleGallery({ selectedThemeKey, onSelect, disabled }: StyleGalleryProps) {
  return (
    <div className="style-gallery" role="listbox" aria-label="Reel visual style">
      {VISUAL_STYLES.map((style) => {
        const selected = style.themeKey === selectedThemeKey;
        return (
          <button
            key={style.id}
            type="button"
            role="option"
            aria-selected={selected}
            className={`style-tile${selected ? ' is-selected' : ''}`}
            disabled={disabled}
            onClick={() => onSelect(style)}
          >
            <span
              className="style-tile-swatch"
              style={{
                background: `linear-gradient(160deg, ${style.swatch[0]}, ${style.swatch[1]})`,
              }}
              aria-hidden="true"
            >
              <span className="style-tile-ball" style={{ background: style.accent }} />
              <span className="style-tile-ring" />
            </span>
            <span className="style-tile-copy">
              <span className="style-tile-label">{style.label}</span>
              <span className="style-tile-blurb">{style.blurb}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
