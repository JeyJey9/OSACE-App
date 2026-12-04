import React, { useState, useLayoutEffect } from 'react';
import { Alert, StyleSheet, Text, View, TouchableOpacity, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../../services/api';
import FormContainer from '../../../../components/layout/ScreenContainer';
import FormCard from '../../../../components/forms/FormCard';
import FormInput from '../../../../components/forms/FormInput';
import FormButton from '../../../../components/forms/FormButton';
import { useThemeColor } from '../../../../constants/useThemeColor';
import { useTranslation } from '../../../../i18n/LanguageContext';

const RULE_TYPE_KEYS = [
  'manual',
  'total_events',
  'total_hours',
  'category_count',
  'category_hours',
  'monthly_events',
  'weekly_hours',
  'perfect_streak',
  'evening_events',
];

const PREDEFINED_ICONS = [
  'star-outline', 'trophy-outline', 'medal-outline', 'flame-outline', 
  'heart-outline', 'diamond-outline', 'bulb-outline', 'rocket-outline', 
  'shield-checkmark-outline', 'time-outline', 'people-outline', 
  'color-palette-outline', 'leaf-outline', 'planet-outline',
  'flash-outline', 'gift-outline', 'ribbon-outline', 'happy-outline',
  'school-outline', 'book-outline', 'fitness-outline', 'accessibility-outline',
  'sunny-outline', 'moon-outline', 'water-outline'
];

export default function BadgeFormScreen({ route, navigation }) {
  const { badge, onGoBack } = route.params || {};
  const isEditing = !!badge;
  const { colors } = useThemeColor();
  const { t } = useTranslation();

  useLayoutEffect(() => {
    navigation.setOptions({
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
  }, [navigation, colors.textPrimary]);

  const [name, setName] = useState(badge?.name || '');
  const [description, setDescription] = useState(badge?.description || '');
  const [iconName, setIconName] = useState(badge?.icon_name || PREDEFINED_ICONS[0]);
  const [key, setKey] = useState(badge?.key || '');
  
  const [ruleType, setRuleType] = useState(badge?.rule_type || 'manual');
  const [ruleValue, setRuleValue] = useState(badge?.rule_value || '');

  const [loading, setLoading] = useState(false);

  const styles = createStyles(colors);

  const handleSubmit = async () => {
    if (!name || !description || !iconName || !key) {
      Alert.alert(t('common.error'), t('admin.badges.form.missingFields'));
      return;
    }
    if (ruleType !== 'manual' && !ruleValue) {
      Alert.alert(t('common.error'), t('admin.badges.form.missingRuleValue'));
      return;
    }

    setLoading(true);
    const badgeData = { 
      name, 
      description, 
      icon_name: iconName, 
      key,
      rule_type: ruleType,
      rule_value: ruleType === 'manual' ? null : ruleValue
    };

    try {
      if (isEditing) {
        const { key: _, ...updateData } = badgeData;
        await api.put(`/api/admin/badges/${badge.id}`, updateData);
      } else {
        await api.post('/api/admin/badges', badgeData);
      }
      Alert.alert(t('common.success'), isEditing ? t('admin.badges.form.updatedMsg') : t('admin.badges.form.createdMsg'));
      if (onGoBack) onGoBack();
      navigation.goBack();
    } catch (error) {
      Alert.alert(t('admin.badges.form.saveErrorTitle'), error.response?.data?.error || t('admin.badges.form.saveErrorFallback'));
    } finally {
      setLoading(false);
    }
  };

  const renderRuleTypeSelector = () => (
    <View style={styles.pickerContainer}>
      <Text style={styles.label}>{t('admin.badges.form.ruleTypeLabel')}</Text>
      <View style={styles.buttonGroup}>
        {RULE_TYPE_KEYS.map(rtKey => (
          <Text 
            key={rtKey}
            style={[styles.typeButton, ruleType === rtKey && styles.typeButtonSelected]}
            onPress={() => setRuleType(rtKey)}
          >
            {t(`admin.badges.form.ruleOptions.${rtKey}`)}
          </Text>
        ))}
      </View>
    </View>
  );

  const renderIconPicker = () => (
    <View style={styles.iconPickerContainer}>
      <Text style={styles.label}>{t('admin.badges.form.chooseIconLabel')}</Text>
      <View style={styles.selectedIconDisplay}>
        <Ionicons name={iconName} size={40} color={colors.primary} />
        <Text style={[styles.selectedIconText, { color: colors.textSecondary }]}>{iconName}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconScrollGrid}>
        <View style={styles.iconGrid}>
          {PREDEFINED_ICONS.map((icon) => (
            <TouchableOpacity 
              key={icon} 
              style={[styles.iconButton, iconName === icon && styles.iconButtonSelected]}
              onPress={() => setIconName(icon)}
            >
              <Ionicons name={icon} size={28} color={iconName === icon ? '#fff' : colors.textPrimary} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );

  return (
    <FormContainer scrollable={true}>
      <FormCard title={isEditing ? t('admin.badges.form.cardEditTitle') : t('admin.badges.form.cardCreateTitle')}>
        <FormInput
          label={t('admin.badges.form.nameLabel')}
          value={name}
          onChangeText={setName}
          placeholder={t('admin.badges.form.namePlaceholder')}
        />
        <FormInput
          label={t('admin.badges.form.descriptionLabel')}
          value={description}
          onChangeText={setDescription}
          placeholder={t('admin.badges.form.descriptionPlaceholder')}
          multiline={true}
        />
        
        {renderIconPicker()}

        <FormInput
          label={t('admin.badges.form.keyLabel')}
          value={key}
          onChangeText={setKey}
          placeholder={t('admin.badges.form.keyPlaceholder')}
          autoCapitalize="none"
          editable={!isEditing}
          style={isEditing && styles.inputDisabled}
        />
        {isEditing && (
          <Text style={styles.note}>{t('admin.badges.form.keyImmutableNote')}</Text>
        )}

        <View style={styles.divider} />
        <Text style={styles.sectionTitle}>{t('admin.badges.form.gamificationTitle')}</Text>
        
        {renderRuleTypeSelector()}

        {ruleType !== 'manual' && (
          <FormInput
            label={t('admin.badges.form.ruleValueLabel')}
            value={ruleValue}
            onChangeText={setRuleValue}
            placeholder={ruleType.includes('category') ? t('admin.badges.form.ruleValuePlaceholderCategory') : t('admin.badges.form.ruleValuePlaceholderNumber')}
            autoCapitalize="none"
          />
        )}
        {ruleType.includes('category') && (
          <Text style={styles.note}>{t('admin.badges.form.categoryFormatNote')}</Text>
        )}

        <FormButton
          title={isEditing ? t('admin.badges.form.submitUpdate') : t('admin.badges.form.submitCreate')}
          iconName={isEditing ? "save-outline" : "add-outline"}
          onPress={handleSubmit}
          loading={loading}
        />
      </FormCard>
    </FormContainer>
  );
}

const createStyles = (colors) => StyleSheet.create({
  inputDisabled: { backgroundColor: colors.border, color: colors.textSecondary },
  note: { fontStyle: 'italic', color: colors.textSecondary, marginBottom: 10, marginTop: -5, fontSize: 12 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 15 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 15 },
  pickerContainer: { marginBottom: 15 },
  label: { fontSize: 13, fontWeight: 'bold', color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase' },
  buttonGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.textPrimary,
    fontSize: 12,
  },
  typeButtonSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    color: '#fff',
    fontWeight: 'bold',
  },
  iconPickerContainer: { marginBottom: 20 },
  selectedIconDisplay: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, backgroundColor: colors.background, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  selectedIconText: { marginLeft: 10, fontSize: 14, fontWeight: 'bold' },
  iconScrollGrid: { paddingBottom: 10 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', width: 280, gap: 10 }, // 280px width forces wrap to create a grid inside horizontal scroll
  iconButton: { padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  iconButtonSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
});
