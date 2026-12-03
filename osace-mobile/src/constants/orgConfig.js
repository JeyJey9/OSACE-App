import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../services/api';

export const DEFAULT_PRESIDENT_NAME = 'Rădoi Constantin-Mihai';
export const PRESIDENT_NAME_STORAGE_KEY = '@osace_president_name';

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function getPresidentName() {
  try {
    const res = await api.get('/api/config/org-settings', { timeout: 4000 });
    const remoteName = res?.data?.president_name?.trim();
    if (remoteName) {
      await AsyncStorage.setItem(PRESIDENT_NAME_STORAGE_KEY, remoteName).catch(() => {});
      return remoteName;
    }
  } catch (err) {
    // Fallback la cache local sau valoarea implicită dacă offline / server neactualizat
  }

  try {
    const cached = await AsyncStorage.getItem(PRESIDENT_NAME_STORAGE_KEY);
    if (cached && cached.trim().length > 0) {
      return cached.trim();
    }
  } catch (err) {}

  return DEFAULT_PRESIDENT_NAME;
}

export async function savePresidentName(name) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (cleanName.length < 2 || cleanName.length > 120) {
    throw new Error('Numele președintelui trebuie să aibă între 2 și 120 de caractere.');
  }

  const res = await api.put('/api/admin/org-settings', { president_name: cleanName });
  const savedName = res?.data?.president_name?.trim() || cleanName;
  await AsyncStorage.setItem(PRESIDENT_NAME_STORAGE_KEY, savedName).catch(() => {});
  return savedName;
}
