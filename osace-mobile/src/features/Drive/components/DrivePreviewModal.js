import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ReactNativeZoomableView } from '@openspacelabs/react-native-zoomable-view';
import { Video, ResizeMode } from 'expo-av';
import * as WebBrowser from 'expo-web-browser';
import Toast from 'react-native-toast-message';
import { format } from 'date-fns';
import api from '../../../services/api';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useTranslation } from '../../../i18n/LanguageContext';
import { MAX_UI_FONT_SCALE } from '../../../utils/responsive';
import {
  formatBytes,
  getFileMeta,
  buildArchiveStreamUrl,
  downloadAndShareArchiveDoc,
} from '../utils/driveHelpers';

export default function DrivePreviewModal({
  visible,
  doc,
  imageSiblings = [],
  thumbMap = {},
  canShare = false,
  onSelectDoc,
  onOpenShare,
  onClose,
}) {
  const { colors, isDark } = useThemeColor();
  const { t, dateLocale } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  // Inside a fullScreen native Modal on iOS, SafeAreaView can initially measure 0px
  // (especially right after another Modal dismisses). Reading insets from the root
  // SafeAreaProvider guarantees exact notch / Dynamic Island clearance on frame 0.
  const topInset = Math.max(
    insets.top || 0,
    Platform.OS === 'ios' ? 48 : StatusBar.currentHeight || 0
  );
  const bottomInset = Math.max(insets.bottom || 0, Platform.OS === 'ios' ? 20 : 8);

  const [streamUrl, setStreamUrl] = useState(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Cache preview/stream ticket URLs for 14 min so swiping Prev/Next is instant
  const previewUrlCacheRef = useRef({});
  const prefetchingIdsRef = useRef(new Set());

  const meta = useMemo(() => getFileMeta(doc), [doc]);

  useEffect(() => {
    let active = true;
    if (!visible || !doc?.id) {
      setStreamUrl(null);
      setImageLoaded(false);
      setErrorMsg(null);
      return undefined;
    }

    setImageLoaded(false);

    if (meta.kind === 'image' || meta.kind === 'video' || meta.kind === 'pdf') {
      const cacheEntry = previewUrlCacheRef.current[doc.id];
      if (cacheEntry && cacheEntry.expiresAt > Date.now() && cacheEntry.url) {
        setStreamUrl(cacheEntry.url);
        setLoadingUrl(false);
        setErrorMsg(null);
        return () => {
          active = false;
        };
      }

      const reqMode = meta.kind === 'image' ? 'preview' : 'stream';
      setLoadingUrl(true);
      setErrorMsg(null);
      api
        .post(`/api/archive/documents/${doc.id}/ticket`, { mode: reqMode })
        .then((res) => {
          if (!active) return;
          const resolved = buildArchiveStreamUrl(res?.data?.url);
          if (resolved) {
            previewUrlCacheRef.current[doc.id] = {
              url: resolved,
              expiresAt: Date.now() + 14 * 60 * 1000,
            };
          }
          setStreamUrl(resolved);
        })
        .catch((err) => {
          if (!active) return;
          setErrorMsg(err.response?.data?.error || t('drive.preview.loadError'));
        })
        .finally(() => {
          if (active) setLoadingUrl(false);
        });
    } else {
      setStreamUrl(null);
      setLoadingUrl(false);
    }

    return () => {
      active = false;
    };
  }, [visible, doc?.id, meta.kind]);

  // Silently prefetch next & previous image HD previews so navigation feels instant
  useEffect(() => {
    if (!visible || !doc?.id || meta.kind !== 'image' || imageSiblings.length <= 1) return;
    const idx = imageSiblings.findIndex((d) => d.id === doc.id);
    if (idx < 0) return;

    const neighbors = [imageSiblings[idx + 1], imageSiblings[idx - 1]].filter(Boolean);
    neighbors.forEach((neighbor) => {
      const existing = previewUrlCacheRef.current[neighbor.id];
      if (existing && existing.expiresAt > Date.now()) {
        Image.prefetch(existing.url).catch(() => {});
        return;
      }
      if (prefetchingIdsRef.current.has(neighbor.id)) return;
      prefetchingIdsRef.current.add(neighbor.id);

      api
        .post(`/api/archive/documents/${neighbor.id}/ticket`, { mode: 'preview' })
        .then((res) => {
          const url = buildArchiveStreamUrl(res?.data?.url);
          if (url) {
            previewUrlCacheRef.current[neighbor.id] = {
              url,
              expiresAt: Date.now() + 14 * 60 * 1000,
            };
            Image.prefetch(url).catch(() => {});
          }
        })
        .catch(() => {})
        .finally(() => {
          prefetchingIdsRef.current.delete(neighbor.id);
        });
    });
  }, [visible, doc?.id, meta.kind, imageSiblings]);

  if (!doc) return null;

  const currentIdx = imageSiblings.findIndex((d) => d.id === doc.id);
  const hasPrevImg = meta.kind === 'image' && currentIdx > 0;
  const hasNextImg = meta.kind === 'image' && currentIdx >= 0 && currentIdx < imageSiblings.length - 1;
  const instantThumbUrl = thumbMap?.[doc.id] || null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAndShareArchiveDoc(doc);
    } catch (err) {
      Alert.alert(t('common.error'), err.response?.data?.error || err.message || t('drive.preview.loadError'));
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPdfBrowser = async () => {
    try {
      let url = streamUrl;
      if (!url) {
        const res = await api.post(`/api/archive/documents/${doc.id}/ticket`, { mode: 'stream' });
        url = buildArchiveStreamUrl(res?.data?.url);
      }
      if (url) {
        await WebBrowser.openBrowserAsync(url);
      }
    } catch {
      Toast.show({ type: 'error', text1: t('common.error'), text2: t('drive.preview.loadError') });
    }
  };

  const dateStr = doc.created_at
    ? format(new Date(String(doc.created_at).replace(' ', 'T')), 'dd MMM yyyy', { locale: dateLocale })
    : '';

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Top Bar */}
        <View style={[styles.topBar, { paddingTop: topInset + 8 }]}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn} hitSlop={10}>
            <Ionicons name="close" size={24} color="#F8FAFC" />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {doc.name}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1} maxFontSizeMultiplier={MAX_UI_FONT_SCALE}>
              {formatBytes(doc.size_bytes)} {dateStr ? `• ${dateStr}` : ''}
            </Text>
          </View>

          <View style={styles.actionsWrap}>
            {canShare && (
              <TouchableOpacity
                onPress={() => {
                  onClose?.();
                  if (Platform.OS === 'ios') {
                    setTimeout(() => onOpenShare?.(doc), 280);
                  } else {
                    onOpenShare?.(doc);
                  }
                }}
                style={styles.iconBtn}
                hitSlop={8}
              >
                <Ionicons name="share-social-outline" size={21} color="#F8FAFC" />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handleDownload} style={styles.iconBtn} disabled={downloading} hitSlop={8}>
              {downloading ? (
                <ActivityIndicator size="small" color="#38BDF8" />
              ) : (
                <Ionicons name="download-outline" size={22} color="#F8FAFC" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Body */}
        <View style={styles.body}>
          {errorMsg ? (
            <View style={styles.center}>
              <Ionicons name="alert-circle-outline" size={44} color="#ef4444" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : meta.kind === 'image' ? (
            <View style={styles.imageStage}>
              <ReactNativeZoomableView
                key={`zoom-${doc.id}`}
                maxZoom={4}
                minZoom={1}
                zoomStep={0.5}
                initialZoom={1}
                bindToBorders={true}
                style={{ flex: 1, width: '100%' }}
              >
                <View style={styles.imageStack}>
                  {instantThumbUrl && !imageLoaded && (
                    <Image
                      source={{ uri: instantThumbUrl }}
                      style={[styles.fullImage, StyleSheet.absoluteFillObject]}
                      resizeMode="contain"
                    />
                  )}
                  {streamUrl && (
                    <Image
                      key={streamUrl}
                      source={{ uri: streamUrl }}
                      style={styles.fullImage}
                      resizeMode="contain"
                      fadeDuration={150}
                      onLoad={() => setImageLoaded(true)}
                      onError={() => {
                        setImageLoaded(true);
                        if (!instantThumbUrl) {
                          setErrorMsg(t('drive.preview.loadError'));
                        }
                      }}
                    />
                  )}
                </View>
              </ReactNativeZoomableView>

              {(loadingUrl || !imageLoaded) && (
                <View style={styles.imageLoadingPill} pointerEvents="none">
                  <ActivityIndicator size="small" color="#38BDF8" />
                </View>
              )}

              {(hasPrevImg || hasNextImg) && (
                <View style={[styles.imageNavRow, { paddingBottom: bottomInset + 6 }]}>
                  <TouchableOpacity
                    style={[styles.navPill, !hasPrevImg && { opacity: 0.35 }]}
                    disabled={!hasPrevImg}
                    onPress={() => hasPrevImg && onSelectDoc?.(imageSiblings[currentIdx - 1])}
                  >
                    <Ionicons name="chevron-back" size={18} color="#fff" />
                    <Text style={styles.navPillText}>{t('drive.preview.prevPhoto')}</Text>
                  </TouchableOpacity>

                  <Text style={styles.counterText}>
                    {currentIdx + 1} / {imageSiblings.length}
                  </Text>

                  <TouchableOpacity
                    style={[styles.navPill, !hasNextImg && { opacity: 0.35 }]}
                    disabled={!hasNextImg}
                    onPress={() => hasNextImg && onSelectDoc?.(imageSiblings[currentIdx + 1])}
                  >
                    <Text style={styles.navPillText}>{t('drive.preview.nextPhoto')}</Text>
                    <Ionicons name="chevron-forward" size={18} color="#fff" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : loadingUrl ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color="#38BDF8" />
              <Text style={styles.loadingText}>{t('drive.preview.loading')}</Text>
            </View>
          ) : meta.kind === 'video' && streamUrl ? (
            <View style={styles.videoStage}>
              <Video
                source={{ uri: streamUrl }}
                style={styles.videoPlayer}
                useNativeControls
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={false}
              />
            </View>
          ) : (
            <View style={styles.docStage}>
              <View style={[styles.docIconBox, { backgroundColor: meta.color + '22' }]}>
                <Ionicons name={meta.icon} size={52} color={meta.color} />
              </View>
              <Text style={styles.docName}>{doc.name}</Text>
              <Text style={styles.docMeta}>
                {formatBytes(doc.size_bytes)}
                {doc.uploaded_by_name
                  ? ` • ${t('drive.preview.uploadedBy', { name: doc.uploaded_by_name })}`
                  : ''}
              </Text>
              {!!doc.description && <Text style={styles.docDesc}>{doc.description}</Text>}

              <TouchableOpacity
                style={styles.primaryCta}
                onPress={handleDownload}
                disabled={downloading}
              >
                {downloading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={19} color="#fff" />
                    <Text style={styles.primaryCtaText}>{t('drive.preview.openDownloadBtn')}</Text>
                  </>
                )}
              </TouchableOpacity>

              {meta.kind === 'pdf' && streamUrl && (
                <TouchableOpacity style={styles.secondaryCta} onPress={handleOpenPdfBrowser}>
                  <Ionicons name="open-outline" size={18} color="#38BDF8" />
                  <Text style={styles.secondaryCtaText}>
                    {t('drive.preview.openPdfBrowserBtn')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
        {!(meta.kind === 'image' && (hasPrevImg || hasNextImg)) && (
          <View style={{ height: bottomInset }} />
        )}
      </View>
    </Modal>
  );
}

const createStyles = () =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: '#020617' },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: 'rgba(15, 23, 42, 0.92)',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'rgba(255,255,255,0.12)',
      gap: 8,
    },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(255,255,255,0.08)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    titleWrap: { flex: 1, minWidth: 0 },
    title: { color: '#F8FAFC', fontSize: 15, fontWeight: '800' },
    subtitle: { color: '#94A3B8', fontSize: 11.5, marginTop: 1 },
    actionsWrap: { flexDirection: 'row', gap: 8 },
    body: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    center: { alignItems: 'center', padding: 24, gap: 12 },
    loadingText: { color: '#94A3B8', fontSize: 13.5, fontWeight: '600' },
    errorText: { color: '#fca5a5', fontSize: 14, textAlign: 'center', fontWeight: '600' },
    imageStage: { flex: 1, width: '100%', position: 'relative' },
    imageStack: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
    fullImage: { width: '100%', height: '100%' },
    imageLoadingPill: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    imageNavRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: 'rgba(15,23,42,0.88)',
    },
    navPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(255,255,255,0.12)',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 12,
    },
    navPillText: { color: '#F8FAFC', fontSize: 12.5, fontWeight: '700' },
    counterText: { color: '#94A3B8', fontSize: 12.5, fontWeight: '700' },
    videoStage: { flex: 1, width: '100%', justifyContent: 'center', backgroundColor: '#000' },
    videoPlayer: { width: '100%', height: '80%' },
    docStage: {
      width: '100%',
      maxWidth: 380,
      padding: 24,
      alignItems: 'center',
      gap: 10,
    },
    docIconBox: {
      width: 96,
      height: 96,
      borderRadius: 24,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 6,
    },
    docName: {
      color: '#F8FAFC',
      fontSize: 18,
      fontWeight: '800',
      textAlign: 'center',
    },
    docMeta: { color: '#94A3B8', fontSize: 13, textAlign: 'center' },
    docDesc: {
      color: '#CBD5E1',
      fontSize: 13.5,
      textAlign: 'center',
      lineHeight: 19,
      marginTop: 4,
    },
    primaryCta: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: '#2563EB',
      paddingHorizontal: 22,
      paddingVertical: 13,
      borderRadius: 14,
      width: '100%',
    },
    primaryCtaText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
    secondaryCta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: 'rgba(56, 189, 248, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(56, 189, 248, 0.35)',
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 14,
      width: '100%',
    },
    secondaryCtaText: { color: '#38BDF8', fontSize: 13.5, fontWeight: '800' },
  });
