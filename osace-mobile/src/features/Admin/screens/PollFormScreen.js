import React, { useState, useLayoutEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import ScreenContainer from '../../../components/layout/ScreenContainer';

export default function PollFormScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();

  const pollToEdit = route.params?.pollToEdit || null;
  const isEditMode = !!pollToEdit;
  const optionsLocked = isEditMode && (pollToEdit.total_voters || 0) > 0;

  const [question, setQuestion] = useState(pollToEdit?.question || '');
  const [description, setDescription] = useState(pollToEdit?.description || '');
  const [options, setOptions] = useState(
    pollToEdit?.options?.length >= 2
      ? pollToEdit.options.map((o) => o.label)
      : ['', '']
  );
  const [allowMultiple, setAllowMultiple] = useState(!!pollToEdit?.allow_multiple);
  const [isAnonymous, setIsAnonymous] = useState(
    pollToEdit ? !!pollToEdit.is_anonymous : true
  );
  const [allowVoteChange, setAllowVoteChange] = useState(!!pollToEdit?.allow_vote_change);
  const [showResultsBeforeVote, setShowResultsBeforeVote] = useState(
    !!pollToEdit?.show_results_before_vote
  );
  const [isActive, setIsActive] = useState(pollToEdit ? !!pollToEdit.is_active : true);
  const [closesAt, setClosesAt] = useState(
    pollToEdit?.closes_at ? new Date(String(pollToEdit.closes_at).replace(' ', 'T')) : null
  );
  const [sendNotification, setSendNotification] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isEditMode ? t('polls.admin.formEditTitle') : t('polls.admin.formCreateTitle'),
      headerLeft: () => (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary, isEditMode, t]);

  const updateOption = (index, val) => {
    setOptions((prev) => prev.map((item, i) => (i === index ? val : item)));
  };

  const addOption = () => {
    if (options.length >= 8) return;
    setOptions((prev) => [...prev, '']);
  };

  const removeOption = (index) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    const cleanQ = question.trim();
    if (cleanQ.length < 3) {
      Alert.alert(t('common.error'), t('polls.admin.validationQuestion'));
      return;
    }

    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!optionsLocked && cleanOpts.length < 2) {
      Alert.alert(t('common.error'), t('polls.admin.validationOptions'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        question: cleanQ,
        description: description.trim(),
        allow_vote_change: allowVoteChange,
        show_results_before_vote: showResultsBeforeVote,
        is_active: isActive,
        closes_at: closesAt ? closesAt.toISOString() : null,
      };

      if (!optionsLocked) {
        payload.options = cleanOpts;
        payload.allow_multiple = allowMultiple;
        payload.is_anonymous = isAnonymous;
      }

      if (isEditMode) {
        await api.put(`/api/polls/admin/${pollToEdit.id}`, payload);
      } else {
        payload.send_notification = sendNotification;
        await api.post('/api/polls/admin', payload);
      }

      Toast.show({ type: 'success', text1: t('common.saved') });
      navigation.goBack();
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || t('common.errors.generic'));
    } finally {
      setSaving(false);
    }
  };

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const SwitchRow = ({ label, hint, value, onValueChange, disabled = false }) => (
    <View style={[styles.switchRow, disabled && { opacity: 0.55 }]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.switchLabel}>{label}</Text>
        {!!hint && <Text style={styles.switchHint}>{hint}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: isDark ? '#334155' : '#cbd5e1', true: colors.primary }}
        thumbColor="#fff"
      />
    </View>
  );

  return (
    <ScreenContainer scrollable={false}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.label}>{t('polls.admin.questionLabel')}</Text>
            <TextInput
              style={styles.input}
              value={question}
              onChangeText={setQuestion}
              placeholder={t('polls.admin.questionPlaceholder')}
              placeholderTextColor={colors.textSecondary + '80'}
              maxLength={200}
            />

            <Text style={styles.label}>{t('polls.admin.descriptionLabel')}</Text>
            <TextInput
              style={[styles.input, { minHeight: 74 }]}
              value={description}
              onChangeText={setDescription}
              placeholder={t('polls.admin.descriptionPlaceholder')}
              placeholderTextColor={colors.textSecondary + '80'}
              multiline
              textAlignVertical="top"
              maxLength={600}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>{t('polls.admin.optionsLabel')}</Text>
            {optionsLocked && (
              <Text style={styles.lockedNote}>{t('polls.admin.optionsLockedNote')}</Text>
            )}

            {options.map((opt, idx) => (
              <View key={idx} style={styles.optionRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginTop: 0 }, optionsLocked && { opacity: 0.6 }]}
                  value={opt}
                  onChangeText={(val) => updateOption(idx, val)}
                  placeholder={t('polls.admin.optionPlaceholder', { index: idx + 1 })}
                  placeholderTextColor={colors.textSecondary + '80'}
                  editable={!optionsLocked}
                  maxLength={120}
                />
                {!optionsLocked && options.length > 2 && (
                  <TouchableOpacity onPress={() => removeOption(idx)} style={styles.removeOptBtn}>
                    <Ionicons name="close-circle" size={22} color="#ef4444" />
                  </TouchableOpacity>
                )}
              </View>
            ))}

            {!optionsLocked && options.length < 8 && (
              <TouchableOpacity style={styles.addOptBtn} onPress={addOption}>
                <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
                <Text style={styles.addOptText}>{t('polls.admin.addOption')}</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>{t('polls.admin.settingsLabel')}</Text>

            <SwitchRow
              label={t('polls.admin.allowMultiple')}
              value={allowMultiple}
              onValueChange={setAllowMultiple}
              disabled={optionsLocked}
            />
            <SwitchRow
              label={t('polls.admin.isAnonymous')}
              hint={t('polls.admin.isAnonymousHint')}
              value={isAnonymous}
              onValueChange={setIsAnonymous}
              disabled={optionsLocked}
            />
            <SwitchRow
              label={t('polls.admin.allowVoteChange')}
              value={allowVoteChange}
              onValueChange={setAllowVoteChange}
            />
            <SwitchRow
              label={t('polls.admin.showResultsBeforeVote')}
              value={showResultsBeforeVote}
              onValueChange={setShowResultsBeforeVote}
            />
            <SwitchRow
              label={t('polls.admin.isActive')}
              value={isActive}
              onValueChange={setIsActive}
            />

            {!isEditMode && (
              <SwitchRow
                label={t('polls.admin.sendPushToggle')}
                hint={t('polls.admin.sendPushHint')}
                value={sendNotification}
                onValueChange={setSendNotification}
              />
            )}

            <Text style={[styles.label, { marginTop: 14 }]}>{t('polls.admin.closesAtLabel')}</Text>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <TouchableOpacity style={[styles.dateBtn, { flex: 1 }]} onPress={() => setPickerVisible(true)}>
                <Ionicons name="calendar-outline" size={17} color={colors.primary} />
                <Text style={styles.dateBtnText}>
                  {closesAt
                    ? format(closesAt, 'dd MMM yyyy, HH:mm', { locale: dateLocale })
                    : t('polls.admin.setClosingDate')}
                </Text>
              </TouchableOpacity>
              {closesAt && (
                <TouchableOpacity onPress={() => setClosesAt(null)}>
                  <Text style={styles.clearLink}>{t('polls.admin.clearClosingDate')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.65 }]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.saveBtnText}>
                {isEditMode ? t('polls.admin.savePoll') : t('polls.admin.publishPoll')}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <DateTimePickerModal
        isVisible={pickerVisible}
        mode="datetime"
        date={closesAt || new Date(Date.now() + 24 * 3600 * 1000)}
        minimumDate={new Date()}
        onConfirm={(d) => {
          setClosesAt(d);
          setPickerVisible(false);
        }}
        onCancel={() => setPickerVisible(false)}
      />
    </ScreenContainer>
  );
}

const createStyles = (colors, isDark) =>
  StyleSheet.create({
    scrollContent: { padding: 16, paddingBottom: 40 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 16,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    label: { fontSize: 12, fontWeight: '800', color: colors.textSecondary, textTransform: 'uppercase', marginBottom: 8 },
    input: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: 12,
    },
    lockedNote: { fontSize: 12, color: '#f59e0b', marginBottom: 10, fontWeight: '600' },
    optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
    removeOptBtn: { padding: 2 },
    addOptBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary,
    },
    addOptText: { fontSize: 13.5, fontWeight: '700', color: colors.primary },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
    },
    switchLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    switchHint: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
    dateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    dateBtnText: { fontSize: 13.5, fontWeight: '600', color: colors.textPrimary },
    clearLink: { fontSize: 12.5, fontWeight: '700', color: '#ef4444' },
    saveBtn: {
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 15,
      alignItems: 'center',
      marginTop: 4,
    },
    saveBtnText: { color: '#fff', fontSize: 15.5, fontWeight: '800' },
  });
