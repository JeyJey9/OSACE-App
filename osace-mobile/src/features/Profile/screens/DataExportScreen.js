import React, { useState, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator, Alert, ScrollView, Switch,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../../../constants/useThemeColor';
import { useAuth } from '../../Auth/AuthContext';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import api from '../../../services/api';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { format } from 'date-fns';
import { ro, enGB } from 'date-fns/locale';
import { OSACE_LOGO_SRC } from '../../../constants/osaceLogo';
import { getPresidentName, escapeHtml } from '../../../constants/orgConfig';
import DropdownPicker from '../../../components/DropdownPicker';
import { getDefaultAcademicYear } from '../../../constants/periodFilters';
import { useTranslation, tStatic } from '../../../i18n/LanguageContext';

export default function DataExportScreen() {
  const { colors, isDark } = useThemeColor();
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [pdfLang, setPdfLang] = useState(language);
  const BLUE = isDark ? '#4A90E2' : '#1566B9';

  const defaultYear = useMemo(() => getDefaultAcademicYear(), []);
  const [availableYears, setAvailableYears] = useState([
    { startYear: defaultYear, label: `${defaultYear}-${defaultYear + 1}` },
  ]);
  const [selectedYear, setSelectedYear] = useState(defaultYear);

  // Submeniu Opțiuni Export (personalizare raport)
  const [includeProfile, setIncludeProfile] = useState(true);
  const [includeEvents, setIncludeEvents] = useState(true);
  const [includeContributions, setIncludeContributions] = useState(true);
  const [includeBadges, setIncludeBadges] = useState(true);
  const [includeSignature, setIncludeSignature] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadYears = async () => {
        try {
          const res = await api.get('/api/profile/my-available-years');
          if (!active) return;
          const serverYears = Array.isArray(res.data) ? res.data : [];
          const mergedMap = new Map();
          mergedMap.set(defaultYear, { startYear: defaultYear, label: `${defaultYear}-${defaultYear + 1}` });
          serverYears.forEach((y) => {
            if (y && y.startYear !== undefined && y.startYear !== null) {
              mergedMap.set(Number(y.startYear), {
                startYear: Number(y.startYear),
                label: y.label || `${y.startYear}-${Number(y.startYear) + 1}`,
              });
            }
          });
          const sorted = Array.from(mergedMap.values()).sort((a, b) => b.startYear - a.startYear);
          setAvailableYears(sorted);
        } catch {
          // Păstrăm opțiunea implicită (anul curent + Toată perioada)
        }
      };
      loadYears();
      return () => {
        active = false;
      };
    }, [defaultYear])
  );

  const selectedCount = [
    includeProfile,
    includeEvents,
    includeContributions,
    includeBadges,
    includeSignature,
  ].filter(Boolean).length;

  const toggleAll = (state) => {
    setIncludeProfile(state);
    setIncludeEvents(state);
    setIncludeContributions(state);
    setIncludeBadges(state);
    setIncludeSignature(state);
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity 
          onPress={() => navigation.goBack()} 
          activeOpacity={0.7}
          style={{ 
            paddingHorizontal: 8,
            paddingVertical: 4,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, colors.textPrimary]);

  const generatePDF = async () => {
    if (selectedCount === 0) {
      Alert.alert(t('common.attention'), t('profile.export.selectAtLeastOne'));
      return;
    }

    setLoading(true);
    try {
      const logoSrc = OSACE_LOGO_SRC;
      const isEnPdf = pdfLang === 'en';
      const pdfDateLocale = isEnPdf ? enGB : ro;

      const yearQuery = selectedYear === 'all' ? 'all' : String(selectedYear);
      const [{ data }, presidentName] = await Promise.all([
        api.get(`/api/profile/my-data?year=${encodeURIComponent(yearQuery)}`),
        getPresidentName(),
      ]);

      const exportDate = format(new Date(String(data.exported_at).replace(' ', 'T')), 'dd.MM.yyyy', { locale: pdfDateLocale });
      const joinDate = format(new Date(String(data.user.created_at).replace(' ', 'T')), 'dd.MM.yyyy', { locale: pdfDateLocale });

      // Filtrare defensivă pe client după anul universitar (01.09.Y -> 01.09.(Y+1)),
      // utilă și înainte ca endpoint-ul de pe VPS să fie actualizat
      const inSelectedAcademicYear = (rawDate) => {
        if (selectedYear === 'all') return true;
        if (!rawDate) return false;
        const d = new Date(String(rawDate).replace(' ', 'T'));
        if (isNaN(d.getTime())) return false;
        const sy = Number(selectedYear);
        const start = new Date(sy, 8, 1, 0, 0, 0);
        const end = new Date(sy + 1, 8, 1, 0, 0, 0);
        return d >= start && d < end;
      };

      const filteredEvents = (data.events_attended || []).filter((e) => inSelectedAcademicYear(e.start_time));
      const filteredContributions = (data.special_contributions || []).filter((c) => inSelectedAcademicYear(c.created_at));
      const filteredBadges = (data.badges || []).filter((b) => inSelectedAcademicYear(b.earned_at));

      const totalHours = [
        ...(includeEvents ? filteredEvents.filter(e => e.confirmation_status === 'attended') : []),
        ...(includeContributions ? filteredContributions : []),
      ].reduce((sum, e) => sum + (parseFloat(e.awarded_hours) || 0), 0);

      const fallbackVolunteer = isEnPdf ? 'Volunteer' : 'Voluntar';
      const fullName = `${data.user.first_name || ''} ${data.user.last_name || ''}`.trim() || data.user.display_name || fallbackVolunteer;

      const pdfHourUnit = isEnPdf ? 'hrs' : 'ore';
      const enBadgeItems = isEnPdf ? tStatic('badges.items', null, 'en') : null;

      // Construim lista de activități ca bullet points (HTML-escaped)
      const attendedEvents = filteredEvents.filter(e => e.confirmation_status === 'attended');
      const eventsBullets = attendedEvents.map(e => {
        const eventDate = e.start_time ? format(new Date(String(e.start_time).replace(' ', 'T')), 'dd.MM.yyyy') : '';
        const hours = parseFloat(e.awarded_hours || 0).toFixed(1);
        const catKey = e.category ? `common.categories.${e.category}` : null;
        const catTranslated = catKey ? tStatic(catKey, null, pdfLang) : '';
        const catDisplay = catTranslated && catTranslated !== catKey ? catTranslated : e.category;
        return `<li><strong>${escapeHtml(e.title)}</strong>${catDisplay ? ` (${escapeHtml(catDisplay)})` : ''}${eventDate ? ` — ${eventDate}` : ''} — <em>${hours} ${pdfHourUnit}</em></li>`;
      }).join('\n');

      const contribBullets = filteredContributions.map(c => {
        const cDate = format(new Date(String(c.created_at).replace(' ', 'T')), 'dd.MM.yyyy');
        const hours = parseFloat(c.awarded_hours || 0).toFixed(1);
        return `<li><strong>${escapeHtml(c.title)}</strong>${c.description ? ` — ${escapeHtml(c.description)}` : ''} — ${cDate} — <em>${hours} ${pdfHourUnit}</em></li>`;
      }).join('\n');

      const badgeBullets = filteredBadges.map(b => {
        const bDate = format(new Date(String(b.earned_at).replace(' ', 'T')), 'dd.MM.yyyy');
        const mapped = isEnPdf && b.key && enBadgeItems?.[b.key] ? enBadgeItems[b.key] : null;
        const bName = mapped?.name || b.name;
        const bDesc = mapped?.description || b.description;
        return `<li><strong>${escapeHtml(bName)}</strong>${bDesc ? ` — ${escapeHtml(bDesc)}` : ''} (${bDate})</li>`;
      }).join('\n');

      const profileClause = isEnPdf
        ? (includeProfile
            ? `volunteer <strong>${escapeHtml(fullName)}</strong>${data.user.email ? ` (${escapeHtml(data.user.email)})` : ''}, member since <strong>${joinDate}</strong>,`
            : `registered volunteer (ID #${escapeHtml(data.user.id || user?.id || '')}),`)
        : (includeProfile
            ? `voluntarul <strong>${escapeHtml(fullName)}</strong>${data.user.email ? ` (${escapeHtml(data.user.email)})` : ''}, membru din data de <strong>${joinDate}</strong>,`
            : `voluntarul înregistrat (ID #${escapeHtml(data.user.id || user?.id || '')}),`);

      const periodClause = isEnPdf
        ? (selectedYear === 'all'
            ? 'within the organization'
            : `during the <strong>${Number(selectedYear)}-${Number(selectedYear) + 1}</strong> academic year (01.09.${Number(selectedYear)} – 31.08.${Number(selectedYear) + 1})`)
        : (selectedYear === 'all'
            ? 'în cadrul organizației'
            : `în anul universitar <strong>${Number(selectedYear)}-${Number(selectedYear) + 1}</strong> (01.09.${Number(selectedYear)} – 31.08.${Number(selectedYear) + 1})`);

      const pdfCopy = isEnPdf
        ? {
            lang: 'en',
            pageTitle: 'O.S.A.C.E. Volunteer Certificate',
            orgTitle: 'STUDENT ORGANIZATION OF AUTOMATION, COMPUTERS AND ELECTRONICS (O.S.A.C.E.)',
            country: 'DOLJ, ROMANIA',
            docNr: `No. ________ / ${exportDate}`,
            city: 'Craiova, Romania',
            docTitle: 'VOLUNTEER CERTIFICATE',
            attestationHtml: `This is to certify that the <strong>Student Organization of Automation, Computers and Electronics (O.S.A.C.E.)</strong> confirms ${profileClause} participated ${periodClause} in the following volunteering activities, accumulating a total of <strong>${totalHours.toFixed(1)} volunteer hours</strong>:`,
            eventsHeader: `Volunteer Activities (${attendedEvents.length})`,
            contribHeader: `Special Contributions & Projects (${filteredContributions.length})`,
            badgesHeader: `Achievements & Badges (${filteredBadges.length})`,
            totalLine: `Total volunteer hours accumulated${selectedYear !== 'all' ? ` (${Number(selectedYear)}-${Number(selectedYear) + 1})` : ''}: <strong>${totalHours.toFixed(1)} hours</strong>`,
            sigRole: 'President of O.S.A.C.E.,',
            sigLine: 'Signature & Official Stamp',
            footerLine1: 'Document automatically generated by the OSACE App &nbsp;·&nbsp; www.osace.ro',
            footerLine2: 'Tax ID (CUI): 14277339 &nbsp;·&nbsp; B-dul. Decebal Nr. 107, Craiova, Dolj',
            dialogTitle: selectedYear === 'all'
              ? 'O.S.A.C.E. Volunteer Certificate'
              : `O.S.A.C.E. Certificate ${Number(selectedYear)}-${Number(selectedYear) + 1}`,
          }
        : {
            lang: 'ro',
            pageTitle: 'Adeverință Voluntariat OSACE',
            orgTitle: 'ORGANIZAȚIA STUDENȚILOR DIN FACULTATEA DE AUTOMATICĂ, CALCULATOARE ȘI ELECTRONICĂ (O.S.A.C.E.)',
            country: 'DOLJ, ROMÂNIA',
            docNr: `Nr. ________ / ${exportDate}`,
            city: 'Craiova, România',
            docTitle: 'Adeverință Voluntariat',
            attestationHtml: `Prin prezenta, <strong>Organizația Studenților din Facultatea de Automatică, Calculatoare și Electronică (O.S.A.C.E.)</strong> atestă că ${profileClause} a participat ${periodClause} la următoarele activități de voluntariat, acumulând un total de <strong>${totalHours.toFixed(1)} ore de voluntariat</strong>:`,
            eventsHeader: `Activități de Voluntariat (${attendedEvents.length})`,
            contribHeader: `Contribuții Speciale & Proiecte (${filteredContributions.length})`,
            badgesHeader: `Realizări & Distincții (${filteredBadges.length})`,
            totalLine: `Total ore de voluntariat acumulate${selectedYear !== 'all' ? ` (${Number(selectedYear)}-${Number(selectedYear) + 1})` : ''}: <strong>${totalHours.toFixed(1)} ore</strong>`,
            sigRole: 'Președinte O.S.A.C.E.,',
            sigLine: 'Semnătură și Ștampilă',
            footerLine1: 'Document generat automat de aplicația OSACE &nbsp;·&nbsp; www.osace.ro',
            footerLine2: 'CUI: 14277339 &nbsp;·&nbsp; B-dul. Decebal Nr. 107, Craiova, Dolj',
            dialogTitle: selectedYear === 'all'
              ? 'Adeverință Voluntariat OSACE'
              : `Adeverință OSACE ${Number(selectedYear)}-${Number(selectedYear) + 1}`,
          };

      const html = `
<!DOCTYPE html>
<html lang="${pdfCopy.lang}">
<head>
  <meta charset="UTF-8"/>
  <title>${pdfCopy.pageTitle}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11pt;
      color: #222;
      background: #fff;
      padding: 0.8cm 1.2cm;
    }

    .org-title {
      text-align: center;
      font-size: 9.5pt;
      font-weight: bold;
      text-transform: uppercase;
      line-height: 1.3;
      margin-bottom: 10px;
      color: #111;
    }

    .header-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 6px;
    }
    .header-table td {
      border: none;
      padding: 0;
      vertical-align: middle;
      background: transparent !important;
    }
    .col-left { width: 33%; font-size: 7.5pt; color: #444; line-height: 1.3; text-align: left; }
    .col-center { width: 34%; text-align: center; }
    .col-center img { max-height: 150px; max-width: 360px; display: inline-block; }
    .col-right { width: 33%; font-size: 7.5pt; color: #444; line-height: 1.3; text-align: right; }

    .header-divider-thick {
      border: none; border-top: 2px solid #111;
      margin-top: 6px; margin-bottom: 2px;
    }
    .header-divider-thin {
      border: none; border-top: 0.5px solid #111;
      margin-bottom: 14px;
    }

    .doc-meta {
      display: flex; justify-content: space-between;
      font-size: 8.5pt; color: #555; margin-bottom: 14px;
    }
    .doc-nr { font-weight: bold; color: #222; }

    .doc-title {
      text-align: center; font-size: 15pt; font-weight: bold;
      letter-spacing: 1.5px; margin-bottom: 18px; color: #111;
      text-transform: uppercase;
    }

    .attestation-text {
      font-size: 10.5pt; color: #222; line-height: 1.7;
      margin-bottom: 16px; text-align: justify;
    }
    .attestation-text strong { color: #111; }

    .section-label {
      font-size: 10pt; font-weight: bold; color: #1e293b;
      margin-top: 16px; margin-bottom: 6px;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 3px;
    }

    ul.activity-list {
      list-style: none; padding: 0; margin: 0 0 10px 0;
    }
    ul.activity-list li {
      font-size: 9.5pt; color: #334155; line-height: 1.5;
      padding: 3px 0 3px 14px; position: relative;
    }
    ul.activity-list li::before {
      content: "•";
      position: absolute; left: 0; color: #1566B9; font-weight: bold;
    }
    ul.activity-list li em {
      color: #15803d; font-style: normal; font-weight: 600;
    }

    .total-box {
      margin-top: 12px; padding: 8px 14px;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px;
      font-size: 10pt; color: #1e293b;
    }
    .total-box strong { color: #1566B9; font-size: 13pt; }

    .empty-note {
      font-size: 9pt; color: #94a3b8; font-style: italic; padding: 4px 0;
    }

    .sig-block {
      margin-top: 36px; display: flex; justify-content: flex-end;
    }
    .sig-inner {
      width: 220px; text-align: center;
      border-top: 1px dashed #94a3b8; padding-top: 6px;
    }
    .sig-role { font-size: 8.5pt; font-weight: bold; color: #1e293b; }
    .sig-name { font-size: 8.5pt; color: #475569; margin-top: 2px; }
    .sig-line { font-size: 7pt; color: #94a3b8; margin-top: 28px; }

    .footer {
      margin-top: 30px; border-top: 0.5px solid #e2e8f0; padding-top: 6px;
      font-size: 7pt; color: #94a3b8; text-align: center; line-height: 1.3;
    }

    @page {
      size: A4 portrait;
      margin: 1cm;
    }

    .sig-block, .section-label, li {
      page-break-inside: avoid;
    }
  </style>
</head>
<body>

  <div class="org-title">
    ${pdfCopy.orgTitle}
  </div>

  <table class="header-table">
    <tr>
      <td class="col-left">
        B-dul. Decebal Nr. 107<br/>
        CRAIOVA 200440<br/>
        ${pdfCopy.country}
      </td>
      <td class="col-center">
        <img src="${logoSrc}" alt="OSACE Logo" />
      </td>
      <td class="col-right">
        Tel: +4-0773-365-903<br/>
        Fax: +4-0251-438-198<br/>
        contact@osace.ro<br/>
        www.osace.ro
      </td>
    </tr>
  </table>

  <hr class="header-divider-thick"/>
  <hr class="header-divider-thin"/>

  <div class="doc-meta">
    <div class="doc-nr">${pdfCopy.docNr}</div>
    <div>${pdfCopy.city}</div>
  </div>

  <div class="doc-title">${pdfCopy.docTitle}</div>

  <p class="attestation-text">
    ${pdfCopy.attestationHtml}
  </p>

  ${includeEvents && attendedEvents.length > 0 ? `
  <div class="section-label">${pdfCopy.eventsHeader}</div>
  <ul class="activity-list">
    ${eventsBullets}
  </ul>
  ` : ''}

  ${includeContributions && filteredContributions.length > 0 ? `
  <div class="section-label">${pdfCopy.contribHeader}</div>
  <ul class="activity-list">
    ${contribBullets}
  </ul>
  ` : ''}

  ${includeBadges && filteredBadges.length > 0 ? `
  <div class="section-label">${pdfCopy.badgesHeader}</div>
  <ul class="activity-list">
    ${badgeBullets}
  </ul>
  ` : ''}

  <div class="total-box">
    ${pdfCopy.totalLine}
  </div>

  ${includeSignature ? `
  <div class="sig-block">
    <div class="sig-inner">
      <div class="sig-role">${pdfCopy.sigRole}</div>
      <div class="sig-name">${escapeHtml(presidentName)}</div>
      <div class="sig-line">${pdfCopy.sigLine}</div>
    </div>
  </div>
  ` : ''}

  <div class="footer">
    ${pdfCopy.footerLine1}<br/>
    ${pdfCopy.footerLine2}
  </div>

</body>
</html>`;

      const { uri } = await Print.printToFileAsync({ html, base64: false });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: pdfCopy.dialogTitle,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert(t('profile.export.downloadedTitle'), t('profile.export.savedAt', { uri }));
      }
    } catch (err) {
      console.error('[DataExport] Eroare:', err);
      Alert.alert(t('common.error'), t('profile.export.pdfError'));
    } finally {
      setLoading(false);
    }
  };

  const s = createStyles(colors, isDark, insets, BLUE);

  const sectionsList = [
    {
      id: 'profile',
      icon: 'person-outline',
      title: t('profile.export.sections.profileTitle'),
      desc: t('profile.export.sections.profileDesc'),
      state: includeProfile,
      setter: setIncludeProfile,
    },
    {
      id: 'events',
      icon: 'calendar-outline',
      title: t('profile.export.sections.eventsTitle'),
      desc: t('profile.export.sections.eventsDesc'),
      state: includeEvents,
      setter: setIncludeEvents,
    },
    {
      id: 'contributions',
      icon: 'star-outline',
      title: t('profile.export.sections.contributionsTitle'),
      desc: t('profile.export.sections.contributionsDesc'),
      state: includeContributions,
      setter: setIncludeContributions,
    },
    {
      id: 'badges',
      icon: 'ribbon-outline',
      title: t('profile.export.sections.badgesTitle'),
      desc: t('profile.export.sections.badgesDesc'),
      state: includeBadges,
      setter: setIncludeBadges,
    },
    {
      id: 'signature',
      icon: 'shield-checkmark-outline',
      title: t('profile.export.sections.signatureTitle'),
      desc: t('profile.export.sections.signatureDesc'),
      state: includeSignature,
      setter: setIncludeSignature,
    },
  ];

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      {/* Hero */}
      <View style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="document-text" size={40} color={BLUE} />
        </View>
        <Text style={s.heroTitle}>{t('profile.export.heroTitle')}</Text>
        <Text style={s.heroSub}>
          {t('profile.export.heroSub')}
        </Text>
      </View>

      {/* Document Language Selector */}
      <View style={s.card}>
        <View style={s.cardHeader}>
          <View>
            <Text style={s.cardTitle}>{t('profile.export.docLanguageTitle')}</Text>
            <Text style={s.cardSub}>{t('profile.export.docLanguageSub')}</Text>
          </View>
        </View>

        <View style={s.divider} />

        <View style={s.langSegmentRow}>
          {[
            { code: 'ro', label: t('profile.export.docLangRo'), flag: '🇷🇴' },
            { code: 'en', label: t('profile.export.docLangEn'), flag: '🇬🇧' },
          ].map((opt) => {
            const active = pdfLang === opt.code;
            return (
              <TouchableOpacity
                key={opt.code}
                activeOpacity={0.8}
                onPress={() => setPdfLang(opt.code)}
                style={[
                  s.langPill,
                  active && { backgroundColor: BLUE, borderColor: BLUE },
                ]}
              >
                <Text style={s.langFlag}>{opt.flag}</Text>
                <Text style={[s.langPillText, active && { color: '#FFFFFF' }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Perioadă Raport (An Universitar) */}
      <View style={s.card}>
        <View style={s.cardHeader}>
          <View>
            <Text style={s.cardTitle}>{t('profile.export.periodTitle')}</Text>
            <Text style={s.cardSub}>{t('profile.export.periodSub')}</Text>
          </View>
        </View>

        <View style={s.divider} />

        <DropdownPicker
          options={[
            ...availableYears.map((y) => ({
              label: t('profile.export.academicYearOption', { label: y.label }),
              value: y.startYear,
            })),
            { label: t('profile.export.allPeriodOption'), value: 'all' },
          ]}
          selectedValue={selectedYear}
          onValueChange={setSelectedYear}
          placeholder={t('profile.export.selectPeriodPlaceholder')}
        />

        <Text style={s.periodHintText}>
          {selectedYear === 'all'
            ? t('profile.export.periodHintAll')
            : t('profile.export.periodHintYear', { start: Number(selectedYear), end: Number(selectedYear) + 1 })}
        </Text>
      </View>

      {/* Submeniu de Personalizare */}
      <View style={s.card}>
        <View style={s.cardHeader}>
          <View>
            <Text style={s.cardTitle}>{t('profile.export.sectionsTitle')}</Text>
            <Text style={s.cardSub}>{t('profile.export.sectionsSelectedCount', { count: selectedCount })}</Text>
          </View>
          <View style={s.quickActions}>
            <TouchableOpacity onPress={() => toggleAll(true)} style={s.quickBtn}>
              <Text style={s.quickBtnText}>{t('common.all')}</Text>
            </TouchableOpacity>
            <Text style={{ color: colors.textSecondary, opacity: 0.4 }}>|</Text>
            <TouchableOpacity onPress={() => toggleAll(false)} style={s.quickBtn}>
              <Text style={s.quickBtnText}>{t('common.none')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={s.divider} />

        {sectionsList.map((item) => (
          <TouchableOpacity
            key={item.id}
            activeOpacity={0.8}
            onPress={() => item.setter(!item.state)}
            style={[s.toggleRow, item.state && s.toggleRowActive]}
          >
            <View style={[s.toggleIconBox, item.state && { backgroundColor: BLUE + '20' }]}>
              <Ionicons name={item.icon} size={20} color={item.state ? BLUE : colors.textSecondary} />
            </View>

            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[s.toggleTitle, item.state && { color: colors.textPrimary }]}>{item.title}</Text>
              <Text style={s.toggleDesc}>{item.desc}</Text>
            </View>

            <Switch
              value={item.state}
              onValueChange={item.setter}
              trackColor={{ false: isDark ? '#333' : '#e2e8f0', true: BLUE + '70' }}
              thumbColor={item.state ? BLUE : isDark ? '#888' : '#f4f3f4'}
            />
          </TouchableOpacity>
        ))}
      </View>

      {/* GDPR notice */}
      <View style={s.gdprCard}>
        <Ionicons name="lock-closed-outline" size={20} color="#f39c12" />
        <Text style={s.gdprText}>
          {t('profile.export.gdprNotice')}
        </Text>
      </View>

      {/* Generate button */}
      <TouchableOpacity
        style={[
          s.btn,
          { backgroundColor: BLUE, shadowColor: BLUE },
          (loading || selectedCount === 0) && { opacity: 0.6 },
        ]}
        onPress={generatePDF}
        disabled={loading || selectedCount === 0}
      >
        {loading ? (
          <>
            <ActivityIndicator color="white" />
            <Text style={s.btnText}>{t('profile.export.generatingBtn')}</Text>
          </>
        ) : (
          <>
            <Ionicons name="download-outline" size={22} color="white" />
            <Text style={s.btnText}>{t('profile.export.downloadBtn')}</Text>
          </>
        )}
      </TouchableOpacity>

      <Text style={s.legalNote}>
        {t('profile.export.legalNoteLine1')}{'\n'}
        {t('profile.export.legalNoteLine2')}
      </Text>
    </ScrollView>
  );
}

const createStyles = (colors, isDark, insets, BLUE) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: insets.bottom + 40 },
  hero: { alignItems: 'center', paddingVertical: 20, gap: 10 },
  heroIcon: {
    width: 80, height: 80, borderRadius: 24,
    backgroundColor: BLUE + '15', justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: BLUE + '30',
  },
  heroTitle: { fontSize: 22, fontWeight: '900', color: colors.textPrimary, textAlign: 'center' },
  heroSub: { fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 20, paddingHorizontal: 12 },
  card: {
    backgroundColor: colors.card, borderRadius: 20, padding: 18,
    marginBottom: 16,
    borderWidth: isDark ? 1 : 0, borderColor: 'rgba(255,255,255,0.07)',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: isDark ? 0.2 : 0.06, shadowRadius: 10, elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  cardSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  quickActions: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10,
  },
  quickBtn: { paddingHorizontal: 4 },
  quickBtnText: { fontSize: 11.5, fontWeight: '700', color: BLUE },
  divider: {
    height: 1, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    marginVertical: 14,
  },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 8,
    borderRadius: 14, marginBottom: 4,
  },
  toggleRowActive: {
    backgroundColor: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.015)',
  },
  toggleIconBox: {
    width: 38, height: 38, borderRadius: 11,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
    justifyContent: 'center', alignItems: 'center',
    marginRight: 12,
  },
  toggleTitle: { fontSize: 13.5, fontWeight: '700', color: colors.textSecondary, marginBottom: 2 },
  toggleDesc: { fontSize: 11, color: colors.textSecondary, lineHeight: 15 },
  gdprCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    backgroundColor: isDark ? 'rgba(243,156,18,0.12)' : '#FEF9E7',
    borderRadius: 14, padding: 14, marginBottom: 20,
    borderWidth: 1, borderColor: 'rgba(243,156,18,0.3)',
  },
  gdprText: { flex: 1, fontSize: 12.5, color: isDark ? '#f0c070' : '#7D5C00', lineHeight: 18 },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 10, height: 56, borderRadius: 18,
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6,
    marginBottom: 18,
  },
  btnText: { color: 'white', fontSize: 15, fontWeight: '800' },
  legalNote: { fontSize: 11, color: colors.textSecondary, textAlign: 'center', lineHeight: 16 },
  periodHintText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 10,
    fontWeight: '600',
  },
  langSegmentRow: {
    flexDirection: 'row',
    gap: 10,
  },
  langPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0',
  },
  langFlag: {
    fontSize: 16,
  },
  langPillText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});
