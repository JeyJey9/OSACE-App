<template>
  <div class="profile-page">
    <div class="top-nav-row">
      <button type="button" class="btn-secondary btn-sm" @click="goBack">
        <ArrowLeftIcon :size="15" />
        <span>Înapoi</span>
      </button>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <p>Se încarcă profilul voluntarului...</p>
    </div>

    <div v-else-if="errorMsg" class="empty-state glass-panel">
      <h3>{{ errorMsg }}</h3>
      <button type="button" class="btn-primary btn-sm" @click="goBack" style="margin-top: 1rem;">
        Înapoi
      </button>
    </div>

    <div v-else-if="profile" class="profile-container" :style="profileContainerThemeStyle">
      <!-- 1. PROFILE HEADER -->
      <div
        class="profile-header glass-panel-elevated"
        :class="{
          'has-custom-bg': bgMeta.hasCustomBg,
          'has-custom-theme': Boolean(profile.profile_theme),
        }"
        :style="profileHeaderBgStyle"
      >
        <div v-if="bgMeta.isDvd" class="dvd-bounce-layer" aria-hidden="true">
          <div class="dvd-bounce-x">
            <div class="dvd-bounce-y">
              <img src="/osace.png" alt="" class="dvd-logo-img" />
            </div>
          </div>
        </div>

        <div v-if="headerEffect.type" class="profile-effect-layer" aria-hidden="true">
          <span
            v-for="dot in headerEffect.dots"
            :key="dot.id"
            :class="['effect-dot', `effect-${headerEffect.type}`]"
            :style="dot.style"
          >{{ dot.glyph }}</span>
        </div>

        <div class="avatar-wrapper" :class="avatarFrameMeta ? `frame-${avatarFrameMeta.variant}` : ''">
          <div v-if="avatarFrameMeta" class="avatar-frame-ring" :style="avatarFrameMeta.ringStyle"></div>
          <span v-if="avatarFrameMeta?.isLegend" class="avatar-legend-spark" :title="profile.avatar_frame?.name || ''">{{ avatarFrameMeta.badgeGlyph || '✦' }}</span>
          <img
            v-if="profile.avatar_url"
            :src="resolveMediaUrl(profile.avatar_url)"
            class="avatar-large"
            alt="Avatar"
          />
          <div v-else class="avatar-large placeholder">
            {{ (profile.display_name || profile.first_name || 'V').charAt(0).toUpperCase() }}
          </div>
        </div>

        <div class="user-meta-header">
          <h2 :style="profile.profile_theme?.style_config?.nameColor ? { color: profile.profile_theme.style_config.nameColor } : {}">
            {{ profile.display_name || `${profile.first_name || ''} ${profile.last_name || ''}`.trim() }}
          </h2>
          <div
            v-if="profileTitleMeta"
            class="cosmetic-title-pill"
            :class="{
              shimmer: profileTitleMeta.shimmer,
              'is-mono': profileTitleMeta.mono,
              'is-icon-only': profileTitleMeta.iconOnly,
              'is-foil': profileTitleMeta.foil,
            }"
            :style="profileTitleMeta.style"
            :aria-label="profileTitleMeta.ariaLabel"
          >
            <span v-if="profileTitleMeta.iconOnly" class="sakura-crest-icon" aria-hidden="true">🌸</span>
            <template v-else>
              <span v-if="profileTitleMeta.ledColor" class="title-led-dot" :style="{ background: profileTitleMeta.ledColor }"></span>
              <span v-if="profileTitleMeta.foil" class="title-foil-star">✦</span>
              <span>{{ profileTitleMeta.label }}</span>
              <span v-if="profileTitleMeta.cursor" class="title-term-cursor"></span>
            </template>
          </div>
          <span class="handle" v-if="profile.first_name || profile.last_name">
            {{ profile.first_name }} {{ profile.last_name }} · @{{ profile.display_name }}
          </span>
          <div class="badges-row">
            <span :class="['badge-pill', getRoleBadgeClass(profile.role)]">
              {{ displayRole(profile.role) }}
            </span>
            <span v-if="profile.created_at" class="badge-pill badge-blue">
              Membru din {{ formatDateRo(profile.created_at) }}
            </span>
          </div>
        </div>
      </div>

      <!-- BADGE SHOWCASE (PINNED TOP 3) -->
      <div v-if="(profile.showcase_badges || []).length > 0" class="section-card glass-panel">
        <div class="section-title-row">
          <div class="title-with-icon">
            <AwardIcon :size="20" class="text-primary" />
            <h3>Vitrină Insigne (Top 3)</h3>
          </div>
        </div>
        <div class="showcase-grid">
          <div
            v-for="sb in profile.showcase_badges"
            :key="sb.id"
            class="showcase-slot glass-panel"
            :style="profile.profile_theme?.style_config?.border ? { borderColor: profile.profile_theme.style_config.border } : {}"
            @click="selectedBadgeModal = sb"
          >
            <div class="showcase-icon" :style="profile.profile_theme?.style_config?.primary ? { color: profile.profile_theme.style_config.primary } : {}">
              <component :is="getBadgeIcon(sb.icon_name)" :size="26" />
            </div>
            <span class="showcase-name">{{ sb.name }}</span>
          </div>
        </div>
      </div>

      <!-- 2. STATS & PERIOD FILTERS -->
      <div class="section-card glass-panel">
        <div class="section-title-row">
          <div class="title-with-icon">
            <TrophyIcon :size="20" class="text-secondary" />
            <h3>Statistici Voluntariat</h3>
          </div>

          <div class="period-filters">
            <select v-model="selectedYear" @change="onYearChange" class="year-select">
              <option v-for="y in yearOptions" :key="y.startYear" :value="y.startYear">
                Anul {{ y.label }}
              </option>
              <option value="all">Din Toate Timpurile</option>
            </select>

            <select
              v-if="selectedYear !== 'all'"
              v-model="selectedMonth"
              @change="loadPeriodData"
              class="year-select"
            >
              <option v-for="m in ACADEMIC_MONTH_OPTIONS" :key="m.value" :value="m.value">
                {{ m.label }}
              </option>
            </select>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card glass-panel">
            <span class="stat-value">{{ totalHours.toFixed(1) }}</span>
            <span class="stat-label">Ore Acumulate</span>
          </div>
          <div class="stat-card glass-panel">
            <span class="stat-value">{{ profile.rank ? `#${profile.rank}` : '—' }}</span>
            <span class="stat-label">Loc Clasament</span>
          </div>
          <div class="stat-card glass-panel">
            <span class="stat-value">{{ profile.events_count ?? pastEvents.length }}</span>
            <span class="stat-label">Activități</span>
          </div>
          <div class="stat-card glass-panel">
            <span class="stat-value">{{ badges.length }}</span>
            <span class="stat-label">Realizări Deblocate</span>
          </div>
        </div>

        <!-- Category Distribution Bar -->
        <div v-if="categorySegments.length > 0" class="breakdown-box">
          <div class="bar-track">
            <div
              v-for="seg in categorySegments"
              :key="seg.key"
              class="bar-segment"
              :style="{ flex: seg.hours, backgroundColor: seg.color }"
              :title="`${seg.label}: ${seg.hours.toFixed(1)}h`"
            />
          </div>
          <div class="legend-row">
            <div v-for="seg in categorySegments" :key="seg.key" class="legend-item">
              <span class="legend-dot" :style="{ backgroundColor: seg.color }"></span>
              <span class="legend-text">
                {{ seg.label }}: <strong>{{ seg.hours.toFixed(1) }}h</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. BADGES -->
      <div class="section-card glass-panel">
        <div class="section-title-row">
          <div class="title-with-icon">
            <AwardIcon :size="20" class="text-primary" />
            <h3>Realizări ({{ badges.length }})</h3>
          </div>
        </div>

        <div v-if="badges.length === 0" class="empty-state">
          Acest voluntar nu a deblocat încă realizări.
        </div>
        <div v-else class="badges-grid">
          <div
            v-for="b in badges"
            :key="b.id"
            class="badge-card glass-panel earned"
            @click="selectedBadgeModal = b"
          >
            <div class="badge-icon-box">
              <component :is="getBadgeIcon(b.icon_name || b.icon)" :size="28" />
            </div>
            <h4 class="badge-name">{{ b.name }}</h4>
            <p class="badge-desc">{{ b.description }}</p>
            <span v-if="b.period_label" class="badge-period-pill">{{ b.period_label }}</span>
            <span v-else class="badge-earned-tag">Deblocat</span>
          </div>
        </div>
      </div>

      <!-- 4. SPECIAL CONTRIBUTIONS -->
      <div class="section-card glass-panel">
        <div class="section-title-row">
          <div class="title-with-icon">
            <StarIcon :size="20" class="text-secondary" />
            <h3>Contribuții Speciale ({{ contributions.length }})</h3>
          </div>
        </div>

        <div v-if="contributions.length === 0" class="empty-state">
          Nicio contribuție specială în perioada selectată.
        </div>
        <div v-else class="contributions-list">
          <div v-for="cont in contributions" :key="cont.id" class="contribution-item glass-panel">
            <div class="cont-top">
              <h4>{{ cont.title }}</h4>
              <span class="hours-tag">+{{ cont.awarded_hours }}h</span>
            </div>
            <p class="cont-desc">{{ cont.description }}</p>
            <span class="cont-date">{{ formatDateRo(cont.created_at) }}</span>
          </div>
        </div>
      </div>

      <!-- 5. PAST EVENTS HISTORY -->
      <div class="section-card glass-panel">
        <div class="section-title-row">
          <div class="title-with-icon">
            <CalendarIcon :size="20" class="text-primary" />
            <h3>Istoric Activități ({{ pastEvents.length }})</h3>
          </div>
        </div>

        <div v-if="pastEvents.length === 0" class="empty-state">
          Nicio activitate finalizată în perioada selectată.
        </div>
        <div v-else class="events-history-list">
          <div v-for="ev in pastEvents" :key="ev.id" class="history-item glass-panel">
            <div class="hist-info">
              <h4>{{ ev.title }}</h4>
              <span class="hist-meta">{{ formatDateRo(ev.start_time) }} · {{ ev.location || 'Sediul OSACE' }}</span>
            </div>
            <div class="hist-hours">
              <span class="hours-val">+{{ ev.awarded_hours ?? ev.duration_hours }}h</span>
              <span class="hist-status" :class="ev.confirmation_status">
                {{ ev.confirmation_status === 'attended' ? 'Prezent' : 'Check-in' }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Badge Detail Modal -->
    <div v-if="selectedBadgeModal" class="modal-overlay" @click="selectedBadgeModal = null">
      <div class="modal-card glass-panel-elevated" @click.stop>
        <div class="modal-badge-header">
          <div class="modal-badge-icon earned">
            <component :is="getBadgeIcon(selectedBadgeModal.icon_name || selectedBadgeModal.icon)" :size="48" />
          </div>
          <h3>{{ selectedBadgeModal.name }}</h3>
          <span class="badge-pill badge-green">Insignă Obținută</span>
        </div>

        <div class="modal-badge-body">
          <p class="desc">{{ selectedBadgeModal.description }}</p>
          <div v-if="selectedBadgeModal.period_label" class="period-modal-pill">
            Perioada câștigată: <strong>{{ selectedBadgeModal.period_label }}</strong>
          </div>
          <div v-if="selectedBadgeModal.earned_at" class="criteria-box">
            <span class="criteria-title">Obținut la</span>
            <span class="criteria-val">{{ formatDateRo(selectedBadgeModal.earned_at) }}</span>
          </div>
        </div>

        <button type="button" @click="selectedBadgeModal = null" class="btn-secondary" style="width: 100%; margin-top: 1.5rem;">
          Închide
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeftIcon,
  TrophyIcon,
  AwardIcon,
  StarIcon,
  CalendarIcon,
  FlameIcon,
  HeartIcon,
  SparklesIcon,
  MedalIcon,
} from 'lucide-vue-next';
import api from '../services/api';
import {
  ACADEMIC_MONTH_OPTIONS,
  CATEGORY_SEGMENTS,
  getDefaultAcademicYear,
  buildPeriodQuery,
  resolveMediaUrl,
  displayRole,
  formatDateRo,
  resolveRankFallback,
} from '../utils/periodFilters';
import {
  getProfileBackgroundMeta,
  getProfileContainerThemeStyle,
  getProfileHeaderCosmeticStyle,
  getAvatarFrameMeta,
  getProfileTitleMeta,
  getEffectDots,
} from '../utils/profileCosmetics';

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const errorMsg = ref('');
const profile = ref(null);
const badges = ref([]);

const bgMeta = computed(() => getProfileBackgroundMeta(profile.value));
const profileContainerThemeStyle = computed(() => getProfileContainerThemeStyle(profile.value));
const profileHeaderBgStyle = computed(() =>
  getProfileHeaderCosmeticStyle(profile.value, resolveMediaUrl)
);
const avatarFrameMeta = computed(() => getAvatarFrameMeta(profile.value));
const profileTitleMeta = computed(() => getProfileTitleMeta(profile.value));
const headerEffect = computed(() => getEffectDots(profile.value));
const contributions = ref([]);
const pastEvents = ref([]);
const availableYears = ref([]);
const selectedYear = ref(getDefaultAcademicYear());
const selectedMonth = ref('all');
const selectedBadgeModal = ref(null);

const userId = computed(() => route.params.id);

const goBack = () => {
  if (window.history.length > 1) {
    router.back();
  } else {
    router.push({ name: 'leaderboard' });
  }
};

const yearOptions = computed(() => {
  const cur = getDefaultAcademicYear();
  const list = [...availableYears.value];
  if (!list.find((y) => y.startYear === cur)) {
    list.unshift({ startYear: cur, label: `${cur}-${cur + 1}` });
  }
  return list;
});

const totalHours = computed(() => parseFloat(profile.value?.total_hours || 0));

const categorySegments = computed(() => {
  const map = profile.value?.hours_by_category;
  if (!map) return [];
  return CATEGORY_SEGMENTS
    .map((seg) => ({ ...seg, hours: parseFloat(map[seg.key]) || 0 }))
    .filter((seg) => seg.hours > 0);
});

const fetchYearsAndBadges = async () => {
  const [yearsRes, badgesRes] = await Promise.all([
    api.get(`/profile/${userId.value}/available-years`),
    api.get(`/profile/${userId.value}/badges`),
  ]);
  availableYears.value = yearsRes.data || [];
  badges.value = badgesRes.data || [];
};

const loadPeriodData = async () => {
  const query = buildPeriodQuery(selectedYear.value, selectedMonth.value);
  const [profRes, contribRes, eventsRes] = await Promise.all([
    api.get(`/profile/${userId.value}${query}`),
    api.get(`/profile/${userId.value}/contributions${query}`),
    api.get(`/profile/${userId.value}/past-events${query}`),
  ]);
  const prof = { ...(profRes.data || {}) };
  if (prof.rank === undefined) {
    prof.rank = await resolveRankFallback(api, userId.value, selectedYear.value, selectedMonth.value);
  }
  profile.value = prof;
  contributions.value = contribRes.data || [];
  pastEvents.value = eventsRes.data || [];
};

const loadAll = async () => {
  loading.value = true;
  errorMsg.value = '';
  try {
    await Promise.all([fetchYearsAndBadges(), loadPeriodData()]);
  } catch (err) {
    console.error('Eroare la încărcarea profilului public:', err);
    errorMsg.value = err.response?.data?.error || 'Nu s-a putut încărca profilul acestui voluntar.';
  } finally {
    loading.value = false;
  }
};

const onYearChange = () => {
  if (selectedYear.value === 'all') {
    selectedMonth.value = 'all';
  }
  loadPeriodData();
};

const getRoleBadgeClass = (role) => {
  if (role === 'admin') return 'badge-red';
  if (role === 'coordonator') return 'badge-yellow';
  return 'badge-blue';
};

const getBadgeIcon = (iconName) => {
  const lower = (iconName || '').toLowerCase();
  if (lower.includes('flame') || lower.includes('foc')) return FlameIcon;
  if (lower.includes('heart') || lower.includes('inima')) return HeartIcon;
  if (lower.includes('star') || lower.includes('stea')) return StarIcon;
  if (lower.includes('sparkle')) return SparklesIcon;
  if (lower.includes('medal')) return MedalIcon;
  if (lower.includes('trophy')) return TrophyIcon;
  return AwardIcon;
};

onMounted(loadAll);
watch(userId, () => {
  selectedYear.value = getDefaultAcademicYear();
  selectedMonth.value = 'all';
  loadAll();
});
</script>

<style scoped>
.profile-page {
  max-width: 820px;
  margin: 0 auto;
}

.top-nav-row {
  margin-bottom: 1rem;
}

.profile-container {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.profile-header {
  display: flex;
  align-items: center;
  gap: 1.5rem;
  padding: 1.75rem;
  border-radius: 20px;
  flex-wrap: wrap;
  position: relative;
  overflow: hidden;
}

.profile-header > *:not(.profile-effect-layer):not(.dvd-bounce-layer) {
  position: relative;
  z-index: 2;
}

.dvd-bounce-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 1;
}

.dvd-bounce-x {
  position: absolute;
  inset: 0;
  animation: dvdBounceX 7.2s linear infinite alternate;
}

.dvd-bounce-y {
  position: absolute;
  top: 0;
  left: 0;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: rgba(8, 15, 32, 0.75);
  border: 1.5px solid #38bdf8;
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: dvdBounceY 4.8s linear infinite alternate;
}

.dvd-logo-img {
  width: 40px;
  height: 40px;
  object-fit: contain;
}

@keyframes dvdBounceX {
  from { transform: translateX(6px); }
  to { transform: translateX(calc(100% - 62px)); }
}

@keyframes dvdBounceY {
  from { transform: translateY(6px); }
  to { transform: translateY(112px); }
}

.profile-effect-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 1;
}

.effect-dot {
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  opacity: 0.72;
  animation: cosmeticFloat 3s ease-in-out infinite;
}

.effect-dot.effect-cyber_rain,
.effect-dot.effect-rain {
  width: 2px;
  height: 16px;
  border-radius: 2px;
  transform: rotate(14deg);
  animation-name: cosmeticRain;
  animation-timing-function: linear;
}

.effect-dot.effect-arctic_snow,
.effect-dot.effect-sakura_drift {
  width: auto;
  height: auto;
  font-size: 13px;
  line-height: 1;
  animation-name: cosmeticRain;
  animation-timing-function: linear;
}

.effect-dot.effect-matrix_rain {
  width: auto;
  height: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 800;
  animation-name: cosmeticRain;
  animation-timing-function: linear;
}

.effect-dot.effect-oscilloscope {
  left: 0 !important;
  top: 56% !important;
  width: 100%;
  height: 2px;
  background: linear-gradient(90deg, transparent, #22d3ee, #34d399, transparent) !important;
  box-shadow: 0 0 10px #22d3ee !important;
}

.cosmetic-title-pill.is-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.cosmetic-title-pill.is-icon-only {
  border-radius: 999px;
  padding: 0.25rem 0.6rem;
}

.sakura-crest-icon {
  font-size: 0.95rem;
  line-height: 1;
}

.title-led-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 5px;
  animation: cosmeticPulse 1.4s ease-in-out infinite;
}

.title-foil-star {
  color: #fde047;
  margin-right: 4px;
}

.title-term-cursor {
  display: inline-block;
  width: 6px;
  height: 11px;
  background: #4ade80;
  margin-left: 4px;
  animation: termBlink 0.95s steps(1) infinite;
}

@keyframes termBlink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.avatar-wrapper {
  position: relative;
  width: 86px;
  height: 86px;
  flex-shrink: 0;
}

.avatar-frame-ring {
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  z-index: 0;
  animation: spin 4s linear infinite;
}

.frame-pulse .avatar-frame-ring {
  animation: cosmeticPulse 2.4s ease-in-out infinite;
}

.avatar-wrapper .avatar-large {
  position: relative;
  z-index: 1;
}

.avatar-legend-spark {
  position: absolute;
  top: -6px;
  right: -4px;
  z-index: 3;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #78350f;
  border: 1.5px solid #fde68a;
  color: #fde047;
  font-size: 0.72rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cosmetic-title-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.65rem;
  border-radius: 8px;
  border: 1px solid;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.3px;
  margin-bottom: 0.35rem;
}

.showcase-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.85rem;
}

.showcase-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 1rem 0.75rem;
  border-radius: 14px;
  cursor: pointer;
  transition: transform 0.18s ease;
}

.showcase-slot:hover {
  transform: translateY(-2px);
}

.showcase-icon {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(59, 130, 246, 0.16);
  color: #60a5fa;
  margin-bottom: 0.5rem;
}

.showcase-name {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--color-text-primary);
}

.profile-header.has-custom-bg {
  border-color: rgba(255, 255, 255, 0.16);
}

.profile-header.has-custom-bg .user-meta-header h2 {
  color: #ffffff;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7);
}

.profile-header.has-custom-bg .handle {
  color: rgba(255, 255, 255, 0.85);
}

.avatar-wrapper {
  position: relative;
  width: 86px;
  height: 86px;
  flex-shrink: 0;
}

.avatar-large {
  width: 86px;
  height: 86px;
  border-radius: 50%;
  object-fit: cover;
  border: 3px solid var(--color-primary);
  box-shadow: var(--shadow-glow);
}

.avatar-large.placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2.2rem;
  font-weight: 800;
  color: white;
  background: linear-gradient(135deg, var(--color-primary), #1d4ed8);
}

.user-meta-header {
  flex: 1;
}

.user-meta-header h2 {
  font-size: 1.55rem;
  margin-bottom: 0.2rem;
}

.handle {
  font-size: 0.88rem;
  color: var(--color-text-secondary);
  display: block;
  margin-bottom: 0.65rem;
}

.badges-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.section-card {
  padding: 1.5rem;
  border-radius: 18px;
}

.section-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.25rem;
  flex-wrap: wrap;
  gap: 0.85rem;
}

.title-with-icon {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.title-with-icon h3 {
  font-size: 1.15rem;
  margin: 0;
}

.period-filters {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.year-select {
  padding: 0.45rem 0.9rem;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: var(--color-bg-base);
  color: var(--color-text-primary);
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.85rem;
}

.stat-card {
  padding: 1.15rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.stat-value {
  font-size: 1.9rem;
  font-weight: 800;
  font-family: var(--font-heading);
  color: var(--color-text-primary);
}

.stat-label {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.breakdown-box {
  margin-top: 1.15rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-color);
}

.bar-track {
  display: flex;
  height: 10px;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  gap: 2px;
}

.bar-segment {
  height: 100%;
  min-width: 6px;
}

.legend-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem 1.25rem;
  margin-top: 0.75rem;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.legend-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.legend-text strong {
  color: var(--color-text-primary);
}

.badges-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
  gap: 1rem;
}

.badge-card {
  padding: 1.15rem 0.9rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  border-color: rgba(59, 130, 246, 0.38);
  transition: transform 0.2s ease;
}

.badge-card:hover {
  transform: translateY(-3px);
}

.badge-icon-box {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 0.7rem;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(37, 99, 235, 0.3));
  color: #60a5fa;
}

.badge-name {
  font-size: 0.92rem;
  font-weight: 700;
  margin-bottom: 0.25rem;
}

.badge-desc {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  line-height: 1.3;
  margin-bottom: 0.55rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.badge-earned-tag {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--color-success);
}

.badge-period-pill {
  font-size: 0.72rem;
  font-weight: 700;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.3);
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
}

.contributions-list,
.events-history-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.contribution-item {
  padding: 1.15rem;
  border-left: 4px solid #8e44ad;
}

.cont-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.3rem;
}

.cont-top h4 {
  font-size: 0.98rem;
  margin: 0;
}

.hours-tag {
  background: rgba(16, 185, 129, 0.15);
  color: var(--color-success);
  font-weight: 800;
  font-size: 0.85rem;
  padding: 0.2rem 0.6rem;
  border-radius: 8px;
}

.cont-desc {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  margin-bottom: 0.3rem;
}

.cont-date {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.95rem 1.15rem;
}

.hist-info h4 {
  font-size: 0.95rem;
  margin-bottom: 0.15rem;
}

.hist-meta {
  font-size: 0.8rem;
  color: var(--color-text-muted);
}

.hist-hours {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.2rem;
}

.hours-val {
  font-weight: 800;
  color: var(--color-primary);
}

.hist-status {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 0.15rem 0.45rem;
  border-radius: 6px;
}

.hist-status.attended {
  background: rgba(16, 185, 129, 0.15);
  color: #34d399;
}

.hist-status.checked_in {
  background: rgba(59, 130, 246, 0.15);
  color: #60a5fa;
}

.modal-badge-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 1.25rem;
}

.modal-badge-icon {
  width: 76px;
  height: 76px;
  border-radius: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 0.9rem;
}

.modal-badge-icon.earned {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(37, 99, 235, 0.4));
  color: #60a5fa;
}

.modal-badge-body {
  text-align: center;
}

.modal-badge-body .desc {
  font-size: 0.95rem;
  color: var(--color-text-secondary);
  margin-bottom: 1rem;
}

.period-modal-pill {
  display: inline-block;
  padding: 0.45rem 0.9rem;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #fbbf24;
  font-size: 0.85rem;
  margin-bottom: 1rem;
}

.criteria-box {
  background: rgba(15, 23, 42, 0.5);
  padding: 0.75rem 1rem;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.criteria-title {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  text-transform: uppercase;
  font-weight: 600;
}

.criteria-val {
  color: var(--color-text-primary);
  font-weight: 600;
  font-size: 0.88rem;
}

.loading-state,
.empty-state {
  text-align: center;
  padding: 2.5rem 1.5rem;
  color: var(--color-text-secondary);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(59, 130, 246, 0.2);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto 1rem;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes cosmeticPulse {
  0%, 100% { transform: scale(1); opacity: 0.8; }
  50% { transform: scale(1.06); opacity: 1; }
}

@keyframes cosmeticFloat {
  0%, 100% { transform: translateY(0px) scale(0.9); opacity: 0.35; }
  50% { transform: translateY(-10px) scale(1.2); opacity: 0.95; }
}

@keyframes cosmeticEmber {
  0% { transform: translateY(18px) scale(0.7); opacity: 0; }
  25% { opacity: 0.9; }
  100% { transform: translateY(-28px) scale(1.1); opacity: 0; }
}

@keyframes cosmeticRain {
  0% { transform: translateY(-24px); opacity: 0; }
  20% { opacity: 0.8; }
  100% { transform: translateY(36px); opacity: 0; }
}
</style>
