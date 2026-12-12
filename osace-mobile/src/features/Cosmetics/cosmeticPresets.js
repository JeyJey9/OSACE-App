// src/features/Cosmetics/cosmeticPresets.js
import api from '../../services/api';

export const RARITY_META = {
  common: {
    color: '#64748B',
    bg: 'rgba(100, 116, 139, 0.16)',
    border: 'rgba(148, 163, 184, 0.45)',
    labelKey: 'merch.cosmetics.rarity.common',
  },
  rare: {
    color: '#0EA5E9',
    bg: 'rgba(14, 165, 233, 0.16)',
    border: 'rgba(56, 189, 248, 0.5)',
    labelKey: 'merch.cosmetics.rarity.rare',
  },
  epic: {
    color: '#A855F7',
    bg: 'rgba(168, 85, 247, 0.18)',
    border: 'rgba(192, 132, 252, 0.55)',
    labelKey: 'merch.cosmetics.rarity.epic',
  },
  legendary: {
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.2)',
    border: 'rgba(251, 191, 36, 0.65)',
    labelKey: 'merch.cosmetics.rarity.legendary',
  },
};

export const COSMETIC_TYPE_FILTERS = [
  { key: 'all', icon: 'grid-outline' },
  { key: 'avatar_frame', icon: 'aperture-outline' },
  { key: 'profile_background', icon: 'image-outline' },
  { key: 'profile_effect', icon: 'snow-outline' },
  { key: 'profile_title', icon: 'pricetag-outline' },
  { key: 'profile_theme', icon: 'color-palette-outline' },
];

export const COSMETIC_PRESETS_MAP = {
  // ─── 1. AVATAR FRAMES (8) ────────────────────────────────────────────────
  frame_osace_blue: {
    key: 'frame_osace_blue',
    type: 'avatar_frame',
    name: 'OSACE Blue',
    name_en: 'OSACE Blue',
    rarity: 'common',
    style_config: {
      variant: 'osace_blue',
      colors: ['#2563EB', '#38BDF8', '#93C5FD'],
      glowColor: '#38BDF8',
      borderWidth: 2.5,
    },
  },
  frame_carbon_wire: {
    key: 'frame_carbon_wire',
    type: 'avatar_frame',
    name: 'Carbon Wire',
    name_en: 'Carbon Wire',
    rarity: 'common',
    style_config: {
      variant: 'carbon_wire',
      colors: ['#64748B', '#CBD5E1', '#475569'],
      glowColor: '#94A3B8',
      borderWidth: 2.5,
    },
  },
  frame_cyber_glitch: {
    key: 'frame_cyber_glitch',
    type: 'avatar_frame',
    name: 'Chromatic Glitch',
    name_en: 'Chromatic Glitch',
    rarity: 'rare',
    style_config: {
      variant: 'cyber_glitch',
      colors: ['#06B6D4', '#EC4899', '#22D3EE'],
      glowColor: '#22D3EE',
      speedMs: 2800,
      borderWidth: 3,
    },
  },
  frame_sakura_blossom: {
    key: 'frame_sakura_blossom',
    type: 'avatar_frame',
    name: 'Sakura Spirit',
    name_en: 'Sakura Spirit',
    rarity: 'epic',
    style_config: {
      variant: 'sakura_blossom',
      colors: ['#FBCFE8', '#F472B6', '#FB7185', '#FDA4AF'],
      glowColor: '#F472B6',
      speedMs: 4200,
      borderWidth: 3.5,
    },
  },
  frame_arcane_emerald: {
    key: 'frame_arcane_emerald',
    type: 'avatar_frame',
    name: 'Emerald Matrix',
    name_en: 'Emerald Matrix',
    rarity: 'epic',
    style_config: {
      variant: 'arcane_emerald',
      colors: ['#10B981', '#34D399', '#059669', '#6EE7B7'],
      glowColor: '#10B981',
      speedMs: 5000,
      borderWidth: 3.5,
    },
  },
  frame_pcb_copper: {
    key: 'frame_pcb_copper',
    type: 'avatar_frame',
    name: 'PCB Copper Gold',
    name_en: 'PCB Copper Gold',
    rarity: 'epic',
    style_config: {
      variant: 'pcb_copper',
      colors: ['#F59E0B', '#D97706', '#34D399', '#FDE68A'],
      glowColor: '#F59E0B',
      speedMs: 3800,
      borderWidth: 3.5,
    },
  },
  frame_plasma_arc: {
    key: 'frame_plasma_arc',
    type: 'avatar_frame',
    name: 'Plasma Arc',
    name_en: 'Plasma Arc',
    rarity: 'legendary',
    style_config: {
      variant: 'plasma_arc',
      colors: ['#22D3EE', '#818CF8', '#C084FC', '#38BDF8'],
      glowColor: '#818CF8',
      speedMs: 2600,
      borderWidth: 4,
    },
  },
  frame_holo_prism: {
    key: 'frame_holo_prism',
    type: 'avatar_frame',
    name: 'Holo Prism',
    name_en: 'Holo Prism',
    rarity: 'legendary',
    style_config: {
      variant: 'holo_prism',
      colors: ['#38BDF8', '#A855F7', '#F472B6', '#FBBF24', '#34D399'],
      glowColor: '#C084FC',
      speedMs: 3200,
      borderWidth: 4,
    },
  },

  // ─── 2. PROFILE BACKGROUNDS (8) ─────────────────────────────────────────
  bg_slate_dots: {
    key: 'bg_slate_dots',
    type: 'profile_background',
    name: 'Minimal Dot Grid',
    name_en: 'Minimal Dot Grid',
    rarity: 'common',
    asset_url: null,
    style_config: { sceneType: 'slate_dots', accentColor: '#64748B', baseColor: '#0F172A' },
  },
  bg_osace_midnight: {
    key: 'bg_osace_midnight',
    type: 'profile_background',
    name: 'OSACE Midnight',
    name_en: 'OSACE Midnight',
    rarity: 'common',
    asset_url: null,
    style_config: { sceneType: 'osace_midnight', accentColor: '#2563EB', baseColor: '#09152B' },
  },
  bg_blueprint_grid: {
    key: 'bg_blueprint_grid',
    type: 'profile_background',
    name: 'ACE Blueprint Grid',
    name_en: 'ACE Blueprint Grid',
    rarity: 'rare',
    asset_url: null,
    style_config: { sceneType: 'blueprint_grid', accentColor: '#38BDF8', baseColor: '#0A1E3D' },
  },
  bg_emerald_circuit: {
    key: 'bg_emerald_circuit',
    type: 'profile_background',
    name: 'Emerald Circuit Pulse',
    name_en: 'Emerald Circuit Pulse',
    rarity: 'rare',
    asset_url: null,
    style_config: { sceneType: 'emerald_circuit', accentColor: '#10B981', baseColor: '#051A14' },
  },
  bg_sakura_moon: {
    key: 'bg_sakura_moon',
    type: 'profile_background',
    name: 'Sakura Midnight Moon',
    name_en: 'Sakura Midnight Moon',
    rarity: 'epic',
    asset_url: null,
    style_config: { sceneType: 'sakura_moon', accentColor: '#F472B6', baseColor: '#160B24' },
  },
  bg_devboard_gpio: {
    key: 'bg_devboard_gpio',
    type: 'profile_background',
    name: 'DevBoard // GPIO & Scope',
    name_en: 'DevBoard // GPIO & Scope',
    rarity: 'epic',
    asset_url: null,
    style_config: { sceneType: 'devboard_gpio', accentColor: '#22D3EE', baseColor: '#07131E' },
  },
  bg_pcb_kicad: {
    key: 'bg_pcb_kicad',
    type: 'profile_background',
    name: 'KiCad PCB Schematic',
    name_en: 'KiCad PCB Schematic',
    rarity: 'legendary',
    asset_url: null,
    style_config: { sceneType: 'pcb_kicad', accentColor: '#F59E0B', baseColor: '#081C15' },
  },
  bg_osace_dvd: {
    key: 'bg_osace_dvd',
    type: 'profile_background',
    name: 'O.S.A.C.E. DVD Bounce',
    name_en: 'O.S.A.C.E. DVD Bounce',
    rarity: 'legendary',
    asset_url: null,
    style_config: { sceneType: 'osace_dvd', accentColor: '#38BDF8', baseColor: '#070B16' },
  },

  // ─── 3. PROFILE EFFECTS (6) ─────────────────────────────────────────────
  effect_arctic_snow: {
    key: 'effect_arctic_snow',
    type: 'profile_effect',
    name: 'Arctic Snowfall',
    name_en: 'Arctic Snowfall',
    rarity: 'rare',
    style_config: {
      particleType: 'arctic_snow',
      colors: ['#E0F2FE', '#BAE6FD', '#FFFFFF'],
      count: 14,
      speed: 'slow',
    },
  },
  effect_cyber_rain: {
    key: 'effect_cyber_rain',
    type: 'profile_effect',
    name: 'Neon Rain',
    name_en: 'Neon Rain',
    rarity: 'rare',
    style_config: {
      particleType: 'cyber_rain',
      colors: ['#22D3EE', '#38BDF8', '#EC4899'],
      count: 16,
      speed: 'fast',
    },
  },
  effect_sakura_drift: {
    key: 'effect_sakura_drift',
    type: 'profile_effect',
    name: 'Petale Sakura',
    name_en: 'Sakura Drift',
    rarity: 'epic',
    style_config: {
      particleType: 'sakura_drift',
      colors: ['#FBCFE8', '#F472B6', '#FDA4AF'],
      count: 13,
      speed: 'slow',
    },
  },
  effect_matrix_rain: {
    key: 'effect_matrix_rain',
    type: 'profile_effect',
    name: 'Matrix Code Rain',
    name_en: 'Matrix Code Rain',
    rarity: 'epic',
    style_config: {
      particleType: 'matrix_rain',
      colors: ['#34D399', '#10B981', '#A7F3D0'],
      count: 12,
      speed: 'medium',
    },
  },
  effect_oscilloscope: {
    key: 'effect_oscilloscope',
    type: 'profile_effect',
    name: 'Oscilloscope Pulse',
    name_en: 'Oscilloscope Pulse',
    rarity: 'epic',
    style_config: {
      particleType: 'oscilloscope',
      colors: ['#22D3EE', '#34D399', '#38BDF8'],
      count: 1,
      speed: 'medium',
    },
  },

  // ─── 4. PROFILE TITLES (8) ──────────────────────────────────────────────
  title_code_braces: {
    key: 'title_code_braces',
    type: 'profile_title',
    name: '{ }',
    name_en: '{ }',
    rarity: 'common',
    style_config: {
      variant: 'code_glyph',
      label_ro: '{ }',
      label_en: '{ }',
      bg: '#0F172A',
      border: '#38BDF8',
      text: '#7DD3FC',
      mono: true,
      shimmer: false,
    },
  },
  title_code_tag: {
    key: 'title_code_tag',
    type: 'profile_title',
    name: '</>',
    name_en: '</>',
    rarity: 'common',
    style_config: {
      variant: 'code_glyph',
      label_ro: '</>',
      label_en: '</>',
      bg: '#131129',
      border: '#A78BFA',
      text: '#DDD6FE',
      mono: true,
      shimmer: false,
    },
  },
  title_hex_ff: {
    key: 'title_hex_ff',
    type: 'profile_title',
    name: '0xFF',
    name_en: '0xFF',
    rarity: 'common',
    style_config: {
      variant: 'code_glyph',
      label_ro: '0xFF',
      label_en: '0xFF',
      bg: '#071F19',
      border: '#34D399',
      text: '#A7F3D0',
      mono: true,
      shimmer: false,
    },
  },
  title_est_2001: {
    key: 'title_est_2001',
    type: 'profile_title',
    name: 'EST. 2001',
    name_en: 'EST. 2001',
    rarity: 'common',
    style_config: {
      variant: 'est_2001',
      label_ro: 'EST. 2001',
      label_en: 'EST. 2001',
      bg: 'rgba(15, 23, 42, 0.9)',
      border: 'rgba(226, 200, 152, 0.56)',
      text: '#F3E8D2',
      mono: false,
      shimmer: false,
    },
  },
  title_sakura_icon: {
    key: 'title_sakura_icon',
    type: 'profile_title',
    name: 'Sakura',
    name_en: 'Sakura',
    rarity: 'rare',
    style_config: {
      variant: 'sakura_icon',
      iconOnly: true,
      label_ro: 'Sakura',
      label_en: 'Sakura',
      bg: 'rgba(62, 16, 40, 0.84)',
      border: '#F472B6',
      text: '#FBCFE8',
      shimmer: false,
    },
  },
  title_root_osace: {
    key: 'title_root_osace',
    type: 'profile_title',
    name: 'root@osace:~#',
    name_en: 'root@osace:~#',
    rarity: 'epic',
    style_config: {
      variant: 'root_osace',
      label_ro: 'root@osace:~#',
      label_en: 'root@osace:~#',
      bg: '#07140E',
      border: '#10B981',
      text: '#4ADE80',
      mono: true,
      cursor: true,
      shimmer: false,
    },
  },
  title_0xace: {
    key: 'title_0xace',
    type: 'profile_title',
    name: '0xACE',
    name_en: '0xACE',
    rarity: 'epic',
    style_config: {
      variant: 'hex_0xace',
      label_ro: '0xACE',
      label_en: '0xACE',
      bg: '#071410',
      border: 'rgba(245, 158, 11, 0.72)',
      text: '#FDE68A',
      ledColor: '#34D399',
      mono: true,
      shimmer: true,
    },
  },
  title_voluntar_og: {
    key: 'title_voluntar_og',
    type: 'profile_title',
    name: 'VOLUNTAR OG',
    name_en: 'VOLUNTAR OG',
    rarity: 'legendary',
    style_config: {
      variant: 'voluntar_og',
      label_ro: 'VOLUNTAR OG',
      label_en: 'VOLUNTAR OG',
      bg: '#09090B',
      border: '#A855F7',
      text: '#FEF3C7',
      foil: true,
      shimmer: true,
    },
  },

  // ─── 5. PROFILE THEMES (6) — Full 4-Color Palettes ──────────────────────
  theme_nord_frost: {
    key: 'theme_nord_frost',
    type: 'profile_theme',
    name: 'Nord Frost',
    name_en: 'Nord Frost',
    rarity: 'common',
    style_config: {
      canvas: '#2E3440',
      card: '#3B4252',
      primary: '#88C0D0',
      secondary: '#5E81AC',
      accent: '#A3BE8C',
      surfaceTint: 'rgba(136, 192, 208, 0.16)',
      border: 'rgba(136, 192, 208, 0.48)',
      nameColor: '#ECEFF4',
      nameColorLight: '#2E3440',
      muted: '#D8DEE9',
    },
  },
  theme_tokyo_night: {
    key: 'theme_tokyo_night',
    type: 'profile_theme',
    name: 'Tokyo Night',
    name_en: 'Tokyo Night',
    rarity: 'rare',
    style_config: {
      canvas: '#1A1B26',
      card: '#24283B',
      primary: '#7AA2F7',
      secondary: '#BB9AF7',
      accent: '#7DCFFF',
      surfaceTint: 'rgba(122, 162, 247, 0.16)',
      border: 'rgba(122, 162, 247, 0.52)',
      nameColor: '#C0CAF5',
      nameColorLight: '#1A1B26',
      muted: '#9AA5CE',
    },
  },
  theme_gruvbox_retro: {
    key: 'theme_gruvbox_retro',
    type: 'profile_theme',
    name: 'Gruvbox Retro',
    name_en: 'Gruvbox Retro',
    rarity: 'rare',
    style_config: {
      canvas: '#1D2021',
      card: '#282828',
      primary: '#D79921',
      secondary: '#D65D0E',
      accent: '#B8BB26',
      surfaceTint: 'rgba(215, 153, 33, 0.16)',
      border: 'rgba(215, 153, 33, 0.52)',
      nameColor: '#EBDBB2',
      nameColorLight: '#3C3836',
      muted: '#BDAE93',
    },
  },
  theme_catppuccin_mocha: {
    key: 'theme_catppuccin_mocha',
    type: 'profile_theme',
    name: 'Catppuccin Mocha',
    name_en: 'Catppuccin Mocha',
    rarity: 'epic',
    style_config: {
      canvas: '#1E1E2E',
      card: '#313244',
      primary: '#F5C2E7',
      secondary: '#CBA6F7',
      accent: '#94E2D5',
      surfaceTint: 'rgba(245, 194, 231, 0.16)',
      border: 'rgba(245, 194, 231, 0.52)',
      nameColor: '#F5E0DC',
      nameColorLight: '#313244',
      muted: '#BAC2DE',
    },
  },
  theme_synthwave_84: {
    key: 'theme_synthwave_84',
    type: 'profile_theme',
    name: "Synthwave '84",
    name_en: "Synthwave '84",
    rarity: 'epic',
    style_config: {
      canvas: '#160B29',
      card: '#241442',
      primary: '#FF2A85',
      secondary: '#7B2CBF',
      accent: '#00F0FF',
      surfaceTint: 'rgba(255, 42, 133, 0.18)',
      border: 'rgba(255, 42, 133, 0.56)',
      nameColor: '#FEDE5D',
      nameColorLight: '#3B0764',
      muted: '#C4B5FD',
    },
  },
  theme_dracula_neon: {
    key: 'theme_dracula_neon',
    type: 'profile_theme',
    name: 'Dracula Neon',
    name_en: 'Dracula Neon',
    rarity: 'legendary',
    style_config: {
      canvas: '#1E1F29',
      card: '#282A36',
      primary: '#BD93F9',
      secondary: '#FF79C6',
      accent: '#50FA7B',
      surfaceTint: 'rgba(189, 147, 249, 0.18)',
      border: 'rgba(189, 147, 249, 0.6)',
      nameColor: '#F8F8F2',
      nameColorLight: '#282A36',
      muted: '#BD93F9',
    },
  },
};

export function resolveCosmeticObject(cosmeticOrKey) {
  if (!cosmeticOrKey) return null;
  if (typeof cosmeticOrKey === 'string') {
    return COSMETIC_PRESETS_MAP[cosmeticOrKey] || null;
  }
  if (typeof cosmeticOrKey === 'object') {
    const fallback = cosmeticOrKey.key ? COSMETIC_PRESETS_MAP[cosmeticOrKey.key] : null;
    if (fallback) {
      return {
        ...fallback,
        ...cosmeticOrKey,
        style_config: {
          ...(fallback.style_config || {}),
          ...(cosmeticOrKey.style_config || {}),
        },
      };
    }
    return cosmeticOrKey;
  }
  return null;
}

export function resolveBackgroundCosmetic(userOrBg, keyFallback) {
  if (!userOrBg && !keyFallback) return null;
  if (typeof userOrBg === 'string') {
    return COSMETIC_PRESETS_MAP[userOrBg] || null;
  }
  if (userOrBg && typeof userOrBg === 'object') {
    if (userOrBg.type === 'profile_background') {
      return resolveCosmeticObject(userOrBg);
    }
    if (userOrBg.profile_background) {
      return resolveCosmeticObject(userOrBg.profile_background);
    }
    const key = userOrBg.profile_background_key || keyFallback;
    if (key && COSMETIC_PRESETS_MAP[key]) {
      return COSMETIC_PRESETS_MAP[key];
    }
    if (userOrBg.profile_background_url && String(userOrBg.profile_background_url).trim()) {
      return {
        key: key || 'custom_bg',
        type: 'profile_background',
        name: userOrBg.profile_background_name || 'Background',
        asset_url: userOrBg.profile_background_url,
        style_config: {},
      };
    }
  }
  if (keyFallback && COSMETIC_PRESETS_MAP[keyFallback]) {
    return COSMETIC_PRESETS_MAP[keyFallback];
  }
  return null;
}

export function hasCustomBackground(userOrBg) {
  const bg = resolveBackgroundCosmetic(userOrBg);
  if (!bg) return false;
  return Boolean(bg.style_config?.sceneType || (bg.asset_url && String(bg.asset_url).trim()));
}

export function resolveThemePalette(themeOrKey) {
  const obj = resolveCosmeticObject(themeOrKey);
  if (!obj?.style_config) return null;
  const cfg = obj.style_config;
  return {
    key: obj.key,
    name: obj.name,
    canvas: cfg.canvas || null,
    card: cfg.card || null,
    primary: cfg.primary || '#2563EB',
    secondary: cfg.secondary || cfg.primary || '#1D4ED8',
    accent: cfg.accent || cfg.primary || '#38BDF8',
    surfaceTint: cfg.surfaceTint || 'rgba(37, 99, 235, 0.14)',
    border: cfg.border || 'rgba(56, 189, 248, 0.45)',
    nameColor: cfg.nameColor || '#FFFFFF',
    nameColorLight: cfg.nameColorLight || cfg.primary || '#1E293B',
    muted: cfg.muted || '#CBD5E1',
  };
}

export function resolveAssetUrl(url) {
  if (!url || typeof url !== 'string' || !url.trim()) return null;
  const clean = url.trim();
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  return `${api.defaults.baseURL}${clean.startsWith('/') ? '' : '/'}${clean}`;
}

export function getRarityMeta(rarity) {
  return RARITY_META[rarity] || RARITY_META.common;
}
