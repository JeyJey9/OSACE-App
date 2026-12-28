import React, { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  Switch,
  ScrollView,
  Modal,
  FlatList,
  TextInput,
  Platform,
} from 'react-native';
import { useRoute, useNavigation, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../../../services/api';
import Toast from 'react-native-toast-message';
import DateTimePickerModal from "react-native-modal-datetime-picker";
import Ionicons from '@expo/vector-icons/Ionicons';
import FormContainer from '../../../../components/layout/ScreenContainer';
import FormInput from '../../../../components/forms/FormInput';
import FormButton from '../../../../components/forms/FormButton';
import { useThemeColor } from '../../../../constants/useThemeColor';
import { useTranslation } from '../../../../i18n/LanguageContext';
import screenCache from '../../../../services/screenCache';
import { MAX_UI_FONT_SCALE } from '../../../../utils/responsive';
import {
  allRooms,
  matchRoomFromLocation,
  formatRoomLocationLabel,
  getRoomCategory,
  normalizeSearchStr,
} from '../../../Map/data/buildingData';
import { getFloorLabel } from '../../../Map/components/FloorSelector';
import { localizeRoomName, localizeWing } from '../../../Map/components/RoomSearchBar';

const MULTIPLIER_PRESETS = [1, 1.5, 2, 3];

const formatCleanNum = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

const parseSafeDate = (val) => {
  if (!val) return new Date();
  return new Date(typeof val === 'string' ? val.replace(' ', 'T') : val);
};

const CATEGORY_OPTIONS = {
  sedinta: { icon: 'briefcase', activeColor: '#3498db' },
  social: { icon: 'people', activeColor: '#27ae60' },
  proiect: { icon: 'bulb', activeColor: '#f39c12' },
};

export default function EventFormScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const isFocused = useIsFocused();
  const { colors, isDark } = useThemeColor();
  const { t, intlLocale, language } = useTranslation();
  const insets = useSafeAreaInsets();

  const eventToEdit = route.params?.eventToEdit;
  const eventToDuplicate = route.params?.eventToDuplicate;
  const isEditMode = !!eventToEdit;
  const isDuplicateMode = !!eventToDuplicate;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [duration, setDuration] = useState('1');
  const [hoursMultiplier, setHoursMultiplier] = useState('1');
  const [customMultiplierMode, setCustomMultiplierMode] = useState(false);
  const [category, setCategory] = useState('social');
  const [sendNotification, setSendNotification] = useState(false);
  
  const [startTime, setStartTime] = useState(new Date());
  const [endTime, setEndTime] = useState(new Date(Date.now() + 3600 * 1000));
  
  const [loading, setLoading] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(null);
  const [roomPickerVisible, setRoomPickerVisible] = useState(false);
  const [roomQuery, setRoomQuery] = useState('');

  const matchedMapRoom = useMemo(() => matchRoomFromLocation(location), [location]);

  const selectableRooms = useMemo(() => {
    const base = allRooms.filter((r) => !r.isCorridor);
    const q = normalizeSearchStr(roomQuery);
    if (!q) return base;
    return base.filter((r) => {
      const cat = getRoomCategory(r);
      const haystack = normalizeSearchStr(
        `${r.code || ''} ${r.name || ''} ${r.wing || ''} ${cat.label || ''}`
      );
      return haystack.includes(q);
    });
  }, [roomQuery]);

  useLayoutEffect(() => {
    let headerTitle = t('admin.events.form.navCreate');
    if (isEditMode) headerTitle = t('admin.events.form.navEdit');
    if (isDuplicateMode) headerTitle = t('admin.events.form.navDuplicate');

    navigation.setOptions({
      title: headerTitle,
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          style={{ paddingHorizontal: 8, paddingVertical: 4, justifyContent: 'center', alignItems: 'center' }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, isEditMode, isDuplicateMode, t]);

  useEffect(() => { if (!isFocused) setPickerVisible(null); }, [isFocused]);

  useEffect(() => {
    if (isEditMode) {
      setTitle(eventToEdit.title || '');
      setDescription(eventToEdit.description || '');
      setLocation(eventToEdit.location || '');
      setStartTime(parseSafeDate(eventToEdit.start_time));
      setEndTime(parseSafeDate(eventToEdit.end_time));
      setDuration(String(eventToEdit.duration_hours || '1'));
      const initMult = Number(eventToEdit.hours_multiplier || 1);
      const cleanMult = Number.isFinite(initMult) && initMult >= 0.5 && initMult <= 10 ? initMult : 1;
      setHoursMultiplier(formatCleanNum(cleanMult));
      setCustomMultiplierMode(!MULTIPLIER_PRESETS.includes(cleanMult));
      setCategory(eventToEdit.category || 'social');
    } else if (isDuplicateMode) {
      setTitle(eventToDuplicate.title || '');
      setDescription(eventToDuplicate.description || '');
      setLocation(eventToDuplicate.location || '');
      setDuration(String(eventToDuplicate.duration_hours || '1'));
      const dupMult = Number(eventToDuplicate.hours_multiplier || 1);
      const cleanDupMult = Number.isFinite(dupMult) && dupMult >= 0.5 && dupMult <= 10 ? dupMult : 1;
      setHoursMultiplier(formatCleanNum(cleanDupMult));
      setCustomMultiplierMode(!MULTIPLIER_PRESETS.includes(cleanDupMult));
      setCategory(eventToDuplicate.category || 'social');

      // Duplicare cu offset automat de +24 ore (+1 zi) de la original
      const origStart = parseSafeDate(eventToDuplicate.start_time);
      const origEnd = parseSafeDate(eventToDuplicate.end_time);
      const nextStart = new Date(origStart.getTime() + 24 * 60 * 60 * 1000);
      const nextEnd = new Date(origEnd.getTime() + 24 * 60 * 60 * 1000);
      
      setStartTime(nextStart);
      setEndTime(nextEnd);
    }
  }, [isEditMode, isDuplicateMode, eventToEdit, eventToDuplicate]);

  // Recalculare automată a duratei în ore când se schimbă timpii
  const updateTimes = (pickerType, selectedDate) => {
    let newStart = startTime;
    let newEnd = endTime;

    if (pickerType === 'start') {
      newStart = selectedDate;
      setStartTime(selectedDate);
      if (selectedDate >= endTime) {
        newEnd = new Date(selectedDate.getTime() + 3600 * 1000);
        setEndTime(newEnd);
      }
    } else {
      newEnd = selectedDate;
      setEndTime(selectedDate);
    }

    const diffHours = (newEnd - newStart) / (1000 * 60 * 60);
    if (diffHours > 0) {
      setDuration(diffHours.toFixed(1).replace('.0', ''));
    }
    setPickerVisible(null);
  };

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const parsedDurationPreview = parseFloat(String(duration).trim().replace(',', '.'));
  const parsedMultiplierPreview = parseFloat(String(hoursMultiplier).trim().replace(',', '.'));
  const hasValidPreview =
    Number.isFinite(parsedDurationPreview) &&
    parsedDurationPreview > 0 &&
    Number.isFinite(parsedMultiplierPreview) &&
    parsedMultiplierPreview >= 0.5 &&
    parsedMultiplierPreview <= 10;
  const effectiveHoursPreview = hasValidPreview
    ? Math.round(parsedDurationPreview * parsedMultiplierPreview * 100) / 100
    : 0;

  const performSave = async (eventData, recalculateHours = false) => {
    setLoading(true);
    try {
      if (isEditMode) {
        const res = await api.put(`/api/events/${eventToEdit.id}`, {
          ...eventData,
          recalculate_hours: recalculateHours,
        });
        const recalcCount = Number(res.data?.recalculated_count || 0);
        Toast.show({
          type: 'success',
          text1: t('admin.events.form.editedToastTitle'),
          text2:
            recalculateHours && recalcCount > 0
              ? t('admin.events.form.editedRecalcToastBody', { count: recalcCount })
              : t('admin.events.form.editedToastBody'),
        });
      } else {
        await api.post('/api/events', eventData);
        Toast.show({
          type: 'success',
          text1: isDuplicateMode ? t('admin.events.form.duplicatedToastTitle') : t('admin.events.form.createdToastTitle'),
          text2: isDuplicateMode ? t('admin.events.form.duplicatedToastBody') : t('admin.events.form.createdToastBody'),
        });
      }
      screenCache.invalidate('home_events');
      screenCache.invalidate('my_events');
      navigation.goBack();
    } catch (error) {
      console.error("Eroare salvare event:", error.response?.data);
      Alert.alert(t('common.error'), error.response?.data?.error || t('admin.events.form.saveError'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim() || !location.trim() || !duration || !category) {
      Alert.alert(t('common.error'), t('admin.events.form.missingFields'));
      return;
    }
    if (endTime <= startTime) {
      Alert.alert(t('common.error'), t('admin.events.form.invalidDates'));
      return;
    }
    const parsedDuration = parseFloat(String(duration).trim().replace(',', '.'));
    if (isNaN(parsedDuration) || parsedDuration <= 0) {
      Alert.alert(t('common.error'), t('admin.events.form.invalidDuration'));
      return;
    }
    const rawMultStr = String(hoursMultiplier ?? '1').trim().replace(',', '.');
    const parsedMultiplier = rawMultStr === '' ? 1 : parseFloat(rawMultStr);
    if (!Number.isFinite(parsedMultiplier) || parsedMultiplier < 0.5 || parsedMultiplier > 10) {
      Alert.alert(t('common.error'), t('admin.events.form.invalidMultiplier'));
      return;
    }
    const cleanMultiplier = Math.round(parsedMultiplier * 100) / 100;

    const eventData = {
      title: title.trim(),
      description: description.trim(),
      location: location.trim(),
      start_time: startTime.toISOString(),
      end_time: endTime.toISOString(),
      duration_hours: parsedDuration,
      hours_multiplier: cleanMultiplier,
      category,
      send_notification: sendNotification,
    };

    if (isEditMode) {
      const origDuration = parseFloat(eventToEdit.duration_hours) || 0;
      const origMult = Number(eventToEdit.hours_multiplier || 1);
      const hoursFormulaChanged =
        Math.abs(parsedDuration - origDuration) > 0.001 ||
        Math.abs(cleanMultiplier - origMult) > 0.001;

      if (hoursFormulaChanged) {
        const effectiveNew = Math.round(parsedDuration * cleanMultiplier * 100) / 100;
        Alert.alert(
          t('admin.events.form.recalcPromptTitle'),
          t('admin.events.form.recalcPromptBody', {
            duration: formatCleanNum(parsedDuration),
            mult: formatCleanNum(cleanMultiplier),
            effective: formatCleanNum(effectiveNew),
          }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('admin.events.form.recalcFutureOnlyBtn'),
              onPress: () => performSave(eventData, false),
            },
            {
              text: t('admin.events.form.recalcAllBtn'),
              onPress: () => performSave(eventData, true),
            },
          ]
        );
        return;
      }
    }

    await performSave(eventData, false);
  };

  const renderHeroHeader = () => {
    let iconName = "add-circle-outline";
    let heroTitle = t('admin.events.form.heroCreateTitle');
    let heroSub = t('admin.events.form.heroCreateSub');

    if (isEditMode) {
      iconName = "pencil-outline";
      heroTitle = t('admin.events.form.heroEditTitle');
      heroSub = t('admin.events.form.heroEditSub');
    } else if (isDuplicateMode) {
      iconName = "copy-outline";
      heroTitle = t('admin.events.form.heroDuplicateTitle');
      heroSub = t('admin.events.form.heroDuplicateSub');
    }

    return (
      <View style={styles.heroBanner}>
        <View style={styles.heroIconBadge}>
          <Ionicons name={iconName} size={28} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroBannerTitle}>{heroTitle}</Text>
          <Text style={styles.heroBannerSub}>{heroSub}</Text>
        </View>
      </View>
    );
  };

  const renderCategorySelector = () => (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{t('admin.events.form.categoryLabel')}</Text>
      <View style={styles.categoryOptions}>
        {Object.entries(CATEGORY_OPTIONS).map(([key, { icon, activeColor }]) => {
          const isSelected = category === key;
          return (
            <TouchableOpacity
              key={key}
              activeOpacity={0.8}
              style={[
                styles.categoryButton,
                isSelected 
                  ? { backgroundColor: activeColor + '18', borderColor: activeColor } 
                  : { backgroundColor: colors.background, borderColor: colors.border }
              ]}
              onPress={() => setCategory(key)}
            >
              <Ionicons 
                name={isSelected ? icon : `${icon}-outline`} 
                size={20} 
                color={isSelected ? activeColor : colors.textSecondary} 
                style={{ marginBottom: 4 }} 
              />
              <Text style={[
                styles.categoryButtonText,
                { color: isSelected ? activeColor : colors.textSecondary, fontWeight: isSelected ? '800' : '600' }
              ]}>{t(`common.categories.${key}`)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  return (
    <FormContainer>
      {renderHeroHeader()}

      {/* DETALII GENERALE */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.cardHeaderTitle}>{t('admin.events.form.sectionGeneral')}</Text>
        </View>

        <FormInput 
          label={t('admin.events.form.titleLabel')} 
          value={title} 
          onChangeText={setTitle} 
          placeholder={t('admin.events.form.titlePlaceholder')} 
        />
        
        {renderCategorySelector()}
        
        <FormInput 
          label={t('admin.events.form.descriptionLabel')} 
          value={description} 
          onChangeText={setDescription} 
          placeholder={t('admin.events.form.descriptionPlaceholder')} 
          multiline={true} 
          numberOfLines={4}
        />
        
        <FormInput 
          label={t('admin.events.form.locationLabel')} 
          value={location} 
          onChangeText={setLocation} 
          placeholder={t('admin.events.form.locationPlaceholder')} 
        />

        <TouchableOpacity
          style={styles.pickRoomBtn}
          activeOpacity={0.78}
          onPress={() => {
            setRoomQuery('');
            setRoomPickerVisible(true);
          }}
        >
          <Ionicons name="map-outline" size={16} color={colors.primary} />
          <Text
            style={styles.pickRoomBtnText}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
          >
            {t('map.eventPicker.pickRoomBtn')}
          </Text>
        </TouchableOpacity>

        {matchedMapRoom && (
          <View style={styles.linkedMapChip}>
            <Ionicons name="checkmark-circle" size={14} color="#10b981" />
            <Text
              style={styles.linkedMapChipText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('map.eventPicker.linkedToMapHint', {
                room: `${matchedMapRoom.code} (${getFloorLabel(matchedMapRoom.floor, t)})`,
              })}
            </Text>
          </View>
        )}
      </View>

      {/* PROGRAMARE & DURATĂ */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="time-outline" size={18} color={colors.primary} />
          <Text style={styles.cardHeaderTitle}>{t('admin.events.form.sectionSchedule')}</Text>
        </View>

        <View style={styles.dateRow}>
          <View style={styles.dateCol}>
            <Text style={styles.label}>{t('admin.events.form.startLabel')}</Text>
            <TouchableOpacity onPress={() => setPickerVisible('start')} style={styles.dateButton} activeOpacity={0.7}>
              <Ionicons name="calendar-outline" size={18} color={colors.primary} style={styles.dateIcon} />
              <View>
                <Text style={styles.dateText}>
                  {startTime.toLocaleString(intlLocale, { day: '2-digit', month: 'short', year: '2-digit' })}
                </Text>
                <Text style={styles.timeSubText}>
                  {startTime.toLocaleString(intlLocale, { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
          
          <View style={styles.dateCol}>
            <Text style={styles.label}>{t('admin.events.form.endLabel')}</Text>
            <TouchableOpacity onPress={() => setPickerVisible('end')} style={styles.dateButton} activeOpacity={0.7}>
              <Ionicons name="flag-outline" size={18} color="#e74c3c" style={styles.dateIcon} />
              <View>
                <Text style={styles.dateText}>
                  {endTime.toLocaleString(intlLocale, { day: '2-digit', month: 'short', year: '2-digit' })}
                </Text>
                <Text style={styles.timeSubText}>
                  {endTime.toLocaleString(intlLocale, { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        <FormInput 
          label={t('admin.events.form.durationLabel')} 
          value={duration} 
          onChangeText={setDuration} 
          keyboardType="numeric" 
          placeholder={t('admin.events.form.durationPlaceholder')} 
        />

        {/* MULTIPLICATOR ORE */}
        <View style={styles.multiplierSection}>
          <Text style={styles.label} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('admin.events.form.multiplierLabel')}
          </Text>
          <Text style={styles.multiplierHint} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
            {t('admin.events.form.multiplierHint')}
          </Text>
          <View style={styles.multiplierChipsRow}>
            {MULTIPLIER_PRESETS.map((preset) => {
              const isSelected = !customMultiplierMode && parsedMultiplierPreview === preset;
              const isBonus = preset > 1;
              const activeAccent = isBonus ? '#f59e0b' : colors.primary;
              return (
                <TouchableOpacity
                  key={preset}
                  activeOpacity={0.75}
                  style={[
                    styles.multiplierChip,
                    isSelected
                      ? { backgroundColor: activeAccent + '22', borderColor: activeAccent }
                      : { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  onPress={() => {
                    setCustomMultiplierMode(false);
                    setHoursMultiplier(formatCleanNum(preset));
                  }}
                >
                  <Text
                    style={[
                      styles.multiplierChipText,
                      { color: isSelected ? activeAccent : colors.textSecondary },
                    ]}
                    maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                  >
                    {isBonus ? `⚡ ${preset}×` : `${preset}×`}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              activeOpacity={0.75}
              style={[
                styles.multiplierChip,
                customMultiplierMode
                  ? { backgroundColor: '#f59e0b22', borderColor: '#f59e0b' }
                  : { backgroundColor: colors.background, borderColor: colors.border },
              ]}
              onPress={() => setCustomMultiplierMode(true)}
            >
              <Text
                style={[
                  styles.multiplierChipText,
                  { color: customMultiplierMode ? '#f59e0b' : colors.textSecondary },
                ]}
                maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
              >
                {t('admin.events.form.multiplierCustom')}
              </Text>
            </TouchableOpacity>
          </View>

          {customMultiplierMode && (
            <View style={{ marginTop: 10 }}>
              <FormInput
                value={hoursMultiplier}
                onChangeText={setHoursMultiplier}
                keyboardType="decimal-pad"
                placeholder={t('admin.events.form.multiplierCustomPlaceholder')}
              />
            </View>
          )}

          {hasValidPreview && parsedMultiplierPreview !== 1 && (
            <View style={styles.multiplierPreviewBanner}>
              <Text style={styles.multiplierPreviewText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('admin.events.form.effectiveHoursPreview', {
                  duration: formatCleanNum(parsedDurationPreview),
                  mult: formatCleanNum(parsedMultiplierPreview),
                  effective: formatCleanNum(effectiveHoursPreview),
                })}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* SETĂRI & NOTIFICĂRI */}
      {!isEditMode && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            <Text style={styles.cardHeaderTitle}>{t('admin.events.form.sectionNotifications')}</Text>
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchTextContainer}>
              <Text style={styles.switchTitle}>{t('admin.events.form.notifyTitle')}</Text>
              <Text style={styles.switchDescription}>
                {t('admin.events.form.notifyDesc')}
              </Text>
            </View>
            <Switch
              trackColor={{ false: isDark ? "#444" : "#ddd", true: colors.primary + '80' }}
              thumbColor={sendNotification ? colors.primary : "#f4f3f4"}
              onValueChange={setSendNotification}
              value={sendNotification}
            />
          </View>
        </View>
      )}

      <View style={styles.buttonWrapper}>
        <FormButton
          title={isEditMode ? t('admin.events.form.submitEdit') : isDuplicateMode ? t('admin.events.form.submitDuplicate') : t('admin.events.form.submitCreate')}
          iconName={isEditMode ? "save-outline" : isDuplicateMode ? "copy-outline" : "add-circle-outline"}
          onPress={handleSubmit}
          loading={loading}
        />
      </View>

      <DateTimePickerModal
        isVisible={!!pickerVisible}
        mode="datetime"
        date={pickerVisible === 'start' ? startTime : endTime}
        onConfirm={(date) => updateTimes(pickerVisible, date)}
        onCancel={() => setPickerVisible(null)}
      />

      {/* Optional Faculty Room Picker Modal */}
      <Modal
        visible={roomPickerVisible}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
        statusBarTranslucent={Platform.OS === 'android'}
        onRequestClose={() => setRoomPickerVisible(false)}
      >
        <View
          style={[
            styles.roomModalContainer,
            { paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12) + 8 },
          ]}
        >
          <View style={styles.roomModalHeader}>
            <Text
              style={styles.roomModalTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            >
              {t('map.eventPicker.pickerTitle')}
            </Text>
            <TouchableOpacity
              onPress={() => setRoomPickerVisible(false)}
              style={styles.roomModalCloseBtn}
              hitSlop={10}
            >
              <Ionicons name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.roomSearchBox}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput
              style={styles.roomSearchInput}
              value={roomQuery}
              onChangeText={setRoomQuery}
              placeholder={t('map.eventPicker.pickerSearchPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
            />
            {roomQuery.length > 0 && (
              <TouchableOpacity onPress={() => setRoomQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={selectableRooms}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: Math.max(insets.bottom, 16) + 16,
            }}
            ListEmptyComponent={
              <Text style={styles.roomEmptyText} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
                {t('map.eventPicker.pickerEmpty')}
              </Text>
            }
            renderItem={({ item }) => {
              const cat = getRoomCategory(item);
              const isCurrent = matchedMapRoom?.id === item.id;
              return (
                <TouchableOpacity
                  style={[
                    styles.roomPickerRow,
                    isCurrent && { borderColor: colors.primary },
                  ]}
                  activeOpacity={0.78}
                  onPress={() => {
                    setLocation(formatRoomLocationLabel(item, language, t));
                    setRoomPickerVisible(false);
                  }}
                >
                  <View style={[styles.roomPickerBadge, { backgroundColor: cat.color || colors.primary }]}>
                    <Text
                      style={styles.roomPickerBadgeText}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {item.code || '—'}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={styles.roomPickerName}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {localizeRoomName(item, language, t)}
                    </Text>
                    <Text
                      style={styles.roomPickerSub}
                      numberOfLines={1}
                      maxFontSizeMultiplier={MAX_UI_FONT_SCALE}
                    >
                      {localizeWing(item.wing, t)} • {getFloorLabel(item.floor, t)}
                    </Text>
                  </View>
                  <Ionicons
                    name={isCurrent ? 'checkmark-circle' : 'chevron-forward'}
                    size={18}
                    color={isCurrent ? colors.primary : colors.textSecondary}
                  />
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>
    </FormContainer>
  );
}

const createStyles = (colors, isDark) => StyleSheet.create({
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? 'rgba(74, 144, 226, 0.12)' : '#ebf5fb',
    padding: 16,
    borderRadius: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.primary + '30',
    gap: 12,
  },
  heroIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: isDark ? 'rgba(74, 144, 226, 0.2)' : '#d4e6f1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroBannerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  heroBannerSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.border,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.2 : 0.05,
    shadowRadius: 6,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 10,
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputGroup: { marginTop: 6, marginBottom: 14 },
  label: { fontSize: 13, fontWeight: 'bold', color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  dateCol: { flex: 1 },
  dateButton: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: colors.background, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: 10, 
    paddingVertical: 10, 
    paddingHorizontal: 12,
    gap: 10,
  },
  dateIcon: { marginRight: 2 },
  dateText: { fontSize: 13, fontWeight: 'bold', color: colors.textPrimary },
  timeSubText: { fontSize: 11, color: colors.textSecondary, marginTop: 1, fontWeight: '600' },
  categoryOptions: { flexDirection: 'row', gap: 10 },
  categoryButton: { 
    flex: 1, 
    paddingVertical: 12, 
    borderRadius: 12, 
    borderWidth: 1.5, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  categoryButtonText: { fontSize: 12 },
  multiplierSection: { marginTop: 6 },
  multiplierHint: { fontSize: 12, color: colors.textSecondary, marginBottom: 10, marginTop: -4 },
  multiplierChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  multiplierChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiplierChipText: { fontSize: 13, fontWeight: '800' },
  multiplierPreviewBanner: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(245, 158, 11, 0.45)' : '#F59E0B',
  },
  multiplierPreviewText: {
    fontSize: 13,
    fontWeight: '800',
    color: isDark ? '#FBBF24' : '#B45309',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchTextContainer: { flex: 1, paddingRight: 15 },
  switchTitle: { fontSize: 15, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 4 },
  switchDescription: { fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
  buttonWrapper: { marginTop: 10, marginBottom: 40 },
  pickRoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary + '70',
    backgroundColor: colors.primary + '12',
  },
  pickRoomBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  linkedMapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  linkedMapChipText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '600',
    color: isDark ? '#34D399' : '#047857',
  },
  roomModalContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  roomModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roomModalTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  roomModalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  roomSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  roomSearchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  roomEmptyText: {
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 13.5,
    marginTop: 36,
  },
  roomPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 11,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  roomPickerBadge: {
    minWidth: 52,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomPickerBadgeText: {
    color: '#fff',
    fontSize: 11.5,
    fontWeight: '800',
  },
  roomPickerName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  roomPickerSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
});
