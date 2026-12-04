import React, { useState, useEffect, useLayoutEffect } from 'react';
import { View, Text, StyleSheet, Alert, TouchableOpacity, Switch, ScrollView } from 'react-native';
import { useRoute, useNavigation, useIsFocused } from '@react-navigation/native';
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
  const { t, intlLocale } = useTranslation();

  const eventToEdit = route.params?.eventToEdit;
  const eventToDuplicate = route.params?.eventToDuplicate;
  const isEditMode = !!eventToEdit;
  const isDuplicateMode = !!eventToDuplicate;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [duration, setDuration] = useState('1'); 
  const [category, setCategory] = useState('social'); 
  const [sendNotification, setSendNotification] = useState(false);
  
  const [startTime, setStartTime] = useState(new Date());
  const [endTime, setEndTime] = useState(new Date(Date.now() + 3600 * 1000));
  
  const [loading, setLoading] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(null); 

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
      setCategory(eventToEdit.category || 'social');
    } else if (isDuplicateMode) {
      setTitle(eventToDuplicate.title || '');
      setDescription(eventToDuplicate.description || '');
      setLocation(eventToDuplicate.location || '');
      setDuration(String(eventToDuplicate.duration_hours || '1'));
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

  const styles = createStyles(colors, isDark);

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

    setLoading(true);
    const eventData = {
      title: title.trim(), 
      description: description.trim(), 
      location: location.trim(),
      start_time: startTime.toISOString(),
      end_time: endTime.toISOString(),
      duration_hours: parsedDuration,
      category,
      send_notification: sendNotification,
    };

    try {
      if (isEditMode) {
        await api.put(`/api/events/${eventToEdit.id}`, eventData);
        Toast.show({ type: 'success', text1: t('admin.events.form.editedToastTitle'), text2: t('admin.events.form.editedToastBody') });
      } else {
        await api.post('/api/events', eventData);
        Toast.show({ 
          type: 'success', 
          text1: isDuplicateMode ? t('admin.events.form.duplicatedToastTitle') : t('admin.events.form.createdToastTitle'), 
          text2: isDuplicateMode ? t('admin.events.form.duplicatedToastBody') : t('admin.events.form.createdToastBody') 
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
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchTextContainer: { flex: 1, paddingRight: 15 },
  switchTitle: { fontSize: 15, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 4 },
  switchDescription: { fontSize: 12, color: colors.textSecondary, lineHeight: 18 },
  buttonWrapper: { marginTop: 10, marginBottom: 40 },
});
