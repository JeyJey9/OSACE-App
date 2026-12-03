// src/utils/expoPush.js
const axios = require('axios');

const EXPO_PUSH_URL = 'https://api.expo.dev/v2/push/send';
const CHUNK_SIZE = 100;

/**
 * Trimite notificari push prin Expo Push API in loturi de maximum 100 de tokenuri,
 * folosind EXPO_ACCESS_TOKEN (daca este configurat) si timeout explicit.
 */
async function sendExpoPush(tokens, { title, body, data = {}, sound = 'default' }) {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return { sent: 0, chunks: 0 };
  }

  const uniqueTokens = [...new Set(
    tokens
      .filter((t) => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim())
  )];

  if (uniqueTokens.length === 0) {
    return { sent: 0, chunks: 0 };
  }

  const headers = {
    Accept: 'application/json',
    'Accept-encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  if (process.env.EXPO_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  }

  let chunks = 0;
  for (let i = 0; i < uniqueTokens.length; i += CHUNK_SIZE) {
    const batch = uniqueTokens.slice(i, i + CHUNK_SIZE);
    const payload = {
      to: batch,
      sound,
      title,
      body,
      data,
    };

    try {
      await axios.post(EXPO_PUSH_URL, payload, {
        headers,
        timeout: 10000,
      });
      chunks += 1;
    } catch (err) {
      const status = err.response?.status;
      const errMsg = err.response?.data ? JSON.stringify(err.response.data).substring(0, 200) : err.message;
      console.error(`[ExpoPush] Eroare la lotul ${chunks + 1} (${batch.length} tokenuri)${status ? ` [HTTP ${status}]` : ''}: ${errMsg}`);
    }
  }

  return { sent: uniqueTokens.length, chunks };
}

module.exports = {
  sendExpoPush,
};
