import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../AuthContext';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function ConfirmEmailScreen({ route, navigation }) {
  const email = route.params?.email || '';
  const { login } = useAuth();
  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const timerRef = useRef(null);

  const STANDARD_BLUE = isDark ? '#4A90E2' : '#1566B9';

  // Numărătoare inversă pentru retrimiterea codului
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handleVerify = async () => {
    const cleanCode = code.trim();
    if (!cleanCode || cleanCode.length < 6) {
      Alert.alert(t('auth.confirmEmail.incompleteTitle'), t('auth.confirmEmail.incompleteBody'));
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/api/auth/register-verify', {
        email: email.trim(),
        code: cleanCode,
      });

      const { token, user } = response.data;

      Toast.show({
        type: 'success',
        text1: t('auth.confirmEmail.confirmedTitle'),
        text2: t('auth.confirmEmail.confirmedSub', { name: user?.first_name || t('auth.confirmEmail.welcomeFallback') }),
        visibilityTime: 4000,
      });

      // Autentificare directă în aplicație
      if (token) {
        await login(token);
      } else {
        navigation.navigate('Login');
      }
    } catch (error) {
      console.error('[ConfirmEmail] Eroare la verificarea codului:', error.response?.data || error.message);
      const errMsg = error.response?.data?.error || t('auth.confirmEmail.failedBody');
      Alert.alert(t('auth.confirmEmail.failedTitle'), errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || resendLoading) return;

    setResendLoading(true);
    try {
      await api.post('/api/auth/register-resend', {
        email: email.trim(),
      });

      Toast.show({
        type: 'info',
        text1: t('auth.confirmEmail.resentTitle'),
        text2: t('auth.confirmEmail.resentBody'),
        visibilityTime: 4000,
      });

      // Restartăm numărătoarea inversă la 60s
      setCountdown(60);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

    } catch (error) {
      console.error('[ConfirmEmail] Eroare la retrimitere cod:', error.response?.data || error.message);
      const errMsg = error.response?.data?.error || t('auth.confirmEmail.resendError');
      Alert.alert(t('common.error'), errMsg);
    } finally {
      setResendLoading(false);
    }
  };

  const styles = createStyles(colors, isDark, insets, STANDARD_BLUE);

  return (
    <View style={styles.container}>
      {/* Blobs decorative */}
      <View style={styles.blobTopRight} />
      <View style={styles.blobBottomLeft} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Buton Înapoi */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            disabled={loading}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>

          {/* Card Principal */}
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Ionicons name="mail-unread-outline" size={48} color={STANDARD_BLUE} />
            </View>

            <Text style={styles.title}>{t('auth.confirmEmail.title')}</Text>

            <Text style={styles.subtitle}>
              {t('auth.confirmEmail.subtitle')}
            </Text>
            <Text style={styles.emailHighlight}>{email || t('auth.confirmEmail.emailFallback')}</Text>

            {/* Casetă informativă Spam / Junk */}
            <View style={styles.spamNoticeBox}>
              <View style={styles.spamNoticeHeader}>
                <Ionicons name="alert-circle" size={17} color="#f59e0b" style={{ marginRight: 6 }} />
                <Text style={styles.spamNoticeTitle}>{t('auth.confirmEmail.spamTitle')}</Text>
              </View>
              <Text style={styles.spamNoticeText}>
                {t('auth.confirmEmail.spamPrefix')}
                <Text style={styles.spamNoticeBold}>{t('auth.confirmEmail.spamBold')}</Text>
                {t('auth.confirmEmail.spamSuffix')}
              </Text>
            </View>

            {/* Input Cod */}
            <View style={styles.codeContainer}>
              <Text style={styles.inputLabel}>{t('auth.confirmEmail.codeLabel')}</Text>
              <TextInput
                style={styles.codeInput}
                value={code}
                onChangeText={(val) => setCode(val.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="000000"
                placeholderTextColor={colors.textSecondary + '60'}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                editable={!loading}
                autoFocus={true}
              />
              <Text style={styles.hintText}>{t('auth.confirmEmail.codeHint')}</Text>
            </View>

            {/* Buton Verificare */}
            <TouchableOpacity
              style={[
                styles.verifyButton,
                code.length < 6 && styles.verifyButtonDisabled,
              ]}
              onPress={handleVerify}
              disabled={loading || code.length < 6}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="shield-checkmark-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.verifyButtonText}>{t('auth.confirmEmail.verifyBtn')}</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Secțiune Retrimitere Cod */}
            <View style={styles.resendSection}>
              <Text style={styles.resendQuestion}>{t('auth.confirmEmail.noCode')}</Text>
              <TouchableOpacity
                onPress={handleResend}
                disabled={countdown > 0 || resendLoading}
                activeOpacity={0.7}
              >
                {resendLoading ? (
                  <ActivityIndicator size="small" color={STANDARD_BLUE} />
                ) : (
                  <Text
                    style={[
                      styles.resendText,
                      countdown > 0 && styles.resendTextDisabled,
                    ]}
                  >
                    {countdown > 0
                      ? t('auth.confirmEmail.resendWait', { seconds: countdown })
                      : t('auth.confirmEmail.resendBtn')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Schimbă email-ul / Înapoi */}
            <TouchableOpacity
              style={styles.changeEmailButton}
              onPress={() => navigation.goBack()}
              disabled={loading}
            >
              <Ionicons name="create-outline" size={16} color={colors.textSecondary} style={{ marginRight: 4 }} />
              <Text style={styles.changeEmailText}>{t('auth.confirmEmail.changeEmail')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function createStyles(colors, isDark, insets, STANDARD_BLUE) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: 24,
      paddingTop: insets.top + 20,
      paddingBottom: insets.bottom + 30,
    },
    backButton: {
      alignSelf: 'flex-start',
      padding: 8,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
      marginBottom: 20,
    },
    blobTopRight: {
      position: 'absolute',
      top: -80,
      right: -80,
      width: 240,
      height: 240,
      borderRadius: 120,
      backgroundColor: STANDARD_BLUE,
      opacity: isDark ? 0.12 : 0.08,
    },
    blobBottomLeft: {
      position: 'absolute',
      bottom: -100,
      left: -100,
      width: 260,
      height: 260,
      borderRadius: 130,
      backgroundColor: STANDARD_BLUE,
      opacity: isDark ? 0.1 : 0.06,
    },
    card: {
      backgroundColor: isDark ? colors.card : '#FFFFFF',
      borderRadius: 24,
      padding: 28,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.3 : 0.08,
      shadowRadius: 16,
      elevation: 6,
    },
    iconCircle: {
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: STANDARD_BLUE + (isDark ? '25' : '15'),
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
      borderWidth: 1,
      borderColor: STANDARD_BLUE + '30',
    },
    title: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.textPrimary,
      marginBottom: 10,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
    },
    emailHighlight: {
      fontSize: 15,
      fontWeight: '700',
      color: STANDARD_BLUE,
      textAlign: 'center',
      marginTop: 4,
      marginBottom: 16,
    },
    spamNoticeBox: {
      width: '100%',
      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(254, 243, 199, 0.75)',
      borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : 'rgba(245, 158, 11, 0.45)',
      borderWidth: 1,
      borderLeftWidth: 4,
      borderLeftColor: '#f59e0b',
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      marginBottom: 20,
    },
    spamNoticeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 4,
    },
    spamNoticeTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#fbbf24' : '#b45309',
    },
    spamNoticeText: {
      fontSize: 12,
      lineHeight: 17,
      color: isDark ? '#e2e8f0' : '#475569',
    },
    spamNoticeBold: {
      fontWeight: '700',
      color: isDark ? '#ffffff' : '#1e293b',
    },
    codeContainer: {
      width: '100%',
      marginBottom: 24,
    },
    inputLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      letterSpacing: 1,
      marginBottom: 8,
      textAlign: 'center',
    },
    codeInput: {
      backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)',
      borderWidth: 2,
      borderColor: STANDARD_BLUE + '60',
      borderRadius: 16,
      paddingVertical: 14,
      paddingHorizontal: 20,
      fontSize: 30,
      fontWeight: '800',
      letterSpacing: 10,
      textAlign: 'center',
      color: colors.textPrimary,
    },
    hintText: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 8,
    },
    verifyButton: {
      backgroundColor: STANDARD_BLUE,
      borderRadius: 16,
      width: '100%',
      paddingVertical: 16,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      shadowColor: STANDARD_BLUE,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
      elevation: 4,
    },
    verifyButtonDisabled: {
      opacity: 0.5,
      shadowOpacity: 0,
      elevation: 0,
    },
    verifyButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '700',
    },
    resendSection: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 22,
    },
    resendQuestion: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    resendText: {
      fontSize: 14,
      fontWeight: '700',
      color: STANDARD_BLUE,
    },
    resendTextDisabled: {
      color: colors.textSecondary + '80',
      fontWeight: '500',
    },
    changeEmailButton: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 20,
      paddingVertical: 6,
      paddingHorizontal: 12,
    },
    changeEmailText: {
      fontSize: 13,
      color: colors.textSecondary,
      fontWeight: '600',
    },
  });
}
