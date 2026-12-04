import React, { useState, useLayoutEffect } from 'react';
import { Alert, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../../../features/Auth/AuthContext';
import api from '../../../services/api';
import Toast from 'react-native-toast-message';

import ScreenContainer from '../../../components/layout/ScreenContainer';
import FormCard from '../../../components/forms/FormCard';
import FormInput from '../../../components/forms/FormInput';
import FormButton from '../../../components/forms/FormButton';
import { useTranslation } from '../../../i18n/LanguageContext';

export default function EditProfileScreen() {
  const { user, updateUser, updateToken } = useAuth();
  const navigation = useNavigation();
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

  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [firstName, setFirstName] = useState(user?.first_name || '');

  const [nameLoading, setNameLoading] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  const handleUpdateProfile = async () => {
    if (displayName.trim().length < 3 || firstName.trim().length < 2 || lastName.trim().length < 2) {
      Alert.alert(t('common.error'), t('profile.edit.invalidNameFields'));
      return;
    }

    if (
      displayName.trim() === (user?.display_name || '') &&
      firstName.trim() === (user?.first_name || '') &&
      lastName.trim() === (user?.last_name || '')
    ) {
      return;
    }

    setNameLoading(true);
    try {
      const response = await api.put('/api/profile/me', {
        display_name: displayName.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
      });

      updateUser(response.data.user);

      Toast.show({
        type: 'success',
        text1: t('profile.successExcl'),
        text2: t('profile.edit.profileUpdated'),
      });
    } catch (error) {
      console.error('Eroare la actualizarea profilului:', error.response?.data);
      Alert.alert(t('common.error'), error.response?.data?.error || t('profile.edit.updateError'));
    } finally {
      setNameLoading(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword) {
      Alert.alert(t('common.error'), t('profile.edit.fillPasswordFields'));
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert(t('common.error'), t('profile.edit.passwordMinLength'));
      return;
    }
    setPasswordLoading(true);
    try {
      const response = await api.put('/api/profile/password', {
        oldPassword,
        newPassword,
      });

      if (response.data?.token) {
        await updateToken(response.data.token);
      }

      Toast.show({
        type: 'success',
        text1: t('profile.successExcl'),
        text2: t('profile.edit.passwordUpdated'),
      });
      setOldPassword('');
      setNewPassword('');
    } catch (error) {
      console.error('Eroare la schimbarea parolei:', error.response?.data);
      Alert.alert(t('common.error'), error.response?.data?.error || t('profile.edit.passwordError'));
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <ScreenContainer scrollable={true}>
        {/* Card pentru Schimbarea Datelor Publice */}
        <FormCard title={t('profile.edit.personalInfoTitle')}>
          <FormInput
            label={t('profile.edit.displayNameLabel')}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={t('profile.edit.displayNamePlaceholder')}
            autoCapitalize="words"
          />
          <FormInput
            label={t('profile.edit.lastNameLabel')}
            value={lastName}
            onChangeText={setLastName}
            placeholder={t('profile.edit.lastNamePlaceholder')}
            autoCapitalize="words"
          />
          <FormInput
            label={t('profile.edit.firstNameLabel')}
            value={firstName}
            onChangeText={setFirstName}
            placeholder={t('profile.edit.firstNamePlaceholder')}
            autoCapitalize="words"
          />
          <FormButton
            title={t('profile.edit.saveChanges')}
            iconName="save-outline"
            onPress={handleUpdateProfile}
            loading={nameLoading}
          />
        </FormCard>

        {/* Card pentru Schimbarea Parolei */}
        <FormCard title={t('profile.edit.securityTitle')}>
          <FormInput
            label={t('profile.edit.oldPasswordLabel')}
            value={oldPassword}
            onChangeText={setOldPassword}
            placeholder={t('profile.edit.oldPasswordPlaceholder')}
            secureTextEntry
          />
          <FormInput
            label={t('profile.edit.newPasswordLabel')}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder={t('profile.edit.newPasswordPlaceholder')}
            secureTextEntry
          />
          <FormButton
            title={t('profile.edit.changePasswordBtn')}
            iconName="lock-closed-outline"
            onPress={handleChangePassword}
            loading={passwordLoading}
          />
        </FormCard>
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}
