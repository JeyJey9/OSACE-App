import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareView';
import api from '../../../services/api';
import Ionicons from '@expo/vector-icons/Ionicons';
import Toast from 'react-native-toast-message';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function ResetPasswordScreen({ route, navigation }) {
  const email = route.params?.email || '';

  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const { colors, isDark } = useThemeColor();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = createStyles(colors, isDark, insets);

  const handlePerformReset = async () => {
    if (!email) {
      Alert.alert(t('common.error'), t('auth.resetPassword.errMissingEmail'));
      navigation.goBack();
      return;
    }
    if (!token || !newPassword) {
      Alert.alert(t('common.error'), t('auth.resetPassword.errMissingFields'));
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert(t('common.error'), t('auth.resetPassword.errShortPassword'));
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/api/auth/perform-reset', {
        email,
        token: token.trim(),
        newPassword,
      });

      Toast.show({
        type: 'success',
        text1: t('common.success'),
        text2: response.data.message || t('auth.resetPassword.successFallback'),
      });
      navigation.navigate('Login');
    } catch (error) {
      console.error('Eroare la efectuarea resetării:', error.response?.data);
      Alert.alert(t('common.error'), error.response?.data?.error || t('auth.resetPassword.errGeneric'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <KeyboardAwareScrollView
        isModal
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Ionicons name="key-outline" size={60} color={colors.primary} style={styles.icon} />
        <Text style={styles.title}>{t('auth.resetPassword.title')}</Text>
        <Text style={styles.subtitle}>
          {t('auth.resetPassword.subPrefix')}
          <Text style={styles.emailHighlight}>{email || t('auth.resetPassword.addressFallback')}</Text>
          {t('auth.resetPassword.subSuffix')}
        </Text>

        <Text style={styles.label}>{t('auth.resetPassword.codeLabel')}</Text>
        <TextInput
          style={styles.input}
          value={token}
          onChangeText={setToken}
          placeholder="123456"
          placeholderTextColor={colors.textSecondary}
          keyboardType="number-pad"
          maxLength={6}
          textContentType="oneTimeCode"
          editable={!loading}
        />

        <Text style={styles.label}>{t('auth.resetPassword.newPasswordLabel')}</Text>
        <TextInput
          style={styles.input}
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder={t('auth.resetPassword.newPasswordPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          secureTextEntry
          textContentType="newPassword"
          editable={!loading}
        />

        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handlePerformReset}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.buttonText}>{t('auth.resetPassword.submitBtn')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          disabled={loading}
        >
          <Text style={styles.backButtonText}>{t('auth.resetPassword.backBtn')}</Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>
    </View>
  );
}

const createStyles = (colors, isDark, insets) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: insets.top,
    paddingBottom: insets.bottom,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 30,
  },
  icon: {
    textAlign: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 22,
  },
  emailHighlight: {
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 5,
    marginTop: 10,
    paddingLeft: 5,
  },
  input: {
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f0f2f5',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.textPrimary,
    marginBottom: 15,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 15,
  },
  buttonDisabled: {
    backgroundColor: isDark ? '#444' : '#bdc3c7',
  },
  buttonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  backButton: {
    marginTop: 22,
    alignItems: 'center',
    paddingVertical: 10,
  },
  backButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
});
