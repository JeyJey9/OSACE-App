import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  StyleSheet,
  Keyboard,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import { searchRooms, getRoomCategory } from '../data/buildingData';
import { searchCampusBuildings } from '../data/campusBuildingsData';
import { getFloorLabel } from './FloorSelector';

const FLOOR_NAME_TO_ID = {
  Demisol: 'B',
  Parter: 'P',
  'Etaj 1': 'E1',
  'Etaj 2': 'E2',
  'Etaj 3': 'E3',
};

const EN_SEARCH_SYNONYMS = [
  [/\b(restrooms?|bathrooms?|toilets?|washrooms?)\b/gi, 'grup sanitar'],
  [/\b(accessible|disabled|handicap)\b/gi, 'accesibil'],
  [/\b(mens?|men's|male|boys)\b/gi, 'baieti'],
  [/\b(womens?|women's|female|girls)\b/gi, 'fete'],
  [/\b(laborator(y|ies)|labs?)\b/gi, 'laborator'],
  [/\b(classrooms?|lecture rooms?)\b/gi, 'sala de curs'],
  [/\b(amphitheatres?|lecture halls?|auditoriums?|main hall)\b/gi, 'amfiteatru'],
  [/\b(entrances?|entry|exit)\b/gi, 'intrare'],
  [/\b(offices?)\b/gi, 'birou'],
  [/\b(study rooms?|cabinets?)\b/gi, 'cabinet'],
  [/\b(librar(y|ies))\b/gi, 'biblioteca'],
  [/\b(copiers?|printers?|copy center)\b/gi, 'copiator'],
  [/\b(corridors?|hallways?)\b/gi, 'coridor'],
  [/\b(basement)\b/gi, 'demisol'],
  [/\b(ground floor)\b/gi, 'parter'],
  [/\bfloor\s*(\d+)\b/gi, 'etaj $1'],
  [/\bwing\s*([gik])\b/gi, 'corp $1'],
  [/\bcentral wing\b/gi, 'corp central'],
  [/\bservosystems\b/gi, 'servosisteme'],
  [/\bdean('s)? office\b/gi, 'decanat'],
  [/\bvice[- ]deans?\b/gi, 'prodecani'],
  [/\bsecretariat\b/gi, 'secretariat'],
  [/\bseminar rooms?\b/gi, 'sala de seminar'],
  [/\bvaulted (hall|entrance)\b/gi, 'bolta'],
  [/\btesting bay\b/gi, 'stand probe'],
  [/\blab hall\b/gi, 'hala laborator'],
  [/\bwing\s*([a-k])\b/gi, 'corp $1'],
];

export function localizeRoomName(roomOrName, language, t) {
  const rawName = typeof roomOrName === 'string' ? roomOrName : roomOrName?.name || '';
  if (!rawName) return t('map.roomFallback');
  if (language !== 'en') return rawName;

  if (rawName === 'Intrarea Principală') return t('map.mainEntrance');
  if (rawName === 'Biblioteca') return t('map.categories.library');
  if (rawName === 'Copiator') return t('map.categories.copier');
  if (rawName === 'Aula Constantin Belea') return 'Constantin Belea Hall';
  if (rawName === 'Amfiteatrul AK1') return 'AK1 Lecture Hall';
  if (rawName === 'Amfiteatrul Corp B') return 'Wing B Lecture Hall';
  if (rawName === 'Decanat') return "Dean's Office";
  if (rawName === 'Prodecani') return 'Vice Deans';
  if (rawName === 'Secretariat') return 'Secretariat';
  if (rawName === 'Hol Intrare cu Boltă') return 'Vaulted Entrance Hall';

  let out = rawName
    .replace(/^Sală de Seminar\b/i, 'Seminar Room')
    .replace(/^Sală Seminar\b/i, 'Seminar Room')
    .replace(/^Sală de Curs\b/i, 'Classroom')
    .replace(/^Sală Curs\b/i, 'Classroom')
    .replace(/^Sală\s*\/\s*Hol\b/i, 'Room / Hall')
    .replace(/^Sala\b/i, 'Room')
    .replace(/^Hală Laborator\s*\/\s*Stand Probe\b/i, 'Lab Hall / Test Bay')
    .replace(/^Laborator Multimedia\b/i, 'Multimedia Lab')
    .replace(/^Laborator Subsol Est\b/i, 'East Basement Lab')
    .replace(/^Laborator\b/i, 'Lab')
    .replace(/^Birou\s*\/\s*Atelier\b/i, 'Office / Workshop')
    .replace(/^Birou\s*\/\s*Cabinet\b/i, 'Office / Study Room')
    .replace(/^Birou\s*\/\s*Laborator\b/i, 'Office / Lab')
    .replace(/^Cabinet\b/i, 'Study Room')
    .replace(/^Birou\b/i, 'Office')
    .replace(/^Grup Sanitar\b/i, 'Restroom')
    .replace(/^Anexă Tehnică(?=\s|$)/i, 'Technical Annex')
    .replace(/^Spațiu Tehnic\b/i, 'Technical Space')
    .replace(/^Subsol Tehnic\s*&\s*Laboratoare\b/i, 'Technical Basement & Labs')
    .replace(/^Subsol Tehnic\b/i, 'Technical Basement')
    .replace(/^Coridor Distribuție\b/i, 'Distribution Corridor')
    .replace(/^Coridor Mezanin\b/i, 'Mezzanine Corridor')
    .replace(/^Coridor Central\b/i, 'Central Corridor')
    .replace(/^Coridor Principal\b/i, 'Main Corridor')
    .replace(/^WC Persoane cu Dizabilități\b/i, 'Accessible Restroom')
    .replace(/^WC Băieți\b/i, "Men's Restroom")
    .replace(/^WC Fete\b/i, "Women's Restroom")
    .replace(/^Coridor\b/i, 'Corridor')
    .replace(/^Hol Aripa Est\b/i, 'East Wing Hallway')
    .replace(/^Hol\b/i, 'Hallway');

  out = out
    .replace(/\bCorp Central\b/g, 'Central Wing')
    .replace(/\bCorp ([A-K])\b/g, 'Wing $1')
    .replace(/\bDemisol\b/g, 'Basement')
    .replace(/\bParter\b/g, 'Ground Floor')
    .replace(/\bEtaj (\d+)\b/g, 'Floor $1')
    .replace(/\bVest\b/g, 'West')
    .replace(/\bEst\b/g, 'East')
    .replace(/\bNord\b/g, 'North')
    .replace(/\bSud\b/g, 'South')
    .replace(/\bServosisteme\b/g, 'Servosystems');

  return out;
}

export function localizeWing(wing, t) {
  if (!wing) return '';
  const key = `map.wings.${wing}`;
  const translated = t(key);
  return translated !== key ? translated : wing;
}

export function localizeBadge(badge, t) {
  if (!badge) return t('map.badges.SALĂ');
  const key = `map.badges.${badge}`;
  const translated = t(key);
  return translated !== key ? translated : badge;
}

export function localizeCategoryLabel(cat, t) {
  if (!cat) return t('map.categories.other');
  if (cat.category === 'toilet') {
    if (cat.label === 'WC Băieți') return t('map.categories.toiletMale');
    if (cat.label === 'WC Fete') return t('map.categories.toiletFemale');
    if (cat.label === 'WC Accesibil') return t('map.categories.toiletAccessible');
    return t('map.categories.toilet');
  }
  if (cat.category === 'corridor') {
    return cat.label === 'Hol' ? t('map.categories.hall') : t('map.categories.corridor');
  }
  const key = `map.categories.${cat.category}`;
  const translated = t(key);
  return translated !== key ? translated : cat.label;
}

export function localizeTagLabel(label, t) {
  if (!label) return '';
  if (FLOOR_NAME_TO_ID[label]) {
    return getFloorLabel(FLOOR_NAME_TO_ID[label], t);
  }
  const wingVal = localizeWing(label, t);
  if (wingVal !== label) return wingVal;

  const tagKey = `map.primaryTags.${label}`;
  const tagVal = t(tagKey);
  if (tagVal !== tagKey) return tagVal;

  return label;
}

const RoomSearchBar = ({
  currentFloor,
  onSelectRoom,
  onQuickNavigateRoom,
  onSelectBuilding,
  favoriteRooms = [],
  recentRooms = [],
  isFavorite,
  onToggleFavorite,
  onClearRecents,
  style,
}) => {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);
  const blurTimerRef = useRef(null);

  const quickFilterTags = useMemo(
    () => [
      {
        id: 'toilet',
        label: t('map.search.tags.toilet'),
        icon: 'water-outline',
        query: t('map.search.tags.toiletQuery'),
        color: '#06b6d4',
      },
      {
        id: 'laboratory',
        label: t('map.search.tags.laboratory'),
        icon: 'flask-outline',
        query: t('map.search.tags.laboratoryQuery'),
        color: '#0284c7',
      },
      {
        id: 'classroom',
        label: t('map.search.tags.classroom'),
        icon: 'school-outline',
        query: t('map.search.tags.classroomQuery'),
        color: '#3b82f6',
      },
      {
        id: 'amphitheatre',
        label: t('map.search.tags.amphitheatre'),
        icon: 'people-outline',
        query: t('map.search.tags.amphitheatreQuery'),
        color: '#8b5cf6',
      },
      {
        id: 'entrance',
        label: t('map.search.tags.entrance'),
        icon: 'log-in-outline',
        query: t('map.search.tags.entranceQuery'),
        color: '#10b981',
      },
    ],
    [t]
  );

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  // Căutare inteligentă cu tag-uri: afișează max 8 sugestii relevante
  const suggestions = useMemo(() => {
    if (!query || query.trim().length === 0) return [];
    const directResults = searchRooms(query, currentFloor);
    let mappedQuery = query;
    for (const [pattern, replacement] of EN_SEARCH_SYNONYMS) {
      mappedQuery = mappedQuery.replace(pattern, replacement);
    }
    if (mappedQuery === query) {
      return directResults.slice(0, 8);
    }
    const mappedResults = searchRooms(mappedQuery, currentFloor);
    const seen = new Set();
    const combined = [];
    for (const room of [...directResults, ...mappedResults]) {
      if (!seen.has(room.id)) {
        seen.add(room.id);
        combined.push(room);
      }
    }
    return combined.slice(0, 8);
  }, [query, currentFloor]);

  const keepDropdownOpen = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setIsFocused(true);
  };

  const handleSelect = (room) => {
    Keyboard.dismiss();
    setQuery('');
    setIsFocused(false);
    if (onSelectRoom) {
      onSelectRoom(room);
    }
  };

  const handleSelectBuildingPress = (building) => {
    Keyboard.dismiss();
    setQuery('');
    setIsFocused(false);
    if (onSelectBuilding) {
      onSelectBuilding(building);
    }
  };

  const handleFilterPress = (filterQuery) => {
    keepDropdownOpen();
    setQuery(filterQuery);
  };

  const handleClear = () => {
    setQuery('');
  };

  const handleCollapse = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    Keyboard.dismiss();
    setIsFocused(false);
  };

  const handleQuickNavigate = (room) => {
    handleCollapse();
    setQuery('');
    if (onQuickNavigateRoom) {
      onQuickNavigateRoom(room);
    }
  };

  const visibleRecentRooms = useMemo(() => {
    if (typeof isFavorite !== 'function') return recentRooms;
    return recentRooms.filter((r) => !isFavorite(r.id));
  }, [recentRooms, isFavorite]);

  const buildingSuggestions = useMemo(() => {
    if (!onSelectBuilding || !query || query.trim().length === 0) return [];
    return searchCampusBuildings(query, t);
  }, [query, onSelectBuilding, t]);

  const styles = useMemo(() => createStyles(colors, isDark, isFocused), [colors, isDark, isFocused]);

  const renderRoomRow = (item, keyPrefix = 'sug', showQuickNav = false) => {
    const cat = getRoomCategory(item);
    const floorLabel = getFloorLabel(item.floor, t);
    const starred = typeof isFavorite === 'function' ? isFavorite(item.id) : false;

    return (
      <View key={`${keyPrefix}-${item.id}`} style={styles.suggestionItem}>
        <TouchableOpacity
          style={styles.suggestionMainArea}
          activeOpacity={0.7}
          onPress={() => handleSelect(item)}
        >
          <View style={[styles.roomCodeBadge, { backgroundColor: cat.color }]}>
            <Text style={styles.roomCodeText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {localizeBadge(cat.badge, t)}
            </Text>
          </View>
          <View style={[styles.suggestionDetails, { minWidth: 0 }]}>
            <Text style={styles.suggestionTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {localizeRoomName(item, language, t)}
            </Text>
            <Text style={styles.suggestionSubtitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {localizeWing(item.wing, t)} • {floorLabel} • {localizeCategoryLabel(cat, t)}
            </Text>
          </View>
        </TouchableOpacity>

        {showQuickNav && onQuickNavigateRoom && (
          <TouchableOpacity
            style={styles.quickNavBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityLabel={t('map.search.quickNavigateA11y')}
            onPress={() => handleQuickNavigate(item)}
          >
            <Ionicons name="navigate" size={16} color={colors.primary} />
          </TouchableOpacity>
        )}

        {onToggleFavorite ? (
          <TouchableOpacity
            style={styles.starBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            accessibilityLabel={t('map.search.favoriteA11y')}
            onPress={() => {
              keepDropdownOpen();
              onToggleFavorite(item);
            }}
          >
            <Ionicons
              name={starred ? 'star' : 'star-outline'}
              size={18}
              color={starred ? '#f59e0b' : isDark ? '#64748b' : '#94a3b8'}
            />
          </TouchableOpacity>
        ) : (
          <Ionicons
            name="chevron-forward"
            size={16}
            color={isDark ? '#64748b' : '#94a3b8'}
          />
        )}
      </View>
    );
  };

  return (
    <View style={[styles.wrapper, style]}>
      {/* Bara Principală de Căutare */}
      <View style={styles.inputContainer}>
        <Ionicons
          name="search-outline"
          size={18}
          color={isDark ? '#94a3b8' : '#64748b'}
          style={styles.searchIcon}
        />
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholder={t('map.search.placeholder')}
          placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
          value={query}
          onChangeText={setQuery}
          maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          onFocus={() => {
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            setIsFocused(true);
          }}
          onBlur={() => {
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            blurTimerRef.current = setTimeout(() => setIsFocused(false), 250);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {query.length > 0 ? (
          <TouchableOpacity
            onPress={handleClear}
            style={styles.clearButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="close-circle"
              size={18}
              color={isDark ? '#94a3b8' : '#94a3b8'}
            />
          </TouchableOpacity>
        ) : isFocused ? (
          <TouchableOpacity
            onPress={handleCollapse}
            style={styles.clearButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={t('map.search.collapseSearchA11y')}
          >
            <Ionicons
              name="chevron-up"
              size={19}
              color={isDark ? '#94a3b8' : '#64748b'}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Dropdown Rezultate & Tag-uri Rapide */}
      {isFocused && (
        <View style={styles.suggestionsContainer}>
          {/* Bară de Tag-uri Rapide */}
          <View style={styles.quickTagsSection}>
            <Text style={styles.quickTagsHeader}>{t('map.search.quickCategories')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.quickTagsScroll}
            >
              {quickFilterTags.map((tag) => (
                <TouchableOpacity
                  key={tag.id}
                  style={[
                    styles.quickTagChip,
                    query.toLowerCase().trim() === tag.query.toLowerCase() && {
                      backgroundColor: isDark ? 'rgba(14, 165, 233, 0.2)' : 'rgba(14, 165, 233, 0.12)',
                      borderColor: tag.color,
                    },
                  ]}
                  activeOpacity={0.7}
                  onPress={() => handleFilterPress(tag.query)}
                >
                  <Ionicons name={tag.icon} size={14} color={tag.color} style={{ marginRight: 5 }} />
                  <Text
                    style={[styles.quickTagText, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {tag.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Listă Sugestii / Favorite / Recente */}
          {query.trim().length === 0 ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={styles.resultsList}
              showsVerticalScrollIndicator={false}
            >
              {favoriteRooms.length > 0 && (
                <View>
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionHeaderLeft}>
                      <Ionicons name="star" size={13} color="#f59e0b" style={{ marginRight: 5 }} />
                      <Text style={styles.sectionHeaderText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                        {t('map.search.favoritesHeader')}
                      </Text>
                    </View>
                  </View>
                  {favoriteRooms.map((item) => renderRoomRow(item, 'fav', true))}
                </View>
              )}

              {visibleRecentRooms.length > 0 && (
                <View>
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionHeaderLeft}>
                      <Ionicons name="time-outline" size={13} color={colors.textSecondary} style={{ marginRight: 5 }} />
                      <Text style={styles.sectionHeaderText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                        {t('map.search.recentsHeader')}
                      </Text>
                    </View>
                    {onClearRecents && (
                      <TouchableOpacity
                        hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                        onPress={() => {
                          keepDropdownOpen();
                          onClearRecents();
                        }}
                      >
                        <Text style={styles.clearRecentsText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                          {t('map.search.clearRecents')}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {visibleRecentRooms.map((item) => renderRoomRow(item, 'rec', true))}
                </View>
              )}

              {favoriteRooms.length === 0 && visibleRecentRooms.length === 0 && (
                <View style={styles.emptySavedBox}>
                  <Ionicons name="star-outline" size={16} color={isDark ? '#64748b' : '#94a3b8'} style={{ marginRight: 6 }} />
                  <Text style={styles.emptySavedText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                    {t('map.search.emptySavedHint')}
                  </Text>
                </View>
              )}
            </ScrollView>
          ) : buildingSuggestions.length > 0 || suggestions.length > 0 ? (
            <FlatList
              data={suggestions}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              style={styles.resultsList}
              ListHeaderComponent={
                buildingSuggestions.length > 0 ? (
                  <View>
                    {buildingSuggestions.map((b) => (
                      <TouchableOpacity
                        key={`bldg-${b.id}`}
                        style={styles.suggestionItem}
                        activeOpacity={0.7}
                        onPress={() => handleSelectBuildingPress(b)}
                      >
                        <View
                          style={[
                            styles.roomCodeBadge,
                            {
                              backgroundColor:
                                b.status === 'open'
                                  ? '#0284c7'
                                  : b.status === 'renovation'
                                    ? '#d97706'
                                    : '#4f46e5',
                            },
                          ]}
                        >
                          <Text style={styles.roomCodeText} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                            {t('map.search.buildingBadge')}
                          </Text>
                        </View>
                        <View style={[styles.suggestionDetails, { minWidth: 0 }]}>
                          <Text style={styles.suggestionTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                            {t(b.nameKey)}
                          </Text>
                          <Text style={styles.suggestionSubtitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                            {b.code} • {t(b.metaKey)}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={isDark ? '#64748b' : '#94a3b8'} />
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null
              }
              renderItem={({ item }) => renderRoomRow(item, 'sug')}
            />
          ) : (
            <View style={styles.noResultsBox}>
              <Ionicons name="search-outline" size={20} color={isDark ? '#64748b' : '#94a3b8'} style={{ marginBottom: 4 }} />
              <Text style={styles.noResultsText}>{t('map.search.noResults', { query })}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const createStyles = (colors, isDark, isFocused) =>
  StyleSheet.create({
    wrapper: {
      zIndex: 30,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
      borderRadius: 14,
      paddingHorizontal: 12,
      height: 46,
      borderWidth: 1,
      borderColor: isFocused
        ? colors.primary
        : isDark
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(0, 0, 0, 0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.12,
      shadowRadius: 6,
      elevation: 4,
    },
    searchIcon: {
      marginRight: 8,
    },
    input: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 0,
    },
    clearButton: {
      padding: 4,
    },
    suggestionsContainer: {
      position: 'absolute',
      top: 52,
      left: 0,
      right: 0,
      backgroundColor: isDark ? '#1e293b' : '#ffffff',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.18,
      shadowRadius: 10,
      elevation: 7,
      maxHeight: 320,
      overflow: 'hidden',
    },
    quickTagsSection: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.4)' : '#f8fafc',
    },
    quickTagsHeader: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 6,
      marginLeft: 2,
    },
    quickTagsScroll: {
      flexDirection: 'row',
      gap: 6,
      paddingRight: 8,
    },
    quickTagChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#ffffff',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#e2e8f0',
    },
    quickTagText: {
      fontSize: 12,
      fontWeight: '600',
    },
    resultsList: {
      maxHeight: 240,
    },
    suggestionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
    },
    suggestionMainArea: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },
    quickNavBtn: {
      padding: 6,
      marginLeft: 2,
      borderRadius: 8,
      backgroundColor: isDark ? 'rgba(14, 165, 233, 0.14)' : 'rgba(14, 165, 233, 0.1)',
    },
    starBtn: {
      padding: 6,
      marginLeft: 4,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 4,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.25)' : '#f8fafc',
    },
    sectionHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    sectionHeaderText: {
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      color: colors.textSecondary,
    },
    clearRecentsText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.primary,
    },
    emptySavedBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      paddingHorizontal: 14,
    },
    emptySavedText: {
      fontSize: 12,
      color: colors.textSecondary,
      flexShrink: 1,
      textAlign: 'center',
    },
    roomCodeBadge: {
      backgroundColor: colors.primary,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 6,
      marginRight: 10,
      minWidth: 46,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roomCodeText: {
      color: '#ffffff',
      fontWeight: '800',
      fontSize: 11,
    },
    suggestionDetails: {
      flex: 1,
    },
    suggestionTitle: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    suggestionSubtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
    },
    noResultsBox: {
      paddingVertical: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    noResultsText: {
      fontSize: 13,
      color: colors.textSecondary,
    },
  });

export default RoomSearchBar;
