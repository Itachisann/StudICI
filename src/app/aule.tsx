import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
  RefreshControl
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchAllCourseData,
  getWarmCourseStartupSnapshot,
  subscribeToDegreeChanges,
  Tab,
  ScheduleData,
} from '../utils/scraper';
import {
  resolveClassroom,
  ResolvedClassroom,
  getCanonicalRoomKey,
  normalizeDisplayName,
  formatSapienzaAddress,
  SAPIENZA_BUILDINGS,
} from '../utils/classroomLocations';
import {
  getCachedManualEvents,
  getManualEvents,
  subscribeToManualEventsChanges,
  ManualClassEvent,
} from '../utils/manualEvents';
import { subscribeToLiveSync } from '../utils/cloudSync';
import { cleanSubjectText } from '../utils/aiParser';
import {
  AcademicCalendarData,
  fetchAcademicCalendar,
  formatLectureCycleBannerText,
  getAcademicPeriodStatus,
  getCachedAcademicCalendarSync,
  getCurrentLectureCycle,
} from '../utils/academicCalendar';
import { AcademicCalendarModal } from '../components/AcademicCalendarModal';
import { ClassroomModal } from '../components/ClassroomModal';
import { YearChannelSelector } from '../components/YearChannelSelector';
import { DynamicThemedBackground } from '../components/DynamicThemedBackground';
import { useTheme } from '@/context/ThemeContext';
import { CARD_RADIUS, UNIFORM_SCREEN_BG, MAX_CONTENT_WIDTH } from '@/constants/theme';

const SAPIENZA_RED = '#822433';

interface RoomEntry {
  rawRoom: string;
  resolved: ResolvedClassroom;
  subjects: string[];
}

const WEEKDAY_META: { canon: string; label: string }[] = [
  { canon: 'lunedi', label: 'Lunedì' },
  { canon: 'martedi', label: 'Martedì' },
  { canon: 'mercoledi', label: 'Mercoledì' },
  { canon: 'giovedi', label: 'Giovedì' },
  { canon: 'venerdi', label: 'Venerdì' },
  { canon: 'sabato', label: 'Sabato' },
  { canon: 'domenica', label: 'Domenica' },
];

function extractDayTagFromRoomName(
  displayName: string
): { dayIndex: number; dayLabel: string; cleanName: string } | null {
  if (!displayName) return null;
  const match = displayName.match(/\s*\(([^)]+)\)\s*$/);
  if (!match) return null;
  const insideNorm = match[1]
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const dayIndex = WEEKDAY_META.findIndex(
    (d) => insideNorm === d.canon || insideNorm.includes(d.canon)
  );
  if (dayIndex === -1) return null;
  const cleanName = displayName.slice(0, match.index).trim() || displayName;
  return {
    dayIndex,
    dayLabel: WEEKDAY_META[dayIndex].label,
    cleanName,
  };
}

function extractRoomEntries(
  data: ScheduleData,
  manualEvents: ManualClassEvent[] = [],
  tabUrl?: string
): RoomEntry[] {
  const roomMap = new Map<string, { resolved: ResolvedClassroom; subjects: Set<string> }>();

  const contextHeader = [
    data.info?.faculty || '',
    data.info?.course || '',
    data.info?.semester || '',
    ...(data.alerts || [])
  ].join('\n');

  const dayNamesCanon = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];
  const dayNamesDisplay = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];

  // 1. Estrai da classrooms dichiarate (mappate da Gemini / intestazione con edificio e indirizzo)
  (data.classrooms || []).forEach(c => {
    const canon = getCanonicalRoomKey(c.aulaName);
    const dispName = normalizeDisplayName(c.aulaName);
    if (!canon || canon === 'aula' || dispName.toLowerCase() === 'aula') return;
    const fallbackRes = resolveClassroom(c.aulaName, contextHeader);
    const bCode = (c.building || fallbackRes.buildingCode || '').match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]?.toUpperCase();
    const bInfo = bCode ? SAPIENZA_BUILDINGS[bCode] : undefined;
    // La via ufficiale del foglio aule (SAPIENZA_BUILDINGS) ha sempre priorità rispetto al foglio singolo del corso
    const finalAddress = bInfo?.address || formatSapienzaAddress(c.address || fallbackRes.address, bCode);
    const res: ResolvedClassroom = {
      displayName: dispName,
      buildingName: c.building || bInfo?.name || fallbackRes.buildingName,
      buildingCode: bCode || fallbackRes.buildingCode,
      address: finalAddress,
      campus: bInfo?.campus || fallbackRes.campus,
      latitude: bInfo?.latitude || fallbackRes.latitude,
      longitude: bInfo?.longitude || fallbackRes.longitude,
    };
    if (!roomMap.has(canon)) {
      roomMap.set(canon, { resolved: res, subjects: new Set() });
    }
  });

  // 2. Estrai da tutte le lezioni dei giorni del corso ufficiale
  (data.days || []).forEach((day, dayIdx) => {
    const currentDayCanon = dayNamesCanon[dayIdx] || '';
    const currentDayDisplay = dayNamesDisplay[dayIdx] || '';

    day.forEach(cls => {
      if (cls.room) {
        const canon = getCanonicalRoomKey(cls.room);
        const dispName = normalizeDisplayName(cls.room);
        if (!canon || canon === 'aula' || dispName.toLowerCase() === 'aula') return;

        const fallbackRes = resolveClassroom(cls.room, contextHeader);
        const bCode = (cls.building || fallbackRes.buildingCode || '').match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]?.toUpperCase();
        const bInfo = bCode ? SAPIENZA_BUILDINGS[bCode] : undefined;
        const finalAddress = bInfo?.address || formatSapienzaAddress(cls.address || fallbackRes.address, bCode);

        // Verifica se per questa aula e questo giorno della settimana esiste una variante specifica (es. "15 (lunedi)")
        const escapedCanon = canon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        let targetKey = canon;
        let targetDispName = dispName;

        const daySpecificKey = currentDayCanon
          ? Array.from(roomMap.keys()).find(k => {
              if (k === canon) return false;
              const matchesBase = new RegExp(`^${escapedCanon}\\s*\\(`, 'i').test(k);
              return matchesBase && k.includes(currentDayCanon);
            })
          : undefined;

        if (daySpecificKey) {
          targetKey = daySpecificKey;
          targetDispName = roomMap.get(daySpecificKey)!.resolved.displayName;
        } else if (roomMap.has(canon)) {
          const existing = roomMap.get(canon)!;
          const existingBCode = (existing.resolved.buildingCode || existing.resolved.buildingName || '')
            .match(/RM\d{3}/i)?.[0]
            ?.toUpperCase();
          // Se la lezione si svolge in un edificio fisicamente diverso da quello dell'aula standard
          if (existingBCode && bCode && existingBCode !== bCode) {
            if (existing.subjects.size === 0) {
              // L'entry esistente era solo un placeholder dall'intestazione/fallback senza lezioni:
              // sovrascrivilo con l'edificio reale della lezione invece di creare duplicati "(lunedì)"
              existing.resolved = {
                displayName: dispName,
                buildingName: cls.building || bInfo?.name || fallbackRes.buildingName,
                buildingCode: bCode,
                address: finalAddress,
                campus: bInfo?.campus || fallbackRes.campus,
                latitude: bInfo?.latitude || fallbackRes.latitude,
                longitude: bInfo?.longitude || fallbackRes.longitude,
              };
            } else {
              const matchingBuildingKey = Array.from(roomMap.keys()).find(k => {
                if (!new RegExp(`^${escapedCanon}\\b`, 'i').test(k)) return false;
                const entryBCode = (roomMap.get(k)?.resolved.buildingCode || roomMap.get(k)?.resolved.buildingName || '')
                  .match(/RM\d{3}/i)?.[0]
                  ?.toUpperCase();
                return entryBCode === bCode;
              });

              if (matchingBuildingKey) {
                targetKey = matchingBuildingKey;
                targetDispName = roomMap.get(matchingBuildingKey)!.resolved.displayName;
              } else if (currentDayCanon) {
                targetKey = `${canon} (${currentDayCanon})`;
                targetDispName = `${dispName} (${currentDayDisplay})`;
              }
            }
          }
        }

        const res: ResolvedClassroom = {
          displayName: targetDispName,
          buildingName: cls.building || bInfo?.name || fallbackRes.buildingName,
          buildingCode: bCode || fallbackRes.buildingCode,
          address: finalAddress,
          campus: bInfo?.campus || fallbackRes.campus,
          latitude: bInfo?.latitude || fallbackRes.latitude,
          longitude: bInfo?.longitude || fallbackRes.longitude,
        };

        if (!roomMap.has(targetKey)) {
          roomMap.set(targetKey, { resolved: res, subjects: new Set() });
        } else {
          const existing = roomMap.get(targetKey)!;
          const existingBCode = (existing.resolved.buildingCode || existing.resolved.buildingName || '')
            .match(/RM\d{3}/i)?.[0]
            ?.toUpperCase();
          const sameBuilding = !existingBCode || !bCode || existingBCode === bCode;

          if (cls.building && (!existing.resolved.buildingName || existing.resolved.buildingName === 'Edificio Sapienza')) {
            existing.resolved.buildingName = cls.building;
          }
          if (bCode && !existing.resolved.buildingCode) {
            existing.resolved.buildingCode = bCode;
          }
          if (bInfo) {
            if (!existing.resolved.latitude || !existing.resolved.longitude) {
              existing.resolved.latitude = bInfo.latitude;
              existing.resolved.longitude = bInfo.longitude;
            }
            if (!existing.resolved.address) {
              existing.resolved.address = bInfo.address;
            }
          }
          // Aggiorna l'indirizzo solo se mancante oppure se appartiene allo stesso edificio (es. rifinitura civico Scarpa 14 -> 16)
          if (finalAddress && (!existing.resolved.address || (sameBuilding && existing.resolved.address.includes('Scarpa 14') && finalAddress.includes('Scarpa 16')))) {
            existing.resolved.address = formatSapienzaAddress(finalAddress, existing.resolved.buildingCode);
          }
        }

        if (cls.subject) {
          const cleanedSub = cleanSubjectText(cls.subject);
          if (cleanedSub) {
            roomMap.get(targetKey)!.subjects.add(cleanedSub);
          }
        }
      }
    });
  });

  // 3. Estrai da lezioni manuali dell'utente (aule custom aggiunte dinamicamente e sincronizzate)
  manualEvents.forEach(evt => {
    if (evt.room && (!evt.tabUrl || !tabUrl || evt.tabUrl === tabUrl)) {
      const canon = getCanonicalRoomKey(evt.room);
      const dispName = normalizeDisplayName(evt.room);
      if (!canon || canon === 'aula' || dispName.toLowerCase() === 'aula') return;
      const fallbackRes = resolveClassroom(evt.room, contextHeader);
      const bCode = (fallbackRes.buildingCode || '').match(/RM\d{3}/i)?.[0]?.toUpperCase();
      const bInfo = bCode ? SAPIENZA_BUILDINGS[bCode] : undefined;
      const finalAddress = formatSapienzaAddress(fallbackRes.address, bCode);
      const res: ResolvedClassroom = {
        displayName: dispName,
        buildingName: fallbackRes.buildingName,
        buildingCode: bCode || fallbackRes.buildingCode,
        address: finalAddress,
        campus: bInfo?.campus || fallbackRes.campus,
        latitude: bInfo?.latitude || fallbackRes.latitude,
        longitude: bInfo?.longitude || fallbackRes.longitude,
      };
      if (!roomMap.has(canon)) {
        roomMap.set(canon, { resolved: res, subjects: new Set() });
      } else {
        const existing = roomMap.get(canon)!;
        if (fallbackRes.buildingName && (!existing.resolved.buildingName || existing.resolved.buildingName === 'Edificio Sapienza')) {
          existing.resolved.buildingName = fallbackRes.buildingName;
        }
        if (finalAddress && !existing.resolved.address) {
          existing.resolved.address = finalAddress;
        }
      }
      if (evt.subject) {
        roomMap.get(canon)!.subjects.add(evt.subject.toUpperCase());
      }
    }
  });

  const allEntries = Array.from(roomMap.values()).map(item => ({
    rawRoom: item.resolved.displayName,
    resolved: item.resolved,
    subjects: Array.from(item.subjects),
  }));

  // Se il canale ha almeno un'aula con lezioni effettive, escludi eventuali aule fantasma
  // prive di lezioni (es. residui di header/fallback non usati in questo canale)
  const hasRoomsWithLessons = allEntries.some(entry => entry.subjects.length > 0);
  return hasRoomsWithLessons
    ? allEntries.filter(entry => entry.subjects.length > 0)
    : allEntries;
}

export default function AuleScreen() {
  const { theme } = useTheme();
  const [initialCourseSeed] = useState(() => getWarmCourseStartupSnapshot());
  const [initialManuals] = useState<ManualClassEvent[]>(
    () => getCachedManualEvents(initialCourseSeed?.degreeUrl) ?? [],
  );
  const [loading, setLoading] = useState(() => !initialCourseSeed);
  const [refreshing, setRefreshing] = useState(false);
  const [degreeUrl, setDegreeUrl] = useState<string | null>(
    () => initialCourseSeed?.degreeUrl ?? null,
  );
  const [tabs, setTabs] = useState<Tab[]>(() => initialCourseSeed?.tabs ?? []);
  const [selectedTab, setSelectedTab] = useState<Tab | null>(
    () => initialCourseSeed?.selectedTab ?? null,
  );
  const [schedulesMap, setSchedulesMap] = useState<Record<string, ScheduleData>>(
    () => initialCourseSeed?.schedules ?? {},
  );
  const [manualEvents, setManualEvents] = useState<ManualClassEvent[]>(
    () => initialManuals,
  );
  const [roomEntries, setRoomEntries] = useState<RoomEntry[]>(() =>
    initialCourseSeed?.selectedSchedule
      ? extractRoomEntries(
          initialCourseSeed.selectedSchedule,
          initialManuals,
          initialCourseSeed.selectedTab.url,
        )
      : [],
  );
  const [selectedRoomModal, setSelectedRoomModal] = useState<RoomEntry | null>(null);
  const [academicCalendar, setAcademicCalendar] =
    useState<AcademicCalendarData | null>(() => getCachedAcademicCalendarSync());
  const [academicCalendarModalVisible, setAcademicCalendarModalVisible] =
    useState(false);

  useEffect(() => {
    let active = true;
    fetchAcademicCalendar()
      .then((cal) => {
        if (active) setAcademicCalendar(cal);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const insets = useSafeAreaInsets();
  const degreeUrlRef = useRef<string | null>(initialCourseSeed?.degreeUrl ?? null);
  const selectedTabRef = useRef<Tab | null>(initialCourseSeed?.selectedTab ?? null);
  const tabsLengthRef = useRef<number>(initialCourseSeed?.tabs.length ?? 0);

  useEffect(() => {
    degreeUrlRef.current = degreeUrl;
  }, [degreeUrl]);

  useEffect(() => {
    selectedTabRef.current = selectedTab;
  }, [selectedTab]);

  useEffect(() => {
    tabsLengthRef.current = tabs.length;
  }, [tabs.length]);

  const manualEventsRef = useRef<ManualClassEvent[]>(initialManuals);
  useEffect(() => {
    manualEventsRef.current = manualEvents;
  }, [manualEvents]);

  const schedulesMapRef = useRef<Record<string, ScheduleData>>(
    initialCourseSeed?.schedules ?? {},
  );
  useEffect(() => {
    schedulesMapRef.current = schedulesMap;
  }, [schedulesMap]);

  const loadInFlightRef = useRef(false);

  const loadData = useCallback(async (force = false) => {
    if (!force && loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    try {
      const storagePairs = await AsyncStorage.multiGet(['selectedDegreeUrl', 'defaultTabUrl']);
      const storedUrl = storagePairs[0]?.[1] || null;
      const fallbackDefaultTab = storagePairs[1]?.[1] || null;
      const storedDefaultTab =
        (storedUrl ? await AsyncStorage.getItem(`defaultTabUrl_${storedUrl}`) : null) ||
        fallbackDefaultTab;

      if (!storedUrl) {
        degreeUrlRef.current = null;
        setDegreeUrl(null);
        setLoading(false);
        return;
      }

      const prevDegreeUrl = degreeUrlRef.current;
      if (prevDegreeUrl && storedUrl !== prevDegreeUrl) {
        setTabs([]);
        setSelectedTab(null);
        setSchedulesMap({});
        setManualEvents([]);
        setRoomEntries([]);
      }

      degreeUrlRef.current = storedUrl;
      setDegreeUrl(storedUrl);

      if (tabsLengthRef.current === 0 || force || (prevDegreeUrl && storedUrl !== prevDegreeUrl)) {
        setLoading(true);
      }

      // Usa la cache condivisa di tutti i canali scaricati e carica le lezioni manuali
      const [courseData, fetchedManual] = await Promise.all([
        fetchAllCourseData(storedUrl, force),
        getManualEvents(storedUrl || undefined),
      ]);

      const { tabs: fetchedTabs, schedules } = courseData;
      const curSelected = selectedTabRef.current;
      const currentActive = curSelected && fetchedTabs.find(t => t.url === curSelected.url);
      const target =
        (storedDefaultTab ? fetchedTabs.find(t => t.url === storedDefaultTab) : undefined) ||
        currentActive ||
        fetchedTabs[0];

      // Fast-skip su ritorno tab se corso, canale, orario e lezioni manuali sono identici in RAM
      if (
        !force &&
        storedUrl === prevDegreeUrl &&
        target &&
        curSelected &&
        target.url === curSelected.url &&
        fetchedTabs.length === tabsLengthRef.current &&
        schedules[target.url] === schedulesMapRef.current[target.url] &&
        fetchedManual === manualEventsRef.current
      ) {
        setLoading(false);
        return;
      }

      setManualEvents(fetchedManual);

      if (fetchedTabs.length > 0 && target) {
        tabsLengthRef.current = fetchedTabs.length;
        setTabs(fetchedTabs);
        setSchedulesMap(schedules);

        selectedTabRef.current = target;
        setSelectedTab(target);
        if (schedules[target.url]) {
          setRoomEntries(extractRoomEntries(schedules[target.url], fetchedManual, target.url));
        }
      }
      setLoading(false);
    } catch (e) {
      console.error(e);
      setLoading(false);
    } finally {
      loadInFlightRef.current = false;
    }
  }, []);

  // Pre-idrata le aule dalla cache locale al mount iniziale (lazy: false, 0 byte di rete)
  // così il primo passaggio sulla tab "Aule" è già popolato e privo di spinner.
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData(false);
    }, 0);
    // Aggiornamento istantaneo di Aule al cambio corso o download nuovi dati
    const unsubDegree = subscribeToDegreeChanges(() => {
      void loadData(false);
    });
    return () => {
      clearTimeout(timer);
      unsubDegree();
    };
  }, [loadData]);

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  // Ascolta modifiche alle lezioni manuali (aggiunta o eliminazione lezione con nuova aula)
  useEffect(() => {
    const unsub = subscribeToManualEventsChanges(async () => {
      const storedUrl = await AsyncStorage.getItem('selectedDegreeUrl');
      const list = await getManualEvents(storedUrl || undefined);
      setManualEvents(list);
      const curTab = selectedTabRef.current;
      const curMap = schedulesMapRef.current;
      if (curTab && curMap[curTab.url]) {
        setRoomEntries(extractRoomEntries(curMap[curTab.url], list, curTab.url));
      }
    });
    return unsub;
  }, []);

  // Ascolta la sincronizzazione cloud live per aggiornare le aule su altri dispositivi (registrato una sola volta)
  useEffect(() => {
    const unsubSync = subscribeToLiveSync((_status, updated) => {
      if (updated) {
        AsyncStorage.getItem('selectedDegreeUrl').then(async (storedUrl) => {
          const list = await getManualEvents(storedUrl || undefined);
          setManualEvents(list);
          const curTab = selectedTabRef.current;
          const curMap = schedulesMapRef.current;
          if (curTab && curMap[curTab.url]) {
            setRoomEntries(extractRoomEntries(curMap[curTab.url], list, curTab.url));
          }
        }).catch(() => {});
      }
    });
    return unsubSync;
  }, []);

  const onRefresh = useCallback(async () => {
    if (!degreeUrl) return;
    setRefreshing(false);
    await loadData(true);
  }, [degreeUrl, loadData]);

  // Cambio canale: 100% istantaneo in locale, zero download, zero rete!
  const onSelectTab = (tab: Tab) => {
    setSelectedTab(tab);
    if (schedulesMap[tab.url]) {
      setRoomEntries(extractRoomEntries(schedulesMap[tab.url], manualEvents, tab.url));
    }
  };

  const currentScheduleSemester = (selectedTab && schedulesMap[selectedTab.url]?.info?.semester) || '';
  const academicStatus = useMemo(
    () => getAcademicPeriodStatus(academicCalendar, currentScheduleSemester),
    [academicCalendar, currentScheduleSemester],
  );
  const lectureCycleBannerText = useMemo(
    () => formatLectureCycleBannerText(getCurrentLectureCycle(academicCalendar)),
    [academicCalendar],
  );

  const { standardRooms, dayGroups } = useMemo(() => {
    const standard: RoomEntry[] = [];
    const byDay = new Map<number, { dayIndex: number; dayLabel: string; entries: { entry: RoomEntry; cleanTitle: string }[] }>();

    roomEntries.forEach((entry) => {
      const tag = extractDayTagFromRoomName(entry.resolved.displayName);
      if (!tag) {
        standard.push(entry);
      } else {
        let group = byDay.get(tag.dayIndex);
        if (!group) {
          group = { dayIndex: tag.dayIndex, dayLabel: tag.dayLabel, entries: [] };
          byDay.set(tag.dayIndex, group);
        }
        group.entries.push({ entry, cleanTitle: tag.cleanName });
      }
    });

    const sortedDayGroups = Array.from(byDay.values()).sort((a, b) => a.dayIndex - b.dayIndex);
    return { standardRooms: standard, dayGroups: sortedDayGroups };
  }, [roomEntries]);

  const renderRoomCard = (entry: RoomEntry, key: string, titleOverride?: string) => (
    <TouchableOpacity
      key={key}
      style={styles.card}
      activeOpacity={0.82}
      onPress={() => setSelectedRoomModal(entry)}
    >
      {/* Top Row: Squircle Icon + Aula & Edificio + Action Circle */}
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.iconSquircle,
            {
              backgroundColor: theme.cardTint,
              borderColor: theme.border,
            },
          ]}
        >
          <Ionicons name="school" size={20} color={theme.accent} />
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.roomName} numberOfLines={2}>
            {titleOverride || entry.resolved.displayName}
          </Text>
          {Boolean(entry.resolved.buildingName) && (
            <View style={styles.buildingRow}>
              <Ionicons
                name="business-outline"
                size={12}
                color="#8e8e93"
                style={styles.buildingIcon}
              />
              <Text style={styles.buildingName} numberOfLines={2}>
                {entry.resolved.buildingName}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.chevronPill}>
          <Ionicons name="chevron-forward" size={16} color="#a1a1aa" />
        </View>
      </View>

      {/* Address Row */}
      {Boolean(entry.resolved.address) && (
        <View style={styles.addressRow}>
          <Ionicons name="navigate" size={13} color={theme.accent} style={styles.addressIcon} />
          <Text style={styles.addressText} numberOfLines={2}>
            {entry.resolved.address}
          </Text>
        </View>
      )}

      {/* Rounded Capsule Subject Pills */}
      {entry.subjects.length > 0 && (
        <View style={styles.subjectsRow}>
          {entry.subjects.slice(0, 3).map((sub, sIdx) => (
            <View key={sIdx} style={styles.subBadge}>
              <Text style={styles.subBadgeText} numberOfLines={1}>
                {sub}
              </Text>
            </View>
          ))}
          {entry.subjects.length > 3 && (
            <View
              style={[
                styles.subBadgeMore,
                {
                  backgroundColor: theme.cardTint,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.subBadgeMoreText, { color: theme.accent }]}>
                +{entry.subjects.length - 3}
              </Text>
            </View>
          )}
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <DynamicThemedBackground />
      {/* ── Liquid Glass Header: Titolo "Aule" + Selezione Anni & Canali (fino ai canali) ── */}
      <View style={[styles.liquidGlassHeader, { paddingTop: insets.top > 0 ? insets.top + 6 : 14 }]}>
        <BlurView tint="dark" intensity={65} style={StyleSheet.absoluteFill} />
        <View style={styles.liquidGlassOverlay} />

        {/* Titolo iOS Large Title "Aule" */}
        <View style={styles.liquidGlassTitleRow}>
          <Text style={styles.liquidGlassTitle}>Aule</Text>
        </View>

        {/* Selezione Gerarchica Anni e Canali */}
        <YearChannelSelector
          tabs={tabs}
          selectedTab={selectedTab}
          onSelectTab={onSelectTab}
        />
      </View>

      {/* ── ScrollView Principale: Pull-to-refresh dall'alto dello schermo ── */}
      <ScrollView
        style={styles.mainScrollView}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 130 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing && !loading}
            onRefresh={onRefresh}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {/* ── Periodo Didattico / Stato Sessione Esami (toccabile per aprire il Calendario Accademico) ── */}
        {!academicStatus.isLecturesActiveToday && !academicStatus.activeLectureCycle ? (
          <View style={styles.centeredCardContainer}>
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => setAcademicCalendarModalVisible(true)}
              style={[
                styles.semesterCard,
                {
                  borderColor:
                    academicStatus.kind === 'exam_session'
                      ? 'rgba(245, 158, 11, 0.42)'
                      : academicStatus.isLongBreak
                        ? 'rgba(45, 212, 191, 0.42)'
                        : 'rgba(56, 189, 248, 0.38)',
                },
              ]}
            >
              <View
                style={[
                  styles.semesterIconBox,
                  {
                    backgroundColor:
                      academicStatus.kind === 'exam_session'
                        ? 'rgba(245, 158, 11, 0.2)'
                        : academicStatus.isLongBreak
                          ? 'rgba(45, 212, 191, 0.2)'
                          : 'rgba(56, 189, 248, 0.2)',
                  },
                ]}
              >
                <Ionicons
                  name={
                    academicStatus.kind === 'exam_session'
                      ? 'school'
                      : academicStatus.isLongBreak
                        ? 'sunny'
                        : 'pause-circle'
                  }
                  size={16}
                  color={
                    academicStatus.kind === 'exam_session'
                      ? '#f59e0b'
                      : academicStatus.isLongBreak
                        ? '#2dd4bf'
                        : '#38bdf8'
                  }
                />
              </View>
              <View style={styles.semesterContent}>
                <Text
                  style={[
                    styles.semesterTitle,
                    {
                      color:
                        academicStatus.kind === 'exam_session'
                          ? '#f59e0b'
                          : academicStatus.isLongBreak
                            ? '#2dd4bf'
                            : '#38bdf8',
                    },
                  ]}
                >
                  {academicStatus.title.toUpperCase()}
                  {academicStatus.dateRangeLabel ? ` · ${academicStatus.dateRangeLabel.toUpperCase()}` : ''}
                </Text>
                <Text style={styles.semesterValue} numberOfLines={2}>
                  {academicStatus.scheduleRelation === 'preview'
                    ? `Anteprima ${academicStatus.scheduleSemesterNumber ? `${academicStatus.scheduleSemesterNumber}° Semestre` : 'prossimo semestre'} · Lezioni dal ${academicStatus.scheduleStartDisplay}${academicStatus.scheduleStartsInDays ? ` (tra ${academicStatus.scheduleStartsInDays}g)` : ''}`
                    : academicStatus.scheduleRelation === 'archive'
                      ? `Lezioni concluse${academicStatus.nextPeriod ? ` · ${academicStatus.nextPeriod.label} dal ${academicStatus.nextPeriod.startDisplay}` : ''}`
                      : academicStatus.nextPeriod
                        ? `${academicStatus.nextPeriod.label} dal ${academicStatus.nextPeriod.startDisplay}`
                        : lectureCycleBannerText || 'Nessuna lezione attiva oggi'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={15} color="#71717a" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          </View>
        ) : lectureCycleBannerText ? (
          <View style={styles.centeredCardContainer}>
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => setAcademicCalendarModalVisible(true)}
              style={[styles.semesterCard, { borderColor: theme.border }]}
            >
              <View style={[styles.semesterIconBox, { backgroundColor: theme.primary }]}>
                <Ionicons name="calendar" size={16} color="#ffffff" />
              </View>
              <View style={styles.semesterContent}>
                <Text style={[styles.semesterTitle, { color: theme.accent }]}>CALENDARIO ACCADEMICO</Text>
                <Text style={styles.semesterValue} numberOfLines={1}>
                  {lectureCycleBannerText}
                </Text>
                {academicStatus.todayBreakNote ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                    <Ionicons
                      name={academicStatus.isLongBreak ? 'sunny' : 'pause-circle'}
                      size={12.5}
                      color={academicStatus.isLongBreak ? '#2dd4bf' : '#38bdf8'}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: academicStatus.isLongBreak ? '#2dd4bf' : '#38bdf8',
                        flexShrink: 1,
                      }}
                      numberOfLines={1}
                    >
                      {academicStatus.todayBreakNote}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={15} color="#71717a" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.loadingText}>Carico le aule...</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {roomEntries.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="business-outline" size={48} color="#3a3a3c" />
                <Text style={styles.emptyText}>Nessuna aula registrata per questo canale</Text>
              </View>
            ) : (
              <>
                {standardRooms.map((entry, idx) =>
                  renderRoomCard(entry, `std-${idx}-${entry.rawRoom}`)
                )}

                {dayGroups.map((group) => (
                  <View key={`day-group-${group.dayIndex}`} style={styles.daySectionBlock}>
                    <View style={styles.daySectionHeader}>
                      <Ionicons name="calendar-outline" size={13} color={theme.accent} />
                      <Text style={styles.daySectionTitle}>
                        SOLO {group.dayLabel.toUpperCase()}
                      </Text>
                    </View>
                    {group.entries.map(({ entry, cleanTitle }, idx) =>
                      renderRoomCard(
                        entry,
                        `day-${group.dayIndex}-${idx}-${entry.rawRoom}`,
                        cleanTitle
                      )
                    )}
                  </View>
                ))}
              </>
            )}
          </View>
        )}
      </ScrollView>

      {/* Modal Calendario Accademico */}
      <AcademicCalendarModal
        visible={academicCalendarModalVisible}
        onClose={() => setAcademicCalendarModalVisible(false)}
        calendar={academicCalendar}
        scheduleSemesterText={currentScheduleSemester}
        onCalendarUpdated={setAcademicCalendar}
      />

      {/* Modal Mappe */}
      <ClassroomModal
        visible={!!selectedRoomModal}
        classroom={selectedRoomModal?.resolved || null}
        subjects={selectedRoomModal?.subjects}
        onClose={() => setSelectedRoomModal(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: UNIFORM_SCREEN_BG,
  },
  mainScrollView: {
    flex: 1,
  },
  /* Liquid Glass Header */
  liquidGlassHeader: {
    overflow: 'hidden',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
    marginBottom: 8,
  },
  liquidGlassOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(24, 24, 26, 0.65)',
  },
  liquidGlassTitleRow: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 16,
  },
  liquidGlassTitle: {
    fontSize: 34,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0.35,
  },
  centeredCardContainer: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  semesterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1c1c1e',
    borderRadius: CARD_RADIUS.card,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(130, 36, 51, 0.4)',
    width: '100%',
  },
  semesterIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: SAPIENZA_RED,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  semesterContent: {
    flex: 1,
  },
  semesterTitle: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#e05666',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  semesterValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#ffffff',
    lineHeight: 16,
  },
  list: {
    flex: 1,
    paddingHorizontal: 16,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  daySectionBlock: {
    marginTop: 6,
  },
  daySectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
    marginBottom: 8,
    marginTop: 4,
  },
  daySectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#8e8e93',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  card: {
    backgroundColor: '#1c1c1e',
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    paddingVertical: 15,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
  },
  iconSquircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 13,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    paddingRight: 4,
    justifyContent: 'center',
  },
  roomName: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  buildingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: 2.5,
  },
  buildingIcon: {
    marginTop: 2.5,
  },
  buildingName: {
    flex: 1,
    flexShrink: 1,
    color: '#8e8e93',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
  },
  chevronPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    paddingLeft: 2,
  },
  addressIcon: {
    marginTop: 2.5,
  },
  addressText: {
    color: '#c4c4cc',
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '500',
    flex: 1,
    flexShrink: 1,
  },
  subjectsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 11,
  },
  subBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    maxWidth: '100%',
  },
  subBadgeText: {
    color: '#e4e4e7',
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  subBadgeMore: {
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subBadgeMoreText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  loadingText: {
    color: '#8e8e93',
    marginTop: 12,
    fontSize: 14,
  },
  emptyContainer: {
    alignItems: 'center',
    marginTop: 80,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  emptyText: {
    color: '#3a3a3c',
    fontSize: 15,
    marginTop: 12,
  },
});
