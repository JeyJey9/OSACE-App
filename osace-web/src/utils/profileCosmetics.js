// src/utils/profileCosmetics.js

const SCENE_KEY_MAP = {
  bg_slate_dots: 'slate_dots',
  bg_osace_midnight: 'osace_midnight',
  bg_blueprint_grid: 'blueprint_grid',
  bg_emerald_circuit: 'emerald_circuit',
  bg_sakura_moon: 'sakura_moon',
  bg_devboard_gpio: 'devboard_gpio',
  bg_pcb_kicad: 'pcb_kicad',
  bg_osace_dvd: 'osace_dvd',
};

function encodeSvg(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
}

function getVectorBackgroundCss(sceneType) {
  if (sceneType === 'slate_dots') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='11' cy='11' r='1.2' fill='#94A3B8' fill-opacity='0.26'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(135deg, #0F172A, #1E293B)`;
  }
  if (sceneType === 'osace_midnight') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><path d='M0 150 Q180 95 360 140 T600 105' stroke='#60A5FA' stroke-opacity='0.28' stroke-width='2' fill='none'/><path d='M0 185 Q220 125 420 172 T600 140' stroke='#38BDF8' stroke-opacity='0.2' stroke-width='1.5' fill='none'/></svg>`;
    return `${encodeSvg(svg)}, radial-gradient(circle at 82% 18%, rgba(56,189,248,0.28), transparent 55%), linear-gradient(135deg, #081226, #0F2552 55%, #173878)`;
  }
  if (sceneType === 'blueprint_grid') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><defs><pattern id='g' width='24' height='24' patternUnits='userSpaceOnUse'><path d='M24 0H0V24' fill='none' stroke='#38BDF8' stroke-opacity='0.14' stroke-width='0.8'/></pattern></defs><rect width='600' height='220' fill='url(#g)'/><circle cx='490' cy='88' r='58' fill='none' stroke='#38BDF8' stroke-opacity='0.32' stroke-dasharray='5 4' stroke-width='1.3'/><circle cx='490' cy='88' r='34' fill='none' stroke='#7DD3FC' stroke-opacity='0.24'/><path d='M420 88H560M490 18V158' stroke='#38BDF8' stroke-opacity='0.22'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(135deg, #071936, #0C2A57 55%, #091E40)`;
  }
  if (sceneType === 'emerald_circuit') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><path d='M0 54H130L178 90H390L445 54H600M0 164H110L156 132H465L515 164H600' stroke='#10B981' stroke-opacity='0.38' stroke-width='1.8' fill='none'/><circle cx='130' cy='54' r='4' fill='#041510' stroke='#34D399' stroke-width='1.6'/><circle cx='390' cy='90' r='4' fill='#041510' stroke='#34D399' stroke-width='1.6'/><circle cx='465' cy='132' r='4' fill='#041510' stroke='#34D399' stroke-width='1.6'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(135deg, #03120D, #07271C 55%, #041510)`;
  }
  if (sceneType === 'sakura_moon') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><circle cx='480' cy='62' r='28' fill='#FFF1F2' fill-opacity='0.92'/><circle cx='480' cy='62' r='58' fill='#F472B6' fill-opacity='0.16'/><path d='M0 220V172 Q130 135 270 168 T600 154V220Z' fill='#12061E' fill-opacity='0.78'/><path d='M0 36 Q110 62 215 48' stroke='#4C1D3D' stroke-width='4' fill='none'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(180deg, #120822, #26103D 58%, #3B143F)`;
  }
  if (sceneType === 'devboard_gpio') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><rect x='14' y='24' width='36' height='132' rx='5' fill='#0F172A' stroke='#334155' stroke-width='1.4'/><circle cx='25' cy='40' r='3.5' fill='#EF4444'/><circle cx='39' cy='40' r='3.5' fill='#64748B'/><circle cx='25' cy='60' r='3.5' fill='#F59E0B'/><circle cx='39' cy='60' r='3.5' fill='#22D3EE'/><circle cx='25' cy='80' r='3.5' fill='#FBBF24'/><circle cx='39' cy='80' r='3.5' fill='#22D3EE'/><circle cx='25' cy='100' r='3.5' fill='#FBBF24'/><circle cx='39' cy='100' r='3.5' fill='#22D3EE'/><path d='M210 120 Q245 72 280 120 T350 120 T420 120 T490 120 T560 120' stroke='#67E8F9' stroke-opacity='0.88' stroke-width='2.2' fill='none'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(135deg, #050F1A, #0A1E2F 55%, #061420)`;
  }
  if (sceneType === 'pcb_kicad') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 220' preserveAspectRatio='none'><path d='M0 54H210L275 88H430M0 74H180L250 106H430M0 152H170L240 124H430' stroke='#F59E0B' stroke-opacity='0.52' stroke-width='2' fill='none'/><rect x='436' y='66' width='66' height='66' rx='6' fill='#111827' stroke='#E2E8F0' stroke-opacity='0.5'/><circle cx='210' cy='54' r='4.5' fill='#061D15' stroke='#FBBF24' stroke-width='1.8'/><circle cx='180' cy='74' r='4.5' fill='#061D15' stroke='#FBBF24' stroke-width='1.8'/><circle cx='170' cy='152' r='4.5' fill='#061D15' stroke='#FBBF24' stroke-width='1.8'/></svg>`;
    return `${encodeSvg(svg)}, linear-gradient(135deg, #051711, #09291E 55%, #061D15)`;
  }
  if (sceneType === 'osace_dvd') {
    return `radial-gradient(circle at 50% 45%, rgba(29,78,216,0.22), transparent 60%), linear-gradient(135deg, #050814, #0B1226 55%, #080D1F)`;
  }
  return null;
}

export function getBackgroundTileStyle(bg, resolveMediaUrl) {
  if (!bg) return {};
  const sceneType =
    bg.style_config?.sceneType ||
    SCENE_KEY_MAP[bg.key] ||
    null;
  if (sceneType) {
    const vectorBg = getVectorBackgroundCss(sceneType);
    if (vectorBg) {
      return {
        backgroundImage: vectorBg,
        backgroundSize: sceneType === 'slate_dots' ? '22px 22px, cover' : 'cover',
        backgroundPosition: 'center',
      };
    }
  }
  const rawUrl = typeof (bg.image_url || bg.asset_url) === 'string'
    ? (bg.image_url || bg.asset_url).trim()
    : '';
  if (rawUrl) {
    return {
      backgroundImage: `url(${resolveMediaUrl(rawUrl)})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return {};
}

export function getProfileBackgroundMeta(profile) {
  if (!profile) return { hasCustomBg: false, sceneType: null, isDvd: false };
  const sceneType =
    profile.profile_background?.style_config?.sceneType ||
    SCENE_KEY_MAP[profile.profile_background_key] ||
    null;
  const url = typeof profile.profile_background_url === 'string'
    ? profile.profile_background_url.trim()
    : '';
  return {
    hasCustomBg: Boolean(sceneType || url),
    sceneType,
    isDvd: sceneType === 'osace_dvd',
  };
}

export function getProfileContainerThemeStyle(profile) {
  const themeCfg = profile?.profile_theme?.style_config || null;
  if (!themeCfg) return {};
  const style = {};
  if (themeCfg.canvas) {
    style['--profile-canvas'] = themeCfg.canvas;
    style.backgroundColor = themeCfg.canvas;
    style.padding = '1rem';
    style.borderRadius = '24px';
  }
  if (themeCfg.card) style['--profile-card'] = themeCfg.card;
  if (themeCfg.primary) style['--profile-accent'] = themeCfg.primary;
  if (themeCfg.secondary) style['--profile-secondary'] = themeCfg.secondary;
  if (themeCfg.accent) style['--profile-highlight'] = themeCfg.accent;
  if (themeCfg.border) style['--profile-border'] = themeCfg.border;
  if (themeCfg.nameColor) style['--profile-name-color'] = themeCfg.nameColor;
  if (themeCfg.muted) style['--profile-muted'] = themeCfg.muted;
  return style;
}

export function getProfileHeaderCosmeticStyle(profile, resolveMediaUrl) {
  if (!profile) return {};
  const style = {};
  const bgMeta = getProfileBackgroundMeta(profile);
  const url = typeof profile.profile_background_url === 'string'
    ? profile.profile_background_url.trim()
    : '';
  const themeCfg = profile.profile_theme?.style_config || null;

  if (bgMeta.sceneType) {
    const vectorBg = getVectorBackgroundCss(bgMeta.sceneType);
    if (vectorBg) {
      const scrim = bgMeta.isDvd
        ? 'linear-gradient(180deg, rgba(6, 9, 19, 0.12), rgba(6, 9, 19, 0.42))'
        : 'linear-gradient(180deg, rgba(6, 9, 19, 0.2), rgba(6, 9, 19, 0.65))';
      style.backgroundImage = `${scrim}, ${vectorBg}`;
      style.backgroundSize = bgMeta.sceneType === 'slate_dots' ? 'cover, 22px 22px, cover' : 'cover';
      style.backgroundPosition = 'center';
    }
  } else if (url) {
    style.backgroundImage = `linear-gradient(180deg, rgba(8, 12, 22, 0.42), rgba(8, 12, 22, 0.82)), url('${resolveMediaUrl(url)}')`;
    style.backgroundSize = 'cover';
    style.backgroundPosition = 'center';
  } else if (themeCfg?.primary) {
    style.backgroundColor = themeCfg.canvas || '#0F172A';
    style.backgroundImage = `linear-gradient(135deg, ${themeCfg.surfaceTint || 'rgba(56,189,248,0.18)'}, ${themeCfg.canvas || 'rgba(15,23,42,0.85)'})`;
  }

  if (themeCfg) {
    if (themeCfg.primary) style['--profile-accent'] = themeCfg.primary;
    if (themeCfg.border) {
      style['--profile-border'] = themeCfg.border;
      style.borderColor = themeCfg.border;
    }
    if (themeCfg.surfaceTint) style['--profile-tint'] = themeCfg.surfaceTint;
    if (themeCfg.nameColor) style['--profile-name-color'] = themeCfg.nameColor;
  }

  return style;
}

export function getAvatarFrameMeta(profile) {
  const frame = profile?.avatar_frame;
  const cfg = frame?.style_config;
  if (!cfg) return null;

  const colors = Array.isArray(cfg.colors) && cfg.colors.length >= 2
    ? cfg.colors
    : ['#2563EB', '#38BDF8', '#93C5FD'];
  const glow = cfg.glowColor || colors[0];
  const variant = cfg.variant || 'osace_blue';
  const gradient = `conic-gradient(${colors.join(', ')}, ${colors[0]})`;

  let badgeGlyph = null;
  if (variant === 'sakura_blossom') badgeGlyph = '🌸';
  else if (variant === 'holo_prism') badgeGlyph = '💎';
  else if (variant === 'plasma_arc' || variant === 'legend_crown') badgeGlyph = '✦';

  return {
    variant,
    isLegend: Boolean(badgeGlyph),
    badgeGlyph,
    ringStyle: {
      background: gradient,
      boxShadow: variant === 'carbon_wire' ? '0 0 0 1px rgba(203,213,225,0.45)' : `0 0 18px ${glow}88`,
    },
  };
}

export function getProfileTitleMeta(profile) {
  const title = profile?.profile_title;
  if (!title) return null;
  const cfg = title.style_config || {};
  const variant = cfg.variant || null;
  const iconOnly = Boolean(cfg.iconOnly || variant === 'sakura_icon');

  return {
    variant,
    iconOnly,
    mono: Boolean(cfg.mono),
    cursor: Boolean(cfg.cursor),
    ledColor: variant === 'hex_0xace' ? '#34D399' : cfg.ledColor || null,
    foil: Boolean(cfg.foil || variant === 'voluntar_og'),
    label: iconOnly ? '' : cfg.label_ro || title.name,
    ariaLabel: cfg.label_ro || title.name,
    shimmer: Boolean(cfg.shimmer),
    style:
      variant === 'voluntar_og' || cfg.foil
        ? {
            background:
              'linear-gradient(#09090B, #09090B) padding-box, linear-gradient(90deg, #22D3EE, #A855F7, #F472B6, #FBBF24, #22D3EE) border-box',
            borderColor: 'transparent',
            borderWidth: '1.5px',
            borderRadius: '999px',
            color: '#FEF3C7',
            boxShadow: '0 0 14px rgba(168, 85, 247, 0.38)',
          }
        : variant === 'hex_0xace'
          ? {
              background: 'linear-gradient(135deg, #071410, #0D1318)',
              borderColor: 'rgba(245, 158, 11, 0.72)',
              color: '#FDE68A',
              boxShadow: '0 0 12px rgba(245, 158, 11, 0.24)',
            }
          : variant === 'est_2001'
            ? {
                background: 'rgba(15, 23, 42, 0.9)',
                borderColor: 'rgba(226, 200, 152, 0.56)',
                borderRadius: '999px',
                color: '#F3E8D2',
                letterSpacing: '0.12em',
              }
            : {
                background: cfg.bg || '#0F172A',
                borderColor: cfg.border || '#38BDF8',
                color: cfg.text || '#F8FAFC',
              },
  };
}

const MATRIX_WEB_GLYPHS = ['0', '1', 'O', 'S', 'A', 'C', 'E', '{', '}', '/', '0', '1'];

export function getEffectDots(profile) {
  const eff = profile?.profile_effect;
  const cfg = eff?.style_config;
  if (!cfg?.particleType) return { type: null, dots: [] };

  const rawType = cfg.particleType;
  const type = rawType === 'petals' ? 'sakura_drift' : rawType === 'rain' ? 'cyber_rain' : rawType;

  const colors = Array.isArray(cfg.colors) && cfg.colors.length > 0
    ? cfg.colors
    : ['#FFFFFF', '#38BDF8'];

  const count = type === 'oscilloscope' ? 1 : 12;
  const dots = Array.from({ length: count }, (_, idx) => {
    const left = ((idx * 37 + 9) % 90) + 4;
    const top = ((idx * 53 + 7) % 78) + 8;
    const color = colors[idx % colors.length];
    return {
      id: idx,
      type,
      glyph:
        type === 'arctic_snow'
          ? '❄'
          : type === 'sakura_drift'
            ? '✿'
            : type === 'matrix_rain'
              ? MATRIX_WEB_GLYPHS[idx % MATRIX_WEB_GLYPHS.length]
              : '',
      style: {
        left: `${left}%`,
        top: `${top}%`,
        color,
        background:
          type === 'arctic_snow' || type === 'sakura_drift' || type === 'matrix_rain' || type === 'oscilloscope'
            ? 'transparent'
            : color,
        boxShadow:
          type === 'arctic_snow' || type === 'sakura_drift' || type === 'matrix_rain' || type === 'oscilloscope'
            ? 'none'
            : `0 0 8px ${color}`,
        animationDelay: `${(idx * 0.32).toFixed(2)}s`,
        animationDuration: `${(2.0 + (idx % 4) * 0.55).toFixed(2)}s`,
      },
    };
  });

  return { type, dots };
}
