// src/features/Cosmetics/cosmetics.service.js

const DEPRECATED_STARTER_KEYS = [
  // Old v1 frames (5)
  'frame_osace_pulse',
  'frame_cyber_neon',
  'frame_solar_flare',
  'frame_emerald_matrix',
  'frame_golden_legend',
  // Old v1 raster backgrounds (5)
  'bg_cyber_circuit',
  'bg_aurora_borealis',
  'bg_synthwave_horizon',
  'bg_deep_nebula',
  'bg_golden_obsidian',
  // Old v1 & retired effects
  'effect_starlight',
  'effect_floating_embers',
  'effect_neon_rain',
  'effect_aurora_shimmer',
  'effect_constellation',
  // Old v1 titles (5)
  'title_coffee_powered',
  'title_night_owl',
  'title_code_wizard',
  'title_party_soul',
  'title_osace_legend',
  // Old v1 themes (5)
  'theme_cyber_cyan',
  'theme_emerald_pulse',
  'theme_neon_violet',
  'theme_crimson_blaze',
  'theme_midnight_gold',
];

const STARTER_COSMETICS = [
  // ─── 1. AVATAR FRAMES (8) — Dual-Shape (Squircle + Circle) ───────────────
  {
    key: 'frame_osace_blue',
    type: 'avatar_frame',
    name: 'OSACE Blue',
    name_en: 'OSACE Blue',
    description: 'Ramă curată albastru O.S.A.C.E. cu sclipire fină și colțuri duble.',
    description_en: 'Clean O.S.A.C.E. blue contour frame with a subtle breathing sheen.',
    rarity: 'common',
    points_cost: 45,
    sort_order: 10,
    asset_url: null,
    style_config: {
      variant: 'osace_blue',
      colors: ['#2563EB', '#38BDF8', '#93C5FD'],
      glowColor: '#38BDF8',
      borderWidth: 2.5,
    },
  },
  {
    key: 'frame_carbon_wire',
    type: 'avatar_frame',
    name: 'Carbon Wire',
    name_en: 'Carbon Wire',
    description: 'Cadru minimalist din carbon mat cu marcaje subtile de precizie în colțuri.',
    description_en: 'Minimalist matte carbon wireframe with subtle precision corner ticks.',
    rarity: 'common',
    points_cost: 55,
    sort_order: 20,
    asset_url: null,
    style_config: {
      variant: 'carbon_wire',
      colors: ['#64748B', '#CBD5E1', '#475569'],
      glowColor: '#94A3B8',
      borderWidth: 2.5,
    },
  },
  {
    key: 'frame_cyber_glitch',
    type: 'avatar_frame',
    name: 'Chromatic Glitch',
    name_en: 'Chromatic Glitch',
    description: 'Contur cyber cu aberație cromatică cyan-magenta și segmente HUD.',
    description_en: 'Cybernetic chromatic aberration frame with offset cyan-magenta HUD segments.',
    rarity: 'rare',
    points_cost: 160,
    sort_order: 30,
    asset_url: null,
    style_config: {
      variant: 'cyber_glitch',
      colors: ['#06B6D4', '#EC4899', '#22D3EE'],
      glowColor: '#22D3EE',
      speedMs: 2800,
      borderWidth: 3,
    },
  },
  {
    key: 'frame_sakura_blossom',
    type: 'avatar_frame',
    name: 'Sakura Spirit',
    name_en: 'Sakura Spirit',
    description: 'Ramă delicată roz-sakura decorată cu flori de cireș și reflexii luminoase.',
    description_en: 'Delicate cherry blossom pink frame adorned with floral accents and warm glow.',
    rarity: 'epic',
    points_cost: 220,
    sort_order: 40,
    asset_url: null,
    style_config: {
      variant: 'sakura_blossom',
      colors: ['#FBCFE8', '#F472B6', '#FB7185', '#FDA4AF'],
      glowColor: '#F472B6',
      speedMs: 4200,
      borderWidth: 3.5,
    },
  },
  {
    key: 'frame_arcane_emerald',
    type: 'avatar_frame',
    name: 'Emerald Matrix',
    name_en: 'Emerald Matrix',
    description: 'Inele cyber contrarotative verde smarald cu colțuri HUD de precizie.',
    description_en: 'Counter-rotating emerald cyber rings with precision HUD corner brackets.',
    rarity: 'epic',
    points_cost: 240,
    sort_order: 50,
    asset_url: null,
    style_config: {
      variant: 'arcane_emerald',
      colors: ['#10B981', '#34D399', '#059669', '#6EE7B7'],
      glowColor: '#10B981',
      speedMs: 5000,
      borderWidth: 3.5,
    },
  },
  {
    key: 'frame_pcb_copper',
    type: 'avatar_frame',
    name: 'PCB Copper Gold',
    name_en: 'PCB Copper Gold',
    description: 'Trasee de cupru aurit și pad-uri SMD cu impuls electric de-a lungul ramei.',
    description_en: 'Gold-plated copper PCB traces and solder vias with live signal pulses.',
    rarity: 'epic',
    points_cost: 260,
    sort_order: 60,
    asset_url: null,
    style_config: {
      variant: 'pcb_copper',
      colors: ['#F59E0B', '#D97706', '#34D399', '#FDE68A'],
      glowColor: '#F59E0B',
      speedMs: 3800,
      borderWidth: 3.5,
    },
  },
  {
    key: 'frame_plasma_arc',
    type: 'avatar_frame',
    name: 'Plasma Arc',
    name_en: 'Plasma Arc',
    description: 'Arcuri electrice de plasmă cyan-violet care orbitează neîntrerupt avatarul.',
    description_en: 'High-voltage cyan and violet plasma arcs continuously orbiting your avatar.',
    rarity: 'legendary',
    points_cost: 360,
    sort_order: 70,
    asset_url: null,
    style_config: {
      variant: 'plasma_arc',
      colors: ['#22D3EE', '#818CF8', '#C084FC', '#38BDF8'],
      glowColor: '#818CF8',
      speedMs: 2600,
      borderWidth: 4,
    },
  },
  {
    key: 'frame_holo_prism',
    type: 'avatar_frame',
    name: 'Holo Prism',
    name_en: 'Holo Prism',
    description: 'Ramă legendară holografică prismatică cu cristale și sclipiri iridiscente.',
    description_en: 'Legendary holographic prism border with iridescent facets and star glints.',
    rarity: 'legendary',
    points_cost: 420,
    sort_order: 80,
    asset_url: null,
    style_config: {
      variant: 'holo_prism',
      colors: ['#38BDF8', '#A855F7', '#F472B6', '#FBBF24', '#34D399'],
      glowColor: '#C084FC',
      speedMs: 3200,
      borderWidth: 4,
    },
  },

  // ─── 2. PROFILE BACKGROUNDS (8) — Native Animated / Vector Scenes ────────
  {
    key: 'bg_slate_dots',
    type: 'profile_background',
    name: 'Minimal Dot Grid',
    name_en: 'Minimal Dot Grid',
    description: 'Matrice fină de puncte tehnice pe fundal ardezie întunecat, curat și aerisit.',
    description_en: 'Clean architectural dot matrix over a dark slate surface.',
    rarity: 'common',
    points_cost: 45,
    sort_order: 110,
    asset_url: null,
    style_config: {
      sceneType: 'slate_dots',
      accentColor: '#64748B',
      baseColor: '#0F172A',
    },
  },
  {
    key: 'bg_osace_midnight',
    type: 'profile_background',
    name: 'OSACE Midnight',
    name_en: 'OSACE Midnight',
    description: 'Gradient nocturn oficial albastru O.S.A.C.E. cu valuri geometrice discrete.',
    description_en: 'Official O.S.A.C.E. midnight blue gradient with subtle geometric contour waves.',
    rarity: 'common',
    points_cost: 55,
    sort_order: 120,
    asset_url: null,
    style_config: {
      sceneType: 'osace_midnight',
      accentColor: '#2563EB',
      baseColor: '#09152B',
    },
  },
  {
    key: 'bg_blueprint_grid',
    type: 'profile_background',
    name: 'ACE Blueprint Grid',
    name_en: 'ACE Blueprint Grid',
    description: 'Plan tehnic ingineresc ACE cu rețea milimetrică, axe și radar discret.',
    description_en: 'Engineering ACE blueprint grid with technical crosshairs, arcs, and scan sweep.',
    rarity: 'rare',
    points_cost: 140,
    sort_order: 130,
    asset_url: null,
    style_config: {
      sceneType: 'blueprint_grid',
      accentColor: '#38BDF8',
      baseColor: '#0A1E3D',
    },
  },
  {
    key: 'bg_emerald_circuit',
    type: 'profile_background',
    name: 'Emerald Circuit Pulse',
    name_en: 'Emerald Circuit Pulse',
    description: 'Placă electronică smarald cu magistrale de date și impulsuri luminoase.',
    description_en: 'Emerald silicon circuit traces traversed by luminous data pulses.',
    rarity: 'rare',
    points_cost: 170,
    sort_order: 140,
    asset_url: null,
    style_config: {
      sceneType: 'emerald_circuit',
      accentColor: '#10B981',
      baseColor: '#051A14',
    },
  },
  {
    key: 'bg_sakura_moon',
    type: 'profile_background',
    name: 'Sakura Midnight Moon',
    name_en: 'Sakura Midnight Moon',
    description: 'Lună plină sub cer nocturn indigo, ramuri de cireș și siluete montane.',
    description_en: 'Full moon beneath an indigo night sky with cherry blossom silhouettes and mist.',
    rarity: 'epic',
    points_cost: 220,
    sort_order: 150,
    asset_url: null,
    style_config: {
      sceneType: 'sakura_moon',
      accentColor: '#F472B6',
      baseColor: '#160B24',
    },
  },
  {
    key: 'bg_devboard_gpio',
    type: 'profile_background',
    name: 'DevBoard // GPIO & Scope',
    name_en: 'DevBoard // GPIO & Scope',
    description: 'Pinout GPIO de microcontroller, LED-uri de status și formă de undă osciloscop live.',
    description_en: 'Microcontroller GPIO pin header, status LEDs, and a live oscilloscope trace.',
    rarity: 'epic',
    points_cost: 260,
    sort_order: 160,
    asset_url: null,
    style_config: {
      sceneType: 'devboard_gpio',
      accentColor: '#22D3EE',
      baseColor: '#07131E',
    },
  },
  {
    key: 'bg_pcb_kicad',
    type: 'profile_background',
    name: 'KiCad PCB Schematic',
    name_en: 'KiCad PCB Schematic',
    description: 'Layout PCB profesional cu capsulă QFP, trasee de cupru, via-uri aurii și serigrafie.',
    description_en: 'Pro KiCad-inspired PCB layout with QFP IC, copper bus routing, gold vias, and silkscreen.',
    rarity: 'legendary',
    points_cost: 340,
    sort_order: 170,
    asset_url: null,
    style_config: {
      sceneType: 'pcb_kicad',
      accentColor: '#F59E0B',
      baseColor: '#081C15',
    },
  },
  {
    key: 'bg_osace_dvd',
    type: 'profile_background',
    name: 'O.S.A.C.E. DVD Bounce',
    name_en: 'O.S.A.C.E. DVD Bounce',
    description: 'Sigla oficială O.S.A.C.E. ricoșează retro pe ecran și lovește garantat colțul cu undă de șoc!',
    description_en: 'The official O.S.A.C.E. logo bounces retro-DVD style and is guaranteed to hit the exact corner!',
    rarity: 'legendary',
    points_cost: 380,
    sort_order: 180,
    asset_url: null,
    style_config: {
      sceneType: 'osace_dvd',
      accentColor: '#38BDF8',
      baseColor: '#070B16',
    },
  },

  // ─── 3. PROFILE EFFECTS / PARTICLES (6) ─────────────────────────────────
  {
    key: 'effect_arctic_snow',
    type: 'profile_effect',
    name: 'Arctic Snowfall',
    name_en: 'Arctic Snowfall',
    description: 'Fulgi fini de zăpadă vectoriali care coboară lin cu o ușoară legănare.',
    description_en: 'Crisp vector snowflakes drifting gently down across your profile banner.',
    rarity: 'rare',
    points_cost: 150,
    sort_order: 210,
    asset_url: null,
    style_config: {
      particleType: 'arctic_snow',
      colors: ['#E0F2FE', '#BAE6FD', '#FFFFFF'],
      count: 14,
      speed: 'slow',
    },
  },
  {
    key: 'effect_cyber_rain',
    type: 'profile_effect',
    name: 'Neon Rain',
    name_en: 'Neon Rain',
    description: 'Dâre diagonale neon cyan și magenta cu reflexii fine de cyberpunk.',
    description_en: 'Sleek diagonal cyan and magenta cyberpunk neon rain streaks.',
    rarity: 'rare',
    points_cost: 170,
    sort_order: 220,
    asset_url: null,
    style_config: {
      particleType: 'cyber_rain',
      colors: ['#22D3EE', '#38BDF8', '#EC4899'],
      count: 16,
      speed: 'fast',
    },
  },
  {
    key: 'effect_sakura_drift',
    type: 'profile_effect',
    name: 'Petale Sakura',
    name_en: 'Sakura Drift',
    description: 'Petale roz de cireș purtate lin de vânt pe diagonală peste profil.',
    description_en: 'Translucent cherry blossom petals carried gently across your profile.',
    rarity: 'epic',
    points_cost: 220,
    sort_order: 230,
    asset_url: null,
    style_config: {
      particleType: 'sakura_drift',
      colors: ['#FBCFE8', '#F472B6', '#FDA4AF'],
      count: 13,
      speed: 'slow',
    },
  },
  {
    key: 'effect_matrix_rain',
    type: 'profile_effect',
    name: 'Matrix Code Rain',
    name_en: 'Matrix Code Rain',
    description: 'Coloane verticale de cod binar și hexa verde smarald cu vârf luminos.',
    description_en: 'Vertical columns of glowing emerald binary & hex glyphs raining down.',
    rarity: 'epic',
    points_cost: 240,
    sort_order: 240,
    asset_url: null,
    style_config: {
      particleType: 'matrix_rain',
      colors: ['#34D399', '#10B981', '#A7F3D0'],
      count: 12,
      speed: 'medium',
    },
  },
  {
    key: 'effect_oscilloscope',
    type: 'profile_effect',
    name: 'Oscilloscope Pulse',
    name_en: 'Oscilloscope Pulse',
    description: 'Undă sinusoidală și impulsuri de semnal cyan care traversează bannerul.',
    description_en: 'Live luminous cyan oscilloscope waveform sweeping across your header.',
    rarity: 'epic',
    points_cost: 250,
    sort_order: 250,
    asset_url: null,
    style_config: {
      particleType: 'oscilloscope',
      colors: ['#22D3EE', '#34D399', '#38BDF8'],
      count: 1,
      speed: 'medium',
    },
  },

  // ─── 4. PROFILE TITLES (8) ──────────────────────────────────────────────
  {
    key: 'title_code_braces',
    type: 'profile_title',
    name: '{ }',
    name_en: '{ }',
    description: 'Insignă minimalistă de cod „{ }” pentru pasionații de programare.',
    description_en: 'Minimalist "{ }" code braces pill displayed beside your name.',
    rarity: 'common',
    points_cost: 45,
    sort_order: 310,
    asset_url: null,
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
  {
    key: 'title_code_tag',
    type: 'profile_title',
    name: '</>',
    name_en: '</>',
    description: 'Insignă discretă „</>” pentru cei care construiesc pe web și mobile.',
    description_en: 'Clean "</>" developer tag pill displayed across profiles and lists.',
    rarity: 'common',
    points_cost: 45,
    sort_order: 320,
    asset_url: null,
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
  {
    key: 'title_hex_ff',
    type: 'profile_title',
    name: '0xFF',
    name_en: '0xFF',
    description: 'Valoare maximă pe 8 biți — badge curat în stil monospace.',
    description_en: 'Maximum 8-bit hex value — crisp monospace badge.',
    rarity: 'common',
    points_cost: 50,
    sort_order: 330,
    asset_url: null,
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
  {
    key: 'title_est_2001',
    type: 'profile_title',
    name: 'EST. 2001',
    name_en: 'EST. 2001',
    description: 'Anul fondării O.S.A.C.E. — etichetă clasică, curată și atemporală.',
    description_en: 'O.S.A.C.E. founding year — classic clean heritage badge.',
    rarity: 'common',
    points_cost: 60,
    sort_order: 340,
    asset_url: null,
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
  {
    key: 'title_sakura_icon',
    type: 'profile_title',
    name: 'Sakura',
    name_en: 'Sakura',
    description: 'Insignă pur vizuală: doar floarea de cireș pe sticlă mată roz-nocturn, fără text.',
    description_en: 'Pure visual crest: only the cherry blossom flower on frosted dark-rose glass, zero text.',
    rarity: 'rare',
    points_cost: 120,
    sort_order: 350,
    asset_url: null,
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
  {
    key: 'title_root_osace',
    type: 'profile_title',
    name: 'root@osace:~#',
    name_en: 'root@osace:~#',
    description: 'Prompt de terminal Linux cu cursor care clipește live.',
    description_en: 'Linux terminal prompt pill with a live blinking block cursor.',
    rarity: 'epic',
    points_cost: 180,
    sort_order: 360,
    asset_url: null,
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
  {
    key: 'title_0xace',
    type: 'profile_title',
    name: '0xACE',
    name_en: '0xACE',
    description: 'Etichetă cyber-hex pentru Facultatea de Automatică, Calculatoare și Electronică.',
    description_en: 'Shimmering cyber-hex badge representing the ACE faculty.',
    rarity: 'epic',
    points_cost: 190,
    sort_order: 370,
    asset_url: null,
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
  {
    key: 'title_voluntar_og',
    type: 'profile_title',
    name: 'VOLUNTAR OG',
    name_en: 'VOLUNTAR OG',
    description: 'Titlu legendar cu finisaj metalic auriu și reflexie holografică continuă.',
    description_en: 'Legendary metallic-gold foil title with continuous holographic sheen.',
    rarity: 'legendary',
    points_cost: 340,
    sort_order: 380,
    asset_url: null,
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

  // ─── 5. PROFILE THEMES (6) — Full 4-Color Designer Palettes ──────────────
  {
    key: 'theme_nord_frost',
    type: 'profile_theme',
    name: 'Nord Frost',
    name_en: 'Nord Frost',
    description: 'Paletă arctică completă (4 culori): fundal polar ardezie, carduri mate și accente gheață.',
    description_en: 'Full 4-color Nordic palette: polar slate canvas, frosted cards, and arctic cyan accents.',
    rarity: 'common',
    points_cost: 60,
    sort_order: 410,
    asset_url: null,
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
  {
    key: 'theme_tokyo_night',
    type: 'profile_theme',
    name: 'Tokyo Night',
    name_en: 'Tokyo Night',
    description: 'Paletă nocturnă indigo cu carduri adânci și accente albastru-lavandă și cyan.',
    description_en: 'Deep Tokyo midnight indigo canvas paired with electric periwinkle, violet, and sky accents.',
    rarity: 'rare',
    points_cost: 130,
    sort_order: 420,
    asset_url: null,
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
  {
    key: 'theme_gruvbox_retro',
    type: 'profile_theme',
    name: 'Gruvbox Retro',
    name_en: 'Gruvbox Retro',
    description: 'Estetică retro caldă în tonuri espresso, chihlimbar, teracotă și oliv.',
    description_en: 'Warm retro terminal palette with espresso surfaces, amber gold, burnt orange, and olive.',
    rarity: 'rare',
    points_cost: 140,
    sort_order: 430,
    asset_url: null,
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
  {
    key: 'theme_catppuccin_mocha',
    type: 'profile_theme',
    name: 'Catppuccin Mocha',
    name_en: 'Catppuccin Mocha',
    description: 'Paletă pastel catifelată mocha cu roz flamingo, mov lavandă și mentă.',
    description_en: 'Velvety Mocha palette accented with flamingo pink, mauve, and mint teal.',
    rarity: 'epic',
    points_cost: 210,
    sort_order: 440,
    asset_url: null,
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
  {
    key: 'theme_synthwave_84',
    type: 'profile_theme',
    name: "Synthwave '84",
    name_en: "Synthwave '84",
    description: 'Paletă retro-futuristă mov intens, neon magenta, galben laser și cyan electric.',
    description_en: 'Retro-futuristic purple canvas lit up with hot magenta, laser yellow, and electric cyan.',
    rarity: 'epic',
    points_cost: 240,
    sort_order: 450,
    asset_url: null,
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
  {
    key: 'theme_dracula_neon',
    type: 'profile_theme',
    name: 'Dracula Neon',
    name_en: 'Dracula Neon',
    description: 'Paletă legendară Dracula: obsidian violet, neon purple, roz electric și verde fosforescent.',
    description_en: 'Legendary Dracula palette: obsidian surface with vivid purple, hot pink, and neon green.',
    rarity: 'legendary',
    points_cost: 340,
    sort_order: 460,
    asset_url: null,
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
];

const COSMETIC_TYPES = new Set([
  'avatar_frame',
  'profile_background',
  'profile_title',
  'profile_theme',
  'profile_effect',
]);

const RARITIES = new Set(['common', 'rare', 'epic', 'legendary']);

const TYPE_TO_USER_COL = {
  avatar_frame: 'avatar_frame_key',
  profile_background: 'profile_background_key',
  profile_title: 'profile_title_key',
  profile_theme: 'profile_theme_key',
  profile_effect: 'profile_effect_key',
};

let cosmeticsCache = null;
let cosmeticsCacheAt = 0;
const CACHE_TTL_MS = 60 * 1000;

function invalidateCosmeticsCache() {
  cosmeticsCache = null;
  cosmeticsCacheAt = 0;
}

function normalizeAssetUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function getCosmeticsMap(pool) {
  const now = Date.now();
  if (cosmeticsCache && now - cosmeticsCacheAt < CACHE_TTL_MS) {
    return cosmeticsCache;
  }

  try {
    const res = await pool.query(
      `SELECT key, type, name, name_en, description, description_en, rarity,
              points_cost, unlock_source, asset_url, style_config,
              required_badge_id, min_total_hours, sort_order, is_active
       FROM profile_cosmetics`
    );
    const map = new Map();
    for (const row of res.rows) {
      map.set(row.key, row);
    }
    cosmeticsCache = map;
    cosmeticsCacheAt = now;
    return map;
  } catch (err) {
    console.warn('[Cosmetics] Eroare la încărcarea cache-ului:', err.message);
    return cosmeticsCache || new Map();
  }
}

function toCompactCosmetic(item) {
  if (!item) return null;
  return {
    key: item.key,
    type: item.type,
    name: item.name,
    name_en: item.name_en || item.name,
    rarity: item.rarity,
    asset_url: normalizeAssetUrl(item.asset_url),
    style_config: item.style_config || {},
  };
}

/**
 * Hidratează obiectele de cosmetice pe unul sau mai multe rânduri de utilizator,
 * fără interogări SQL suplimentare (folosește cache-ul în memorie).
 */
async function enrichUsersWithCosmetics(
  pool,
  rows,
  {
    includeFullProfile = false,
    frameKeyCol = 'avatar_frame_key',
    titleKeyCol = 'profile_title_key',
    frameOutCol = 'avatar_frame',
    titleOutCol = 'profile_title',
  } = {}
) {
  if (!rows) return rows;
  const isArray = Array.isArray(rows);
  const list = isArray ? rows : [rows];
  if (list.length === 0) return rows;

  const map = await getCosmeticsMap(pool);

  for (const row of list) {
    if (!row || typeof row !== 'object') continue;

    const frameKey = row[frameKeyCol];
    const titleKey = row[titleKeyCol];
    const frameItem = frameKey ? map.get(frameKey) : null;
    const titleItem = titleKey ? map.get(titleKey) : null;

    row[frameOutCol] = frameItem && frameItem.is_active ? toCompactCosmetic(frameItem) : null;
    row[titleOutCol] = titleItem && titleItem.is_active ? toCompactCosmetic(titleItem) : null;

    if (includeFullProfile) {
      const themeItem = row.profile_theme_key ? map.get(row.profile_theme_key) : null;
      const effectItem = row.profile_effect_key ? map.get(row.profile_effect_key) : null;
      const bgCosm = row.profile_background_key ? map.get(row.profile_background_key) : null;

      row.profile_theme = themeItem && themeItem.is_active ? toCompactCosmetic(themeItem) : null;
      row.profile_effect = effectItem && effectItem.is_active ? toCompactCosmetic(effectItem) : null;
      row.profile_background = bgCosm && bgCosm.is_active ? toCompactCosmetic(bgCosm) : null;

      // Normalize empty string '' stored in profile_backgrounds.image_url (NOT NULL) back to null
      row.profile_background_url = normalizeAssetUrl(row.profile_background_url);

      if (bgCosm && bgCosm.is_active) {
        if (!row.profile_background_url) {
          row.profile_background_url = normalizeAssetUrl(bgCosm.asset_url);
        }
        if (!row.profile_background_name) {
          row.profile_background_name = bgCosm.name;
        }
      }
    }
  }

  return isArray ? list : list[0];
}

function parsePinnedBadgeIds(raw) {
  let arr = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  const unique = [];
  for (const val of arr) {
    const id = parseInt(val, 10);
    if (!isNaN(id) && id > 0 && !unique.includes(id)) {
      unique.push(id);
      if (unique.length >= 3) break;
    }
  }
  return unique;
}

async function resolveShowcaseBadges(pool, userId, pinnedBadgeIds) {
  const ids = parsePinnedBadgeIds(pinnedBadgeIds);
  if (!userId || ids.length === 0) return [];

  try {
    const res = await pool.query(
      `SELECT b.id, b.key, b.name, b.description, b.icon_name, ub.period_label, ub.earned_at
       FROM user_badges ub
       JOIN badges b ON b.id = ub.badge_id
       WHERE ub.user_id = $1 AND b.id = ANY($2::int[])`,
      [userId, ids]
    );
    const byId = new Map(res.rows.map((r) => [Number(r.id), r]));
    return ids.map((id) => byId.get(id)).filter(Boolean);
  } catch (err) {
    console.warn('[Cosmetics] Eroare la rezolvarea badge showcase:', err.message);
    return [];
  }
}

async function getEquippedCosmeticsForUser(pool, userId) {
  const userRes = await pool.query(
    `SELECT u.profile_background_key, u.avatar_frame_key, u.profile_title_key,
            u.profile_theme_key, u.profile_effect_key, u.pinned_badge_ids,
            pb.image_url AS profile_background_url, pb.name AS profile_background_name
     FROM users u
     LEFT JOIN profile_backgrounds pb ON pb.key = u.profile_background_key AND pb.is_active = true
     WHERE u.id = $1`,
    [userId]
  );
  if (userRes.rowCount === 0) return null;

  const row = userRes.rows[0];
  await enrichUsersWithCosmetics(pool, row, { includeFullProfile: true });
  const pinnedIds = parsePinnedBadgeIds(row.pinned_badge_ids);
  const showcaseBadges = await resolveShowcaseBadges(pool, userId, pinnedIds);

  return {
    profile_background_key: row.profile_background_key || null,
    profile_background_url: normalizeAssetUrl(row.profile_background_url),
    profile_background_name: row.profile_background_name || null,
    profile_background: row.profile_background || null,
    avatar_frame_key: row.avatar_frame_key || null,
    avatar_frame: row.avatar_frame || null,
    profile_title_key: row.profile_title_key || null,
    profile_title: row.profile_title || null,
    profile_theme_key: row.profile_theme_key || null,
    profile_theme: row.profile_theme || null,
    profile_effect_key: row.profile_effect_key || null,
    profile_effect: row.profile_effect || null,
    pinned_badge_ids: pinnedIds,
    showcase_badges: showcaseBadges,
  };
}

async function ensureCosmeticsSchemaAndSeed(pool) {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS profile_cosmetics (
        key VARCHAR(64) PRIMARY KEY,
        type VARCHAR(32) NOT NULL,
        name VARCHAR(120) NOT NULL,
        name_en VARCHAR(120),
        description TEXT,
        description_en TEXT,
        rarity VARCHAR(20) NOT NULL DEFAULT 'common',
        points_cost INTEGER NOT NULL DEFAULT 0 CHECK (points_cost >= 0),
        unlock_source VARCHAR(32) NOT NULL DEFAULT 'shop',
        asset_url TEXT,
        style_config JSONB NOT NULL DEFAULT '{}'::jsonb,
        required_badge_id INTEGER REFERENCES badges(id) ON DELETE SET NULL,
        min_total_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_cosmetics (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cosmetic_key VARCHAR(64) NOT NULL REFERENCES profile_cosmetics(key) ON DELETE CASCADE,
        points_spent INTEGER NOT NULL DEFAULT 0 CHECK (points_spent >= 0),
        acquired_via VARCHAR(32) NOT NULL DEFAULT 'shop',
        acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, cosmetic_key)
      );

      CREATE INDEX IF NOT EXISTS idx_user_cosmetics_user ON user_cosmetics(user_id);

      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS avatar_frame_key VARCHAR(64) REFERENCES profile_cosmetics(key) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS profile_title_key VARCHAR(64) REFERENCES profile_cosmetics(key) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS profile_theme_key VARCHAR(64) REFERENCES profile_cosmetics(key) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS profile_effect_key VARCHAR(64) REFERENCES profile_cosmetics(key) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS pinned_badge_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
    `);

    if (DEPRECATED_STARTER_KEYS.length > 0) {
      await pool.query(
        `UPDATE profile_cosmetics
         SET is_active = false, updated_at = NOW()
         WHERE key = ANY($1::varchar[])`,
        [DEPRECATED_STARTER_KEYS]
      );
      await pool.query(
        `UPDATE profile_backgrounds
         SET is_active = false
         WHERE key = ANY($1::varchar[])`,
        [DEPRECATED_STARTER_KEYS]
      );
    }

    for (const item of STARTER_COSMETICS) {
      await pool.query(
        `INSERT INTO profile_cosmetics (
           key, type, name, name_en, description, description_en, rarity,
           points_cost, unlock_source, asset_url, style_config, sort_order, is_active
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'shop', $9, $10::jsonb, $11, true)
         ON CONFLICT (key) DO UPDATE SET
           type = EXCLUDED.type,
           name = EXCLUDED.name,
           name_en = EXCLUDED.name_en,
           description = EXCLUDED.description,
           description_en = EXCLUDED.description_en,
           rarity = EXCLUDED.rarity,
           points_cost = EXCLUDED.points_cost,
           asset_url = EXCLUDED.asset_url,
           style_config = EXCLUDED.style_config,
           sort_order = EXCLUDED.sort_order,
           is_active = true,
           updated_at = NOW()`,
        [
          item.key,
          item.type,
          item.name,
          item.name_en,
          item.description,
          item.description_en,
          item.rarity,
          item.points_cost,
          item.asset_url,
          JSON.stringify(item.style_config || {}),
          item.sort_order,
        ]
      );

      if (item.type === 'profile_background') {
        await pool.query(
          `INSERT INTO profile_backgrounds (
             key, name, description, image_url, accent_color, unlock_type, unlock_config, sort_order, is_active
           )
           VALUES ($1, $2, $3, $4, $5, 'shop', '{}'::jsonb, $6, true)
           ON CONFLICT (key) DO UPDATE SET
             name = EXCLUDED.name,
             description = EXCLUDED.description,
             image_url = EXCLUDED.image_url,
             accent_color = EXCLUDED.accent_color,
             sort_order = EXCLUDED.sort_order,
             is_active = true`,
          [
            item.key,
            item.name,
            item.description,
            item.asset_url || '',
            item.style_config?.accentColor || '#2563EB',
            item.sort_order,
          ]
        );
      }
    }

    invalidateCosmeticsCache();
    console.log(`[DB] Profile cosmetics schema & ${STARTER_COSMETICS.length} starter items ensured.`);
  } catch (err) {
    console.warn('[DB] Could not ensure profile cosmetics schema/seed:', err.message);
  }
}

module.exports = {
  DEPRECATED_STARTER_KEYS,
  STARTER_COSMETICS,
  COSMETIC_TYPES,
  RARITIES,
  TYPE_TO_USER_COL,
  invalidateCosmeticsCache,
  getCosmeticsMap,
  enrichUsersWithCosmetics,
  parsePinnedBadgeIds,
  resolveShowcaseBadges,
  getEquippedCosmeticsForUser,
  ensureCosmeticsSchemaAndSeed,
};
