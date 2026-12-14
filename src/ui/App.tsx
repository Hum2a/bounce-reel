import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Aurora from '../components/react-bits/Aurora/Aurora';
import BlurText from '../components/react-bits/BlurText/BlurText';
import BorderGlow from '../components/react-bits/BorderGlow/BorderGlow';
import ClickSpark from '../components/react-bits/ClickSpark/ClickSpark';
import GradientText from '../components/react-bits/GradientText/GradientText';
import Magnet from '../components/react-bits/Magnet/Magnet';
import SpotlightCard from '../components/react-bits/SpotlightCard/SpotlightCard';
import {
  createBounceEngine,
  createDefaultSettings,
  type BounceEngine,
  type BounceSettings,
  type DownloadInfo,
} from '../engine/bounceEngine';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { loadMusicEnabled, type RunState } from '../music';
import type { Song } from '../notes';
import { styleRegistry, type StyleFactory } from '../styles';
import { BACKGROUND_THEMES } from '../themes';
import { StyleGallery } from './StyleGallery';
import { StyleParams } from './StyleParams';

function playLabel(runState: RunState): string {
  if (runState === 'playing') return 'Pause';
  if (runState === 'finished') return 'Play again';
  return 'Play';
}

interface RangeFieldProps {
  id: string;
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  onPointerDown?: () => void;
}

/** Range input with a stable filled track across Chrome, Firefox and Safari. */
function RangeField({
  id,
  label,
  display,
  value,
  min,
  max,
  step,
  onChange,
  onPointerDown,
}: RangeFieldProps) {
  const fill = `${Math.round(((value - min) / (max - min || 1)) * 10_000) / 100}%`;
  return (
    <label className="field slider" htmlFor={id}>
      <span className="field-head">
        {label}
        <output htmlFor={id}>{display}</output>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onPointerDown}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': fill } as CSSProperties}
      />
    </label>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<BounceEngine | null>(null);
  const settingsRef = useRef<BounceSettings>({
    ...createDefaultSettings(),
    music: loadMusicEnabled(),
  });
  const reducedMotion = usePrefersReducedMotion();

  const [settings, setSettings] = useState<BounceSettings>(settingsRef.current);
  const [songs, setSongs] = useState<Song[]>([]);
  const [songId, setSongId] = useState('');
  const [runState, setRunState] = useState<RunState>('idle');
  const [exporting, setExporting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('—');
  const [progressFraction, setProgressFraction] = useState(0);
  const [noteName, setNoteName] = useState('');
  const [status, setStatus] = useState('');
  const [download, setDownload] = useState<DownloadInfo | null>(null);
  const [auditioning, setAuditioning] = useState(false);
  const [activeFactory, setActiveFactory] = useState<StyleFactory>(() =>
    styleRegistry.get(styleRegistry.defaultId()),
  );

  const songGroups = useMemo(() => {
    const groups = new Map<string, Song[]>();
    for (const song of songs) {
      const raw = song.group ?? 'Built-in tunes';
      const key =
        raw === 'Persona 5' || !song.safeToPost
          ? 'Persona 5 (personal use — not for public posts)'
          : raw;
      const list = groups.get(key);
      if (list) list.push(song);
      else groups.set(key, [song]);
    }
    return [...groups.entries()];
  }, [songs]);

  const patchSettings = useCallback((patch: Partial<BounceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      engineRef.current?.notifySettingsChanged();
      return next;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = createBounceEngine(canvas, settingsRef, {
      onProgress: ({ label, fraction, noteName: note }) => {
        setProgressLabel(label);
        setProgressFraction(fraction);
        setNoteName(note);
      },
      onStatus: setStatus,
      onTransport: ({ runState: rs, exporting: ex }) => {
        setRunState(rs);
        setExporting(ex);
      },
      onDownload: (info) => {
        setDownload((prev) => {
          if (prev?.url.startsWith('blob:')) URL.revokeObjectURL(prev.url);
          return info;
        });
      },
      onSongsChange: (list, selectedId) => {
        setSongs(list);
        setSongId(selectedId);
      },
      onAudition: setAuditioning,
      onStyleChange: (factory, params, seed) => {
        setActiveFactory(factory);
        setSettings((prev) => {
          const next = {
            ...prev,
            styleId: factory.id,
            styleParams: params,
            seed,
          };
          settingsRef.current = { ...settingsRef.current, ...next };
          return next;
        });
      },
    });
    engineRef.current = engine;
    setSettings({ ...settingsRef.current });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const unlockOnce = useMemo(() => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      engineRef.current?.unlockMusic();
    };
  }, []);

  const onStyleSelect = (factory: StyleFactory) => {
    unlockOnce();
    engineRef.current?.setStyle(factory.id);
  };

  const progressPct = Math.min(100, Math.max(0, progressFraction * 100));

  return (
    <ClickSpark
      sparkColor={['#e8ff47', '#ff5a36', '#7cf0ff']}
      sparkCount={reducedMotion ? 0 : 10}
      sparkSize={12}
      sparkRadius={28}
      duration={480}
      shape="streak"
      glow={0.35}
      disabled={reducedMotion}
      className="app-shell"
    >
      <div className="aurora-layer" aria-hidden="true">
        <Aurora
          colorStops={['#243018', '#e8ff47', '#ff5a36']}
          amplitude={reducedMotion ? 0.2 : 1.15}
          blend={0.62}
          speed={reducedMotion ? 0.15 : 0.85}
          height={1.25}
          glow={0.7}
          brightness={1.05}
          opacity={0.72}
          mouseInteraction={!reducedMotion}
          paused={reducedMotion}
        />
      </div>
      <div className="noise-layer" aria-hidden="true" />

      <header className="hero">
        <div className="hero-brand">
          <span className="hero-orb" aria-hidden="true" />
          <div className="hero-titles">
            <GradientText
              colors={['#f7ffe0', '#e8ff47', '#ff5a36', '#7cf0ff']}
              animationSpeed={reducedMotion ? 0 : 6}
              variant="flow"
              glow={reducedMotion ? 0 : 0.25}
              className="brand-gradient"
            >
              Bounce Reel
            </GradientText>
            {reducedMotion ? (
              <p className="hero-tagline">
                Every wall hit plays the next note — export vertical reels that slap.
              </p>
            ) : (
              <BlurText
                text="Every wall hit plays the next note — export vertical reels that slap."
                className="hero-tagline"
                animateBy="words"
                direction="bottom"
                delay={40}
                stepDuration={0.28}
                effect="blur"
                trigger="load"
                color="#c8d0c0"
              />
            )}
          </div>
        </div>
        <p className="hero-meta">
          Creator studio · 9:16 stage · exports <strong>1080×1920</strong>
        </p>
      </header>

      <main className="studio">
        <section className="stage-column" aria-label="Preview stage">
          <BorderGlow
            className="stage-glow"
            borderRadius={28}
            backgroundColor="#050607"
            glowColor="45 95% 62%"
            colors={['#e8ff47', '#ff5a36', '#7cf0ff']}
            glowIntensity={reducedMotion ? 0.35 : 1}
            animated={!reducedMotion}
            fillOpacity={0.08}
          >
            <div className="stage-frame">
              <canvas
                ref={canvasRef}
                id="stage"
                className="stage-canvas"
                width={540}
                height={960}
              />
            </div>
          </BorderGlow>

          <div className="transport">
            <Magnet
              padding={48}
              magnetStrength={reducedMotion ? 0 : 2.4}
              disabled={reducedMotion || exporting}
              wrapperClassName="magnet-wrap"
            >
              <button
                type="button"
                className="btn btn-primary"
                disabled={exporting}
                onClick={() => {
                  unlockOnce();
                  engineRef.current?.playToggle();
                }}
              >
                <span aria-hidden="true">{runState === 'playing' ? '⏸' : '▶'}</span>
                {playLabel(runState)}
              </button>
            </Magnet>

            <button
              type="button"
              className="btn"
              disabled={exporting}
              onClick={() => {
                unlockOnce();
                engineRef.current?.restart();
              }}
            >
              <span aria-hidden="true">↺</span> Restart
            </button>

            <Magnet
              padding={48}
              magnetStrength={reducedMotion ? 0 : 2.2}
              disabled={reducedMotion || exporting}
              wrapperClassName="magnet-wrap magnet-export"
            >
              <button
                type="button"
                className="btn btn-export"
                disabled={exporting}
                onClick={() => {
                  unlockOnce();
                  engineRef.current?.startExport();
                }}
              >
                <span aria-hidden="true">⬇</span> Export video
              </button>
            </Magnet>
          </div>

          <div className="progress-panel">
            <div className="progress-row">
              <span className="progress-label">{progressLabel}</span>
              <span className="now-playing" aria-live="polite">
                {noteName ? `♪ ${noteName}` : ''}
              </span>
            </div>
            <div className="progress-bar" aria-hidden="true">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          <p className="status" aria-live="polite">
            {status}
          </p>

          {download ? (
            <p className="download-row">
              <a href={download.url} download={download.filename}>
                Download your video
              </a>
              <span>{download.meta}</span>
            </p>
          ) : null}

          {exporting ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => engineRef.current?.cancelExport()}
            >
              Cancel export
            </button>
          ) : null}
        </section>

        <section className="controls" aria-label="Controls">
          <SpotlightCard
            className="deck-card"
            spotlightColor="rgba(232, 255, 71, 0.18)"
            theme="dark"
            intensity={reducedMotion ? 0.2 : 0.7}
            borderGlow={0.45}
            grain={0.08}
          >
            <h2 className="deck-title">Style</h2>
            <p className="hint look-intro">
              Scene styles from the registry — new ones appear here automatically.
            </p>
            <StyleGallery
              selectedId={settings.styleId}
              onSelect={onStyleSelect}
              disabled={exporting}
            />
            <p className="hint style-description">{activeFactory.description}</p>
            <label className="field seed-field">
              <span>Seed</span>
              <div className="seed-row">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={settings.seed}
                  disabled={exporting}
                  onChange={(e) => {
                    const seed = Number(e.target.value);
                    if (!Number.isFinite(seed)) return;
                    settingsRef.current = { ...settingsRef.current, seed };
                    setSettings((prev) => ({ ...prev, seed }));
                    engineRef.current?.setSeed(seed);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-ghost seed-random"
                  disabled={exporting}
                  onClick={() => {
                    const seed = (Math.floor(Math.random() * 0xffffffff) || 1) >>> 0;
                    settingsRef.current = { ...settingsRef.current, seed };
                    setSettings((prev) => ({ ...prev, seed }));
                    engineRef.current?.setSeed(seed);
                  }}
                >
                  Random
                </button>
              </div>
            </label>
            <StyleParams
              params={activeFactory.params}
              values={settings.styleParams}
              disabled={exporting}
              onChange={(key, value) => {
                engineRef.current?.setStyleParam(key, value);
              }}
            />
          </SpotlightCard>

          <SpotlightCard
            className="deck-card"
            spotlightColor="rgba(124, 240, 255, 0.16)"
            theme="dark"
            intensity={reducedMotion ? 0.2 : 0.65}
            borderGlow={0.4}
            grain={0.08}
          >
            <h2 className="deck-title">Song</h2>
            <div className="field">
              <label htmlFor="tune-select">Tune</label>
              <div className="tune-row">
                <select
                  id="tune-select"
                  value={songId}
                  onPointerDown={unlockOnce}
                  onChange={(e) => {
                    unlockOnce();
                    const id = e.target.value;
                    setSongId(id);
                    engineRef.current?.selectSong(id);
                  }}
                >
                  {songGroups.map(([group, list]) => (
                    <optgroup key={group} label={group}>
                      {list.map((song) => (
                        <option key={song.id} value={song.id}>
                          {song.safeToPost
                            ? `${song.title} (${song.notes.length} notes)`
                            : `${song.title} (${song.notes.length} notes · personal use)`}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button
                  type="button"
                  className={`btn audition-btn${auditioning ? ' is-playing' : ''}`}
                  aria-pressed={auditioning}
                  disabled={exporting}
                  title="Play this tune's notes at the tempo it was transcribed at"
                  onPointerDown={unlockOnce}
                  onClick={() => {
                    if (auditioning) {
                      engineRef.current?.stopAudition();
                      return;
                    }
                    const song = songs.find((s) => s.id === songId);
                    if (!song) return;
                    unlockOnce();
                    engineRef.current?.auditionSong(song);
                  }}
                >
                  <span aria-hidden="true">{auditioning ? '■' : '▶'}</span>
                  {auditioning ? 'Stop' : 'Hear it'}
                </button>
              </div>
            </div>
            <label className="field">
              <span>Or upload a MIDI file (.mid)</span>
              <input
                type="file"
                accept=".mid,.midi,audio/midi"
                onPointerDown={unlockOnce}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  unlockOnce();
                  await engineRef.current?.loadMidiFile(file);
                }}
              />
            </label>
            <p className="hint">
              <strong>Hear it</strong> plays this tune&rsquo;s notes at the tempo they were
              transcribed at, so you can check a track before bouncing. MIDI chords are flattened
              to their top note, so one bounce always plays one note — bounces set the tempo, not
              the file.
            </p>
          </SpotlightCard>

          <SpotlightCard
            className="deck-card"
            spotlightColor="rgba(124, 240, 255, 0.16)"
            theme="dark"
            intensity={reducedMotion ? 0.2 : 0.65}
            borderGlow={0.4}
            grain={0.08}
          >
            <h2 className="deck-title">Physics</h2>
            <RangeField
              id="gravity"
              label="Gravity"
              display={`${settings.gravity} px/s²`}
              value={settings.gravity}
              min={0}
              max={1800}
              step={20}
              onChange={(gravity) => patchSettings({ gravity })}
            />
            <RangeField
              id="speed"
              label="Ball speed"
              display={`${settings.speed} px/s`}
              value={settings.speed}
              min={320}
              max={950}
              step={10}
              onChange={(speed) => patchSettings({ speed })}
            />
            <RangeField
              id="bounciness"
              label="Bounciness"
              display={settings.bounciness.toFixed(2)}
              value={settings.bounciness}
              min={0.7}
              max={1}
              step={0.01}
              onChange={(bounciness) => patchSettings({ bounciness })}
            />
            <RangeField
              id="circleSize"
              label="Circle size"
              display={`${settings.circleSize} px`}
              value={settings.circleSize}
              min={150}
              max={248}
              step={2}
              onChange={(circleSize) => patchSettings({ circleSize })}
            />
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.shrinking}
                onChange={(e) => {
                  const shrinking = e.target.checked;
                  patchSettings({ shrinking });
                  setStatus(
                    shrinking
                      ? 'Shrinking circle on — it resets to full size on restart/export.'
                      : 'Shrinking circle off.',
                  );
                }}
              />
              <span>
                Shrinking circle{' '}
                <small>(bounces accelerate — the classic viral variant)</small>
              </span>
            </label>
          </SpotlightCard>

          <SpotlightCard
            className="deck-card"
            spotlightColor="rgba(255, 90, 54, 0.16)"
            theme="dark"
            intensity={reducedMotion ? 0.2 : 0.65}
            borderGlow={0.4}
            grain={0.08}
          >
            <h2 className="deck-title">Look &amp; sound</h2>
            <p className="hint look-intro">Background theme for the stage (export look).</p>
            <div className="theme-gallery" role="listbox" aria-label="Background theme">
              {BACKGROUND_THEMES.map((theme) => {
                const selected = settings.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`style-tile${selected ? ' is-selected' : ''}`}
                    disabled={exporting}
                    onClick={() => patchSettings({ theme: theme.id })}
                  >
                    <span
                      className="style-tile-swatch"
                      style={{
                        background: `linear-gradient(160deg, ${theme.swatch[0]}, ${theme.swatch[1]})`,
                      }}
                      aria-hidden="true"
                    >
                      <span className="style-tile-ball" style={{ background: theme.accent }} />
                      <span className="style-tile-ring" />
                    </span>
                    <span className="style-tile-copy">
                      <span className="style-tile-label">{theme.label}</span>
                      <span className="style-tile-blurb">{theme.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="field colour-field">
              <span>Ball colour</span>
              <input
                type="color"
                value={settings.ballColour}
                onChange={(e) => patchSettings({ ballColour: e.target.value })}
              />
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.trail}
                onChange={(e) => patchSettings({ trail: e.target.checked })}
              />
              <span>Ball trail</span>
            </label>
            <RangeField
              id="trailLength"
              label="Trail length"
              display={String(settings.trailLength)}
              value={settings.trailLength}
              min={4}
              max={90}
              step={2}
              onChange={(trailLength) => patchSettings({ trailLength })}
            />
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.flash}
                onChange={(e) => patchSettings({ flash: e.target.checked })}
              />
              <span>Impact flash &amp; ripple</span>
            </label>
            <RangeField
              id="volume"
              label="Volume"
              display={`${Math.round(settings.volume * 100)}%`}
              value={settings.volume}
              min={0}
              max={1}
              step={0.05}
              onPointerDown={unlockOnce}
              onChange={(volume) => patchSettings({ volume })}
            />
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.mute}
                onPointerDown={unlockOnce}
                onChange={(e) => patchSettings({ mute: e.target.checked })}
              />
              <span>Mute</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.music}
                onPointerDown={unlockOnce}
                onChange={(e) => {
                  unlockOnce();
                  const musicOn = e.target.checked;
                  patchSettings({ music: musicOn });
                  setStatus(
                    musicOn
                      ? 'Background groove on — fades out while the ball is playing.'
                      : 'Background groove off.',
                  );
                }}
              />
              <span>
                Background music{' '}
                <small>(original acid-jazz groove — off while playing / exporting)</small>
              </span>
            </label>
          </SpotlightCard>

          <SpotlightCard
            className="deck-card"
            spotlightColor="rgba(124, 240, 255, 0.14)"
            theme="dark"
            intensity={reducedMotion ? 0.15 : 0.55}
            borderGlow={0.35}
            grain={0.06}
          >
            <h2 className="deck-title">Export</h2>
            <p className="hint">
              Deterministic offline 1080×1920 encode for the active style: fixed-timestep physics,
              each sound event scheduled at its exact sim time, then WebCodecs (H.264+AAC MP4 when
              available, otherwise VP9+Opus WebM). Usually faster than real time. Background music
              stays out. Automation:{' '}
              <code>
                window.__bounceReel.exportVideo({'{'} song: &apos;mountain-king&apos;, style, seed {'}'})
              </code>{' '}
              or <code>?export=1&amp;song=cancan&amp;style=grow&amp;seed=42</code>. Catalogue:{' '}
              <code>listSongs({'{'} safeOnly: true {'}'})</code>, <code>listStyles()</code>,{' '}
              <code>listThemes()</code>.
            </p>
          </SpotlightCard>
        </section>
      </main>

      <footer className="site-footer">
        <p>
          Public-domain tunes are safe to post; Persona 5 sequences are personal-use only. Piano and
          background groove are synthesized live in the browser (original work — no audio sample
          files). See <code>AUDIO_CREDITS.md</code>.
        </p>
        <p>
          UI motion pieces adapted from{' '}
          <a href="https://reactbits.dev" rel="noreferrer" target="_blank">
            React Bits
          </a>{' '}
          (MIT + Commons Clause). See <code>REACT_BITS_CREDIT.md</code>.
        </p>
      </footer>
    </ClickSpark>
  );
}
