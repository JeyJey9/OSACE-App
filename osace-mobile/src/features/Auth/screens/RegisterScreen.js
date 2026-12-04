import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import api from '../../../services/api';
import Toast from 'react-native-toast-message';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../../../constants/useThemeColor';
import { Linking } from 'react-native';
import { useTranslation } from '../../../i18n/LanguageContext';

const FormField = ({ label, icon, isFocused, onFocus, onBlur, colors, STANDARD_BLUE, loading, styles, ...props }) => (
  <View style={styles.fieldWrapper}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <View style={[
      styles.inputContainer,
      isFocused && { borderColor: STANDARD_BLUE, borderWidth: 1.5 },
    ]}>
      <Ionicons
        name={icon}
        size={18}
        color={isFocused ? STANDARD_BLUE : colors.textSecondary}
        style={styles.inputIcon}
      />
      <TextInput
        style={styles.input}
        placeholderTextColor={colors.textSecondary + '80'}
        editable={!loading}
        onFocus={onFocus}
        onBlur={onBlur}
        {...props}
      />
    </View>
  </View>
);

export default function RegisterScreen({ navigation }) {
  const [displayName, setDisplayName] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const STANDARD_BLUE = isDark ? '#4A90E2' : '#1566B9';

  const validateEmail = (emailVal) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(emailVal).toLowerCase());
  };

  const handleRegister = async () => {
    setError(null);
    if (displayName.trim().length < 3) { setError(t('auth.register.errDisplayName')); return; }
    if (lastName.trim().length < 2) { setError(t('auth.register.errLastName')); return; }
    if (firstName.trim().length < 2) { setError(t('auth.register.errFirstName')); return; }
    if (!validateEmail(email)) { setError(t('auth.register.errEmail')); return; }
    if (password.length < 8) { setError(t('auth.register.errPassword')); return; }

    setLoading(true);
    try {
      await api.post(`/api/auth/register-request`, {
        display_name: displayName.trim(),
        last_name: lastName.trim(),
        first_name: firstName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });

      Toast.show({
        type: 'info',
        text1: t('auth.register.codeSentTitle'),
        text2: t('auth.register.codeSentSub', { email: email.trim().toLowerCase() }),
        visibilityTime: 4000,
      });

      navigation.navigate('ConfirmEmail', { email: email.trim().toLowerCase() });
    } catch (err) {
      console.error('Eroare la inițierea înregistrării:', err.response?.data || err.message);
      setError(err.response?.data?.error || t('auth.register.errGeneric'));
    } finally {
      setLoading(false);
    }
  };

  const styles = createStyles(colors, isDark, insets, STANDARD_BLUE);
  const s = styles; // alias for brevity in new JSX

  return (
    <View style={styles.container}>
      {/* Decorative blobs */}
      <View style={styles.blobTopRight} />
      <View style={styles.blobBottomLeft} />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.heroSection}>
            <View style={[styles.heroIconBox, { backgroundColor: STANDARD_BLUE + '15', borderColor: STANDARD_BLUE + '30' }]}>
              <Ionicons name="person-add" size={36} color={STANDARD_BLUE} />
            </View>
            <Text style={styles.heroTitle}>{t('auth.register.title')}</Text>
            <Text style={styles.heroSubtitle}>{t('auth.register.subtitle')}</Text>
          </View>

          {/* Glass Card */}
          <View style={styles.card}>
            <FormField
              label={t('auth.register.firstNameLabel')}
              icon="person-outline"
              isFocused={focusedField === 'firstName'}
              onFocus={() => setFocusedField('firstName')}
              onBlur={() => setFocusedField(null)}
              colors={colors}
              STANDARD_BLUE={STANDARD_BLUE}
              loading={loading}
              styles={styles}
              placeholder={t('auth.register.firstNamePlaceholder')}
              value={firstName}
              onChangeText={(tVal) => { setFirstName(tVal); setError(null); }}
              autoCapitalize="words"
            />
            <FormField
              label={t('auth.register.lastNameLabel')}
              icon="person-outline"
              isFocused={focusedField === 'lastName'}
              onFocus={() => setFocusedField('lastName')}
              onBlur={() => setFocusedField(null)}
              colors={colors}
              STANDARD_BLUE={STANDARD_BLUE}
              loading={loading}
              styles={styles}
              placeholder={t('auth.register.lastNamePlaceholder')}
              value={lastName}
              onChangeText={(tVal) => { setLastName(tVal); setError(null); }}
              autoCapitalize="words"
            />
            <FormField
              label={t('auth.register.displayNameLabel')}
              icon="at-outline"
              isFocused={focusedField === 'displayName'}
              onFocus={() => setFocusedField('displayName')}
              onBlur={() => setFocusedField(null)}
              colors={colors}
              STANDARD_BLUE={STANDARD_BLUE}
              loading={loading}
              styles={styles}
              placeholder={t('auth.register.displayNamePlaceholder')}
              value={displayName}
              onChangeText={(tVal) => { setDisplayName(tVal); setError(null); }}
              autoCapitalize="words"
            />
            <FormField
              label={t('auth.register.emailLabel')}
              icon="mail-outline"
              isFocused={focusedField === 'email'}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              colors={colors}
              STANDARD_BLUE={STANDARD_BLUE}
              loading={loading}
              styles={styles}
              placeholder={t('auth.register.emailPlaceholder')}
              value={email}
              onChangeText={(tVal) => { setEmail(tVal); setError(null); }}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            {/* Password field — manual, needs eye toggle */}
            <View style={styles.fieldWrapper}>
              <Text style={styles.fieldLabel}>{t('auth.register.passwordLabel')}</Text>
              <View style={[
                styles.inputContainer,
                focusedField === 'password' && { borderColor: STANDARD_BLUE, borderWidth: 1.5 },
              ]}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={focusedField === 'password' ? STANDARD_BLUE : colors.textSecondary}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('auth.register.passwordPlaceholder')}
                  placeholderTextColor={colors.textSecondary + '80'}
                  value={password}
                  onChangeText={(tVal) => { setPassword(tVal); setError(null); }}
                  secureTextEntry={!showPassword}
                  editable={!loading}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField(null)}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} disabled={loading} style={styles.eyeBtn}>
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Error */}
            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={16} color="#E74C3C" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* T&C Checkbox */}
            <TouchableOpacity
              style={[s.termsRow, termsAccepted && { borderColor: STANDARD_BLUE, backgroundColor: STANDARD_BLUE + '10' }]}
              onPress={() => setTermsAccepted(!termsAccepted)}
              activeOpacity={0.8}
            >
              <View style={[s.termsCb, termsAccepted && { backgroundColor: STANDARD_BLUE, borderColor: STANDARD_BLUE }]}>
                {termsAccepted && <Ionicons name="checkmark" size={13} color="white" />}
              </View>
              <Text style={s.termsText}>
                {t('auth.register.termsPrefix')}
                <Text style={[s.termsLink, { color: STANDARD_BLUE }]} onPress={() => Linking.openURL('https://osace.ro/app#terms&conditions')}>{t('auth.register.termsLink')}</Text>
                {t('auth.register.termsAnd')}
                <Text style={[s.termsLink, { color: STANDARD_BLUE }]} onPress={() => Linking.openURL('https://osace.ro/app#privacy-policy')}>{t('auth.register.privacyLink')}</Text>
                {t('auth.register.termsSuffix')}
              </Text>
            </TouchableOpacity>

            {/* Register Button */}
            {loading ? (
              <View style={[styles.primaryBtn, { backgroundColor: STANDARD_BLUE + 'AA', shadowOpacity: 0 }]}>
                <ActivityIndicator color="white" />
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: STANDARD_BLUE, shadowColor: STANDARD_BLUE }, !termsAccepted && { opacity: 0.45, shadowOpacity: 0 }]}
                onPress={handleRegister}
                disabled={!termsAccepted}
              >
                <Text style={styles.primaryBtnText}>{t('auth.register.submitBtn')}</Text>
                <Ionicons name="checkmark-circle-outline" size={18} color="white" style={{ marginLeft: 8 }} />
              </TouchableOpacity>
            )}

            {/* Back to Login */}
            <View style={styles.loginRow}>
              <Text style={styles.loginLabel}>{t('auth.register.haveAccount')}</Text>
              <TouchableOpacity onPress={() => !loading && navigation.navigate('Login')}>
                <Text style={[styles.loginLink, { color: STANDARD_BLUE }]}>{t('auth.register.signInLink')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = (colors, isDark, insets, STANDARD_BLUE) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: insets.top,
    paddingBottom: insets.bottom,
    overflow: 'hidden',
  },
  blobTopRight: {
    position: 'absolute',
    top: -80,
    right: -80,
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: STANDARD_BLUE + (isDark ? '18' : '12'),
  },
  blobBottomLeft: {
    position: 'absolute',
    bottom: -60,
    left: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: STANDARD_BLUE + (isDark ? '10' : '08'),
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 30,
    justifyContent: 'center',
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 28,
  },
  heroIconBox: {
    width: 80,
    height: 80,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    marginBottom: 14,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '600',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: isDark ? 0.3 : 0.08,
    shadowRadius: 24,
    elevation: 8,
  },
  fieldWrapper: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: 7,
    marginLeft: 2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F5F7FA',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E8ECF0',
    paddingHorizontal: 14,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  eyeBtn: {
    padding: 4,
    marginLeft: 8,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? 'rgba(231,76,60,0.15)' : '#FFF0F0',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(231,76,60,0.3)',
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    fontSize: 13,
    color: '#E74C3C',
    fontWeight: '600',
    flex: 1,
  },
  primaryBtn: {
    flexDirection: 'row',
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 22,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryBtnText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginLabel: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  loginLink: {
    fontSize: 14,
    fontWeight: '800',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
    backgroundColor: colors.background,
    marginBottom: 14,
    marginTop: 4,
  },
  termsCb: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 2, borderColor: isDark ? 'rgba(255,255,255,0.25)' : '#C5CDD6',
    justifyContent: 'center', alignItems: 'center',
    flexShrink: 0, marginTop: 1,
  },
  termsText: {
    flex: 1, fontSize: 12.5,
    color: colors.textSecondary, lineHeight: 19,
  },
  termsLink: { fontWeight: '700' },
});