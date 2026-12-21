import { CardContextMenu } from "../components/CardContextMenu";
import {
  AnimatedStrikethroughText,
  useExcludedProgress,
} from "../components/ExcludedLessonVisuals";
import { SwipeActionsRow } from "../components/SwipeActionsRow";
import Reanimated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useFocusEffect } from "expo-router";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Animated,
  LayoutAnimation,
  LayoutChangeEvent,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { AcademicCalendarModal } from "../components/AcademicCalendarModal";
import { ClassroomModal } from "../components/ClassroomModal";
import { ManualEventModal } from "../components/ManualEventModal";
import { NativeActionButton } from "../components/NativeActionButton";
import { NativeSheetModal } from "../components/NativeSheetModal";
import { NoteEditModal } from "../components/NoteEditModal";
import { ContextNotesListModal } from "../components/ContextNotesListModal";
import { YearChannelSelector } from "../components/YearChannelSelector";
import { DynamicThemedBackground } from "../components/DynamicThemedBackground";
import { useTheme } from "@/context/ThemeContext";
import {
  CARD_RADIUS,
  UNIFORM_SCREEN_BG,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
  MAX_CONTENT_WIDTH,
} from "@/constants/theme";
import {
  AcademicCalendarData,
  fetchAcademicCalendar,
  formatLectureCycleBannerText,
  getAcademicPeriodStatus,
  getCachedAcademicCalendarSync,
  getCurrentLectureCycle,
} from "../utils/academicCalendar";
import { ACCENT_COLORS, getSubjectColor, getManualSubjectColor } from "../utils/subjectColors";
import {
  AttendanceRecord,
  generateAttendanceId,
  getAttendanceRecords,
  getCachedAttendanceRecords,
  getDateForDayIndex,
  toggleAttendance,
  toggleDayAttendance,
  subscribeToAttendanceChanges,
} from "../utils/attendance";
import {
  ManualClassEvent,
  getManualEvents,
  getCachedManualEvents,
  addManualEvent,
  updateManualEvent,
  deleteManualEvent,
  manualEventToClassEvent,
  isManualEventActiveOnDate,
  subscribeToManualEventsChanges,
} from "../utils/manualEvents";
import {
  areSameClassroom,
  formatSapienzaAddress,
  getCanonicalRoomKey,
  normalizeDisplayName,
  resolveClassroom,
  resolveSapienzaBuildingByCode,
  ResolvedClassroom,
} from "../utils/classroomLocations";
import { getCachedEngineeringClassroomsSync } from "../utils/sapienzaRoomsCatalog";
import {
  getICloudAutoSyncEnabled,
  syncWithICloudStorage,
  subscribeToLiveSync,
  notifyCourseConfigChanged,
} from "../utils/cloudSync";
import { triggerCalendarAutoSyncIfNeeded } from "../utils/appleCalendar";
import { invalidateViaggioStartupSnapshot } from "../utils/commuterOptimizer";
import { refreshCommuterAlarmsInBackground } from "../utils/alarmSync";
import {
  ExcludedLessonRecord,
  buildExcludedIdSet,
  getCachedExcludedLessons,
  getExcludedLessons,
  isLessonExcluded,
  subscribeToExcludedLessonsChanges,
  toggleExcludedLesson,
} from "../utils/excludedLessons";
import {
  ClassEvent,
  fetchAllCourseData,
  fetchScheduleData,
  getWarmCourseStartupSnapshot,
  ScheduleData,
  subscribeToDegreeChanges,
  Tab,
} from "../utils/scraper";
import {
  checkForAppUpdate,
  GITHUB_LATEST_RELEASE_URL,
  AppUpdateInfo,
} from "../utils/updateChecker";
import {
  AppNote,
  filterNotesForDay,
  filterNotesForLesson,
  getCachedNotes,
  getNotes,
  subscribeToNotesChanges,
  syncAppleRemindersWithNotes,
} from "../utils/notesStorage";

const SAPIENZA_RED = "#822433";
const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const isNativeComponentAvailable = Platform.OS === "ios" && !isExpoGo;

let _CallstackLiquidGlass: any = null;
if (isNativeComponentAvailable) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _CallstackLiquidGlass = require("@callstack/liquid-glass");
  } catch {
    _CallstackLiquidGlass = null;
  }
}
void _CallstackLiquidGlass;


const DAYS_FULL = [
  "LUNEDÌ",
  "MARTEDÌ",
  "MERCOLEDÌ",
  "GIOVEDÌ",
  "VENERDÌ",
  "SABATO",
  "DOMENICA",
];

const formatDisplayDateShort = (dateStr: string): string => {
  try {
    const [, m, d] = (dateStr || "").split("-").map(Number);
    if (!m || !d) return dateStr;
    const months = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
    return `${d} ${months[m - 1]}`;
  } catch {
    return dateStr;
  }
};
const WEEKDAYS_ORARI: {
  label: string;
  fullLabel: string;
  dayIdx: number;
  isWeekend?: boolean;
}[] = [
  { label: "LUN", fullLabel: "Lunedì", dayIdx: 0 },
  { label: "MAR", fullLabel: "Martedì", dayIdx: 1 },
  { label: "MER", fullLabel: "Mercoledì", dayIdx: 2 },
  { label: "GIO", fullLabel: "Giovedì", dayIdx: 3 },
  { label: "VEN", fullLabel: "Venerdì", dayIdx: 4 },
  { label: "SAB", fullLabel: "Sabato", dayIdx: 5, isWeekend: true },
  { label: "DOM", fullLabel: "Domenica", dayIdx: 6, isWeekend: true },
];
export { ACCENT_COLORS, getSubjectColor };

function AttendanceCheckmark() {
  const [scale] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        tension: 120,
        friction: 5,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, opacity]);

  return (
    <Animated.View
      style={[styles.presenceSymbolBox, { transform: [{ scale }], opacity }]}
    >
      <Ionicons name="checkmark-circle" size={17} color="#38bdf8" />
    </Animated.View>
  );
}

interface ScheduleClassCardProps {
  cls: ClassEvent;
  cardWidth: number;
  accentColor: string;
  isLive: boolean;
  isAttended: boolean;
  isExcluded: boolean;
  lectureNotes: AppNote[];
  theme: ReturnType<typeof useTheme>["theme"];
  onPressRoom: () => void;
  onAddNote: () => void;
  onOpenNotes: () => void;
}

function ScheduleClassCard({
  cls,
  cardWidth,
  accentColor,
  isLive,
  isAttended,
  isExcluded,
  lectureNotes,
  theme,
  onPressRoom,
  onAddNote,
  onOpenNotes,
}: ScheduleClassCardProps) {
  const excludedProgress = useExcludedProgress(
    isExcluded,
    isNativeComponentAvailable ? 80 : 0,
  );
  const normalBg = isLive ? "#1a221c" : "#1c1c1e";
  const normalBorder = isLive
    ? "rgba(52, 199, 89, 0.45)"
    : "rgba(255, 255, 255, 0.08)";

  const animatedCardStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      excludedProgress.value,
      [0, 1],
      [normalBg, "#141519"],
    ),
    borderColor: interpolateColor(
      excludedProgress.value,
      [0, 1],
      [normalBorder, "rgba(255, 255, 255, 0.055)"],
    ),
  }), [normalBg, normalBorder]);

  const animatedDimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(excludedProgress.value, [0, 1], [1, 0.55]),
  }));

  const animatedAccentStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      excludedProgress.value,
      [0, 1],
      [accentColor, "#52525b"],
    ),
    opacity: interpolate(excludedProgress.value, [0, 1], [1, 0.55]),
  }), [accentColor]);

  return (
    <Reanimated.View
      style={[styles.classCard, { width: cardWidth }, animatedCardStyle]}
    >
      {/* Colonna Orari a mo' di Calendario (Grande ed Evidente) */}
      <Reanimated.View style={[styles.timeColumn, animatedDimStyle]}>
        <Text style={styles.timeStartText}>{cls.startTime}</Text>
        <View style={styles.timeLineConnector}>
          <Reanimated.View style={[styles.timeLineBar, animatedAccentStyle]} />
          <View style={styles.durationBadge}>
            <Text style={styles.durationBadgeText}>{cls.duration}h</Text>
          </View>
          <Reanimated.View style={[styles.timeLineBar, animatedAccentStyle]} />
        </View>
        <Text style={styles.timeEndText}>{cls.endTime}</Text>
      </Reanimated.View>

      {/* Barra di Accento Verticale Colorata stile Calendario */}
      <Reanimated.View style={[styles.calendarAccentBar, animatedAccentStyle]} />

      {/* Dettagli Lezione */}
      <View style={styles.cardBody}>
        <View style={styles.cardTitleRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AnimatedStrikethroughText
              progress={excludedProgress}
              normalColor="#ffffff"
              excludedColor="#71717a"
              strikeColor="rgba(142, 142, 148, 0.88)"
              strikeThickness={2}
              numberOfLines={2}
              style={styles.subjectText}
            >
              {cls.subject?.toUpperCase() || ""}
            </AnimatedStrikethroughText>
            {cls.isManual && (
              <Reanimated.View
                style={[
                  {
                    marginTop: 4,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    alignSelf: "flex-start",
                  },
                  animatedDimStyle,
                ]}
              >
                <View style={styles.manualBadge}>
                  <Text style={styles.manualBadgeText}>Manuale</Text>
                </View>

                {/* Se la lezione manuale non ha un'aula, sposta il tasto rapido nota affianco al badge Manuale */}
                {!cls.room && lectureNotes.length === 0 && (
                  <TouchableOpacity
                    style={[
                      styles.lectureNoteCircleBadge,
                      {
                        backgroundColor: "rgba(255, 255, 255, 0.04)",
                        borderColor: "rgba(255, 255, 255, 0.08)",
                      },
                    ]}
                    onPress={onAddNote}
                    activeOpacity={0.7}
                    accessibilityLabel="Aggiungi nota per questa lezione"
                  >
                    <Ionicons name="document-text-outline" size={12} color="#94a3b8" />
                  </TouchableOpacity>
                )}

                {!cls.room && lectureNotes.length > 0 && (
                  <TouchableOpacity
                    style={[
                      styles.lectureNoteCircleBadge,
                      {
                        backgroundColor: theme.subtle,
                        borderColor: theme.border,
                      },
                    ]}
                    activeOpacity={0.7}
                    onPress={onOpenNotes}
                    accessibilityLabel={`${lectureNotes.length} note per questa lezione`}
                  >
                    <Ionicons
                      name={
                        lectureNotes.some((n) => n.reminderEnabled)
                          ? "notifications"
                          : "document-text"
                      }
                      size={12.5}
                      color={theme.accent}
                    />
                  </TouchableOpacity>
                )}
              </Reanimated.View>
            )}
          </View>
          <View style={styles.badgesCluster}>
            {/* Simbolo colorato distintivo della presenza */}
            {isAttended && <AttendanceCheckmark />}
            {isLive && !isExcluded && (
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>ORA</Text>
              </View>
            )}
          </View>
        </View>

        {/* Docente */}
        {cls.teacher ? (
          <Reanimated.View style={[styles.infoRow, animatedDimStyle]}>
            <Ionicons name="person-outline" size={13} color="#8e8e93" />
            <Text style={styles.teacherText} numberOfLines={1}>
              {cls.teacher}
            </Text>
          </Reanimated.View>
        ) : null}

        {/* Badge Aula e Tasto Rapido Nota (nascosto se lezione manuale senza aula: l'icona nota è già affianco a Manuale) */}
        {(cls.room || !cls.isManual) && (
          <Reanimated.View
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 6,
                marginTop: 3,
              },
              animatedDimStyle,
            ]}
          >
            {cls.room ? (
              <TouchableOpacity
                style={[
                  styles.roomBadge,
                  {
                    backgroundColor: theme.cardTint,
                    borderColor: theme.border,
                    borderWidth: 1,
                    marginTop: 0,
                  },
                ]}
                onPress={onPressRoom}
                activeOpacity={0.7}
              >
                <Ionicons name="navigate" size={11.5} color={theme.accent} />
                <Text
                  style={[styles.roomBadgeText, { color: theme.accent }]}
                  numberOfLines={1}
                >
                  {cls.room}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={11}
                  color={theme.accent}
                  style={{ marginLeft: 2, opacity: 0.8 }}
                />
              </TouchableOpacity>
            ) : null}

            {/* Icona circolare aggiungi nota (se non ci sono ancora note per questa lezione) */}
            {lectureNotes.length === 0 && (
              <TouchableOpacity
                style={[
                  styles.lectureNoteCircleBadge,
                  {
                    backgroundColor: "rgba(255, 255, 255, 0.04)",
                    borderColor: "rgba(255, 255, 255, 0.08)",
                  },
                ]}
                onPress={onAddNote}
                activeOpacity={0.7}
                accessibilityLabel="Aggiungi nota per questa lezione"
              >
                <Ionicons name="document-text-outline" size={12} color="#94a3b8" />
              </TouchableOpacity>
            )}

            {/* Cerchio color tema con icona nota se presenti note (senza scritta +1) */}
            {lectureNotes.length > 0 && (
              <TouchableOpacity
                style={[
                  styles.lectureNoteCircleBadge,
                  {
                    backgroundColor: theme.subtle,
                    borderColor: theme.border,
                  },
                ]}
                activeOpacity={0.7}
                onPress={onOpenNotes}
                accessibilityLabel={`${lectureNotes.length} note per questa lezione`}
              >
                <Ionicons
                  name={
                    lectureNotes.some((n) => n.reminderEnabled)
                      ? "notifications"
                      : "document-text"
                  }
                  size={12.5}
                  color={theme.accent}
                />
              </TouchableOpacity>
            )}
          </Reanimated.View>
        )}
      </View>
    </Reanimated.View>
  );
}

export default function ScheduleScreen() {
  const { theme } = useTheme();
  const [initialCourseSeed] = useState(() => getWarmCourseStartupSnapshot());
  const [loading, setLoading] = useState(() => !initialCourseSeed);
  const [schedule, setSchedule] = useState<ScheduleData | null>(
    () => initialCourseSeed?.selectedSchedule ?? null,
  );
  const scheduleRef = useRef<ScheduleData | null>(
    initialCourseSeed?.selectedSchedule ?? null,
  );
  useEffect(() => {
    scheduleRef.current = schedule;
  }, [schedule]);
  const [tabs, setTabs] = useState<Tab[]>(() => initialCourseSeed?.tabs ?? []);
  const [selectedTab, setSelectedTab] = useState<Tab | null>(
    () => initialCourseSeed?.selectedTab ?? null,
  );
  const selectedTabRef = useRef<Tab | null>(initialCourseSeed?.selectedTab ?? null);
  useEffect(() => {
    selectedTabRef.current = selectedTab;
  }, [selectedTab]);
  const tabsRef = useRef<Tab[]>(initialCourseSeed?.tabs ?? []);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  const [degreeUrl, setDegreeUrl] = useState<string | null>(
    () => initialCourseSeed?.degreeUrl ?? null,
  );
  const degreeUrlRef = useRef<string | null>(initialCourseSeed?.degreeUrl ?? null);
  useEffect(() => {
    degreeUrlRef.current = degreeUrl;
  }, [degreeUrl]);
  // Calcolo giorno corrente: 0=LUN, ..., 4=VEN, 5=SAB, 6=DOM
  const jsDay = new Date().getDay();
  const todayIdx = jsDay === 0 ? 6 : jsDay - 1;
  const [selectedDay, setSelectedDay] = useState(todayIdx);
  const activeDayRef = useRef(todayIdx);
  const { width: screenWidth } = useWindowDimensions();

  const horizontalPagerRef = useRef<ScrollView>(null);
  const initialPagerPositioned = useRef(false);

  // Animazione fluida a scorrimento dello slider dei giorni della settimana (Uniforme a Viaggi)
  const segmentLayouts = useRef<{ [key: number]: { x: number; width: number } }>({});
  const [sliderPillAnim] = useState(() => new Animated.Value(0));
  const [sliderWidthAnim] = useState(() => new Animated.Value(44));
  const [weekendPillAnim] = useState(() => new Animated.Value(todayIdx >= 5 ? 1 : 0));
  const [pagerScrollAnim] = useState(() => new Animated.Value(todayIdx * 390));
  const [sliderReady, setSliderReady] = useState(false);
  const initialSliderPositioned = useRef(false);

  const handleSegmentLayout = useCallback(
    (idx: number, e: LayoutChangeEvent) => {
      const { x, width } = e.nativeEvent.layout;
      segmentLayouts.current[idx] = { x, width };

      if (idx === activeDayRef.current) {
        sliderPillAnim.setValue(x);
        sliderWidthAnim.setValue(width);
        if (!initialSliderPositioned.current) {
          weekendPillAnim.setValue(idx >= 5 ? 1 : 0);
          initialSliderPositioned.current = true;
          setSliderReady(true);
        }
      }
    },
    [sliderPillAnim, sliderWidthAnim, weekendPillAnim],
  );

  const handlePagerScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = e.nativeEvent.contentOffset.x;
      if (screenWidth <= 0) return;
      pagerScrollAnim.setValue(offsetX);
      const progress = Math.max(0, Math.min(6, offsetX / screenWidth));
      const baseIdx = Math.floor(progress);
      const nextIdx = Math.min(baseIdx + 1, 6);
      const frac = progress - baseIdx;

      const baseLayout = segmentLayouts.current[baseIdx];
      const nextLayout = segmentLayouts.current[nextIdx];

      if (baseLayout && nextLayout) {
        const currentX = baseLayout.x + (nextLayout.x - baseLayout.x) * frac;
        const currentW = baseLayout.width + (nextLayout.width - baseLayout.width) * frac;
        sliderPillAnim.setValue(currentX);
        sliderWidthAnim.setValue(currentW);
      }

      // Transizione cromatica continua in live tra feriali e weekend
      const weekendFactor = Math.max(0, Math.min(1, (progress - 4.2) / 0.6));
      weekendPillAnim.setValue(weekendFactor);
    },
    [screenWidth, sliderPillAnim, sliderWidthAnim, weekendPillAnim, pagerScrollAnim],
  );

  const handleDayChange = useCallback(
    (newDay: number) => {
      if (activeDayRef.current === newDay) return;
      activeDayRef.current = newDay;
      setSelectedDay(newDay);

      if (screenWidth > 0) {
        horizontalPagerRef.current?.scrollTo({
          x: newDay * screenWidth,
          animated: true,
        });
      }
    },
    [screenWidth],
  );

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = e.nativeEvent.contentOffset.x;
      const pageIndex = Math.round(offsetX / screenWidth);
      if (pageIndex >= 0 && pageIndex < 7) {
        pagerScrollAnim.setValue(pageIndex * screenWidth);
        if (activeDayRef.current !== pageIndex) {
          activeDayRef.current = pageIndex;
          setSelectedDay(pageIndex);
        }
        weekendPillAnim.setValue(pageIndex >= 5 ? 1 : 0);
        const target = segmentLayouts.current[pageIndex];
        if (target) {
          sliderPillAnim.setValue(target.x);
          sliderWidthAnim.setValue(target.width);
        }
      }
    },
    [screenWidth, sliderPillAnim, sliderWidthAnim, weekendPillAnim, pagerScrollAnim],
  );

  const handleScrollAnimationEnd = useCallback(() => {
    const currentDay = activeDayRef.current;
    if (currentDay >= 0 && currentDay < 7) {
      pagerScrollAnim.setValue(currentDay * screenWidth);
      weekendPillAnim.setValue(currentDay >= 5 ? 1 : 0);
      const target = segmentLayouts.current[currentDay];
      if (target) {
        sliderPillAnim.setValue(target.x);
        sliderWidthAnim.setValue(target.width);
      }
    }
  }, [screenWidth, sliderPillAnim, sliderWidthAnim, weekendPillAnim, pagerScrollAnim]);

  useEffect(() => {
    if (!initialPagerPositioned.current && screenWidth > 0) {
      if (todayIdx > 0) {
        horizontalPagerRef.current?.scrollTo({
          x: todayIdx * screenWidth,
          animated: false,
        });
        pagerScrollAnim.setValue(todayIdx * screenWidth);
      }
      initialPagerPositioned.current = true;
    }
  }, [todayIdx, screenWidth, pagerScrollAnim]);

  const [schedulesMap, setSchedulesMap] = useState<
    Record<string, ScheduleData>
  >(() => initialCourseSeed?.schedules ?? {});
  const [alertsModalVisible, setAlertsModalVisible] = useState(false);
  const [academicCalendar, setAcademicCalendar] =
    useState<AcademicCalendarData | null>(() => getCachedAcademicCalendarSync());
  const [academicCalendarModalVisible, setAcademicCalendarModalVisible] =
    useState(false);
  const [selectedRoomModal, setSelectedRoomModal] =
    useState<ResolvedClassroom | null>(null);
  const [selectedRoomSubjects, setSelectedRoomSubjects] = useState<string[]>(
    [],
  );
  const [refreshing, setRefreshing] = useState(false);
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >(() => getCachedAttendanceRecords(initialCourseSeed?.degreeUrl) ?? []);
  const [excludedLessons, setExcludedLessons] = useState<
    ExcludedLessonRecord[]
  >(() => getCachedExcludedLessons(initialCourseSeed?.degreeUrl) ?? []);
  const excludedSet = useMemo(
    () => buildExcludedIdSet(excludedLessons),
    [excludedLessons],
  );
  const [manualEvents, setManualEvents] = useState<ManualClassEvent[]>(
    () => getCachedManualEvents(initialCourseSeed?.degreeUrl) ?? [],
  );
  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [editingManualEvent, setEditingManualEvent] = useState<ManualClassEvent | null>(null);
  const [swipeResetSignal, setSwipeResetSignal] = useState(0);

  const handleCardSwipeHorizontalActive = useCallback((active: boolean) => {
    horizontalPagerRef.current?.setNativeProps({ scrollEnabled: !active });
  }, []);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  // Gestione Note e Promemoria
  const [allNotes, setAllNotes] = useState<AppNote[]>(
    () => getCachedNotes() ?? [],
  );
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [editingNote, setEditingNote] = useState<AppNote | null>(null);
  const [initialNoteLesson, setInitialNoteLesson] = useState<{
    subject: string;
    room?: string;
    time?: string;
    teacher?: string;
    dayIndex?: number;
    dayName?: string;
    dateStr?: string;
  } | null>(null);
  const [initialNoteDay, setInitialNoteDay] = useState<{
    dayIndex: number;
    dateStr: string;
    dayName?: string;
  } | null>(null);

  // Modal Elenco Note di Contesto (Giorno o Lezione)
  const [contextNotesModalVisible, setContextNotesModalVisible] = useState(false);
  const [selectedContextNotes, setSelectedContextNotes] = useState<{
    title: string;
    subtitle?: string;
    subject?: string;
    room?: string;
    time?: string;
    dayName?: string;
    dateStr?: string;
    initialLesson?: {
      subject: string;
      room?: string;
      time?: string;
      teacher?: string;
      dayIndex?: number;
      dayName?: string;
      dateStr?: string;
    } | null;
    initialDay?: {
      dayIndex: number;
      dateStr: string;
      dayName?: string;
    } | null;
  } | null>(null);

  const activeContextNotesList = useMemo(() => {
    if (!selectedContextNotes) return [];
    if (selectedContextNotes.initialLesson) {
      const il = selectedContextNotes.initialLesson;
      return filterNotesForLesson(allNotes, il.subject, il.time, il.dateStr, il.dayIndex);
    }
    if (selectedContextNotes.initialDay) {
      const id = selectedContextNotes.initialDay;
      return filterNotesForDay(allNotes, id.dayIndex, id.dateStr);
    }
    return [];
  }, [allNotes, selectedContextNotes]);

  useEffect(() => {
    let isMounted = true;
    syncAppleRemindersWithNotes().then((list) => {
      if (isMounted) setAllNotes(list);
    });
    const unsub = subscribeToNotesChanges(() => {
      getNotes().then((list) => {
        if (isMounted) setAllNotes(list);
      });
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    checkForAppUpdate().then((info) => {
      if (info.hasUpdate) {
        setAppUpdate(info);
        if (info.isMajor) {
          const showBlocking = () => {
            Alert.alert(
              "Aggiornamento disponibile",
              `È disponibile la nuova versione v${info.latestVersion} di StudICI (installata: v${info.currentVersion}).\n\nPer continuare a utilizzare l'applicazione è necessario effettuare l'aggiornamento.`,
              [
                {
                  text: "Aggiorna",
                  style: "default",
                  onPress: () => {
                    Linking.openURL(info.ipaUrl || info.htmlUrl || GITHUB_LATEST_RELEASE_URL);
                    setTimeout(showBlocking, 1000);
                  },
                },
              ],
              { cancelable: false }
            );
          };
          showBlocking();
        } else {
          Alert.alert(
            "Aggiornamento disponibile",
            `È disponibile la nuova versione v${info.latestVersion} di StudICI (installata: v${info.currentVersion}).\n\nVuoi aggiornare ora con le ultime correzioni e miglioramenti?`,
            [
              { text: "Più tardi", style: "cancel" },
              {
                text: "Aggiorna",
                style: "default",
                onPress: () => {
                  Linking.openURL(info.htmlUrl || GITHUB_LATEST_RELEASE_URL);
                },
              },
            ]
          );
        }
      }
    });
  }, []);

  const insets = useSafeAreaInsets();
  const cardWidth = Math.min(Math.max(screenWidth - 32, 280), MAX_CONTENT_WIDTH - 32);

  const loadManualEvents = useCallback(async (courseUrlParam?: string | null) => {
    try {
      const storedUrl = courseUrlParam !== undefined ? courseUrlParam : await AsyncStorage.getItem("selectedDegreeUrl");
      const list = await getManualEvents(storedUrl || undefined);
      setManualEvents((prev) => {
        if (
          prev.length === list.length &&
          prev.every(
            (e, idx) =>
              e.id === list[idx]?.id &&
              e.updatedAt === list[idx]?.updatedAt &&
              e.subject === list[idx]?.subject &&
              e.teacher === list[idx]?.teacher &&
              e.room === list[idx]?.room &&
              e.building === list[idx]?.building &&
              e.address === list[idx]?.address &&
              e.dayIndex === list[idx]?.dayIndex &&
              e.startTime === list[idx]?.startTime &&
              e.endTime === list[idx]?.endTime &&
              e.startDate === list[idx]?.startDate &&
              e.repeatUntilDate === list[idx]?.repeatUntilDate &&
              e.repetitionType === list[idx]?.repetitionType
          )
        ) {
          return prev;
        }
        return list;
      });
    } catch {}
  }, []);

  const loadAttendance = useCallback(async (courseUrlParam?: string | null) => {
    try {
      const storedUrl = courseUrlParam !== undefined ? courseUrlParam : await AsyncStorage.getItem("selectedDegreeUrl");
      const records = await getAttendanceRecords(storedUrl || undefined);
      setAttendanceRecords(records);
    } catch {}
  }, []);

  const loadExcludedLessons = useCallback(async (courseUrlParam?: string | null) => {
    try {
      const storedUrl = courseUrlParam !== undefined ? courseUrlParam : await AsyncStorage.getItem("selectedDegreeUrl");
      const list = await getExcludedLessons(storedUrl || undefined);
      setExcludedLessons(list);
    } catch {}
  }, []);

  const lastFocusCloudSyncAtRef = useRef<number>(0);

  const loadData = useCallback(
    async (force = false) => {
      try {
        // Sincronizzazione cloud in background (throttled 30s sui cambi tab per non scaricare Firebase a ogni focus)
        const shouldCheckCloudOnFocus =
          force || Date.now() - lastFocusCloudSyncAtRef.current >= 30_000;
        if (shouldCheckCloudOnFocus) {
          lastFocusCloudSyncAtRef.current = Date.now();
          getICloudAutoSyncEnabled().then(async (icloudEnabled) => {
            if (icloudEnabled) {
              try {
                const syncRes = await syncWithICloudStorage(undefined, {
                  allowUnpairedPush: false,
                });
                if (syncRes.updated) {
                  const recs = await getAttendanceRecords();
                  setAttendanceRecords(recs);
                  loadManualEvents();
                  loadExcludedLessons();
                }
              } catch {}
            }
          }).catch(() => {});
        }

        const storagePairs = await AsyncStorage.multiGet([
          "selectedDegreeUrl",
          "defaultTabUrl",
        ]);
        const storedUrl = storagePairs[0]?.[1] || null;
        const fallbackDefaultTab = storagePairs[1]?.[1] || null;
        const storedDefaultTab =
          (storedUrl
            ? await AsyncStorage.getItem(`defaultTabUrl_${storedUrl}`)
            : null) || fallbackDefaultTab;

        if (!storedUrl) {
          setDegreeUrl(null);
          setLoading(false);
          return;
        }

        const prevDegree = degreeUrlRef.current;
        const degreeChanged = Boolean(prevDegree && storedUrl !== prevDegree);
        if (degreeChanged) {
          tabsRef.current = [];
          selectedTabRef.current = null;
          scheduleRef.current = null;
          setTabs([]);
          setSelectedTab(null);
          setSchedulesMap({});
          setSchedule(null);
        }

        degreeUrlRef.current = storedUrl;
        setDegreeUrl(storedUrl);
        loadManualEvents(storedUrl);
        loadAttendance(storedUrl);
        loadExcludedLessons(storedUrl);

        if (tabsRef.current.length === 0 || force || degreeChanged) {
          setLoading(true);
        }

        const { tabs: fetchedTabs, schedules: fetchedSchedules } =
          await fetchAllCourseData(storedUrl, force);

        if (fetchedTabs.length > 0) {
          const currentActive =
            selectedTabRef.current &&
            fetchedTabs.find((t) => t.url === selectedTabRef.current?.url);
          const target =
            (storedDefaultTab
              ? fetchedTabs.find((t) => t.url === storedDefaultTab)
              : undefined) ||
            currentActive ||
            fetchedTabs[0];

          const isSameActiveTabAndSchedule =
            !force &&
            !degreeChanged &&
            selectedTabRef.current?.url === target.url &&
            tabsRef.current.length === fetchedTabs.length &&
            scheduleRef.current === fetchedSchedules[target.url];

          if (!isSameActiveTabAndSchedule) {
            tabsRef.current = fetchedTabs;
            selectedTabRef.current = target;
            scheduleRef.current = fetchedSchedules[target.url] ?? null;
            setTabs(fetchedTabs);
            setSchedulesMap(fetchedSchedules);
            setSelectedTab(target);
            if (fetchedSchedules[target.url]) {
              setSchedule(fetchedSchedules[target.url]);
              AsyncStorage.getItem("selectedDegreeName")
                .then((degName) => {
                  triggerCalendarAutoSyncIfNeeded(
                    fetchedSchedules[target.url],
                    degName || "Corso di Laurea",
                    target.name,
                    theme.primary,
                  ).catch(() => {});
                })
                .catch(() => {});
            }
          }
        }
        setLoading(false);
      } catch (e) {
        console.error(e);
        setLoading(false);
      }
    },
    [loadManualEvents, loadAttendance, loadExcludedLessons, theme.primary],
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
      return () => {
        setSwipeResetSignal((n) => n + 1);
        horizontalPagerRef.current?.setNativeProps({ scrollEnabled: true });
      };
    }, [loadData]),
  );

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    const unsubSync = subscribeToLiveSync((_status, updated) => {
      if (updated) {
        loadDataRef.current(false);
      }
    });
    // Aggiornamento istantaneo di orari, canali e aule appena l'utente cambia corso o scarica nuovi dati in Impostazioni
    const unsubDegree = subscribeToDegreeChanges(() => {
      loadDataRef.current(false);
    });
    return () => {
      unsubSync();
      unsubDegree();
    };
  }, []);

  // Sincronizzazione istantanea in tempo reale tra tab per presenze, lezioni manuali e lezioni barrate
  useEffect(() => {
    const unsubAtt = subscribeToAttendanceChanges(() => {
      loadAttendance();
    });
    const unsubMan = subscribeToManualEventsChanges(() => {
      loadManualEvents();
    });
    const unsubExc = subscribeToExcludedLessonsChanges(() => {
      loadExcludedLessons();
    });
    return () => {
      unsubAtt();
      unsubMan();
      unsubExc();
    };
  }, [loadAttendance, loadManualEvents, loadExcludedLessons]);

  const handleToggleExcludeLesson = useCallback(
    async (cls: ClassEvent, dayIdx: number = selectedDay) => {
      try {
        const res = await toggleExcludedLesson(
          dayIdx,
          cls,
          degreeUrl || undefined,
          selectedTabRef.current?.url,
        );
        setExcludedLessons(res.records);
        invalidateViaggioStartupSnapshot();
        getICloudAutoSyncEnabled()
          .then((enabled) => {
            if (enabled) syncWithICloudStorage().catch(() => {});
          })
          .catch(() => {});
        refreshCommuterAlarmsInBackground(true).catch(() => {});
        if (schedule) {
          AsyncStorage.getItem("selectedDegreeName")
            .then((degName) => {
              triggerCalendarAutoSyncIfNeeded(
                schedule,
                degName || "Corso di Laurea",
                selectedTabRef.current?.name,
                theme.primary,
              ).catch(() => {});
            })
            .catch(() => {});
        }
      } catch (err) {
        console.error(err);
      }
    },
    [selectedDay, degreeUrl, schedule, theme.primary],
  );

  const handleClassLongPress = useCallback(
    async (cls: ClassEvent, dayIdx: number = selectedDay) => {
      try {
        const res = await toggleAttendance(
          dayIdx,
          DAYS_FULL[dayIdx],
          cls,
          degreeUrl || undefined,
        );
        setAttendanceRecords(res.records);
        getICloudAutoSyncEnabled().then((enabled) => {
          if (enabled) syncWithICloudStorage().catch(() => {});
        }).catch(() => {});
      } catch (err) {
        console.error(err);
      }
    },
    [selectedDay, degreeUrl],
  );

  const handleDayLongPress = useCallback(
    async (dayIdx: number) => {
      const scraped = schedule?.days[dayIdx] || [];
      const { dateStr } = getDateForDayIndex(dayIdx);
      const manualForDay = manualEvents
        .filter(
          (e) =>
            e.dayIndex === dayIdx &&
            (!e.tabUrl || e.tabUrl === selectedTab?.url) &&
            isManualEventActiveOnDate(e, dateStr),
        )
        .map(manualEventToClassEvent);
      const dayClasses = [...scraped, ...manualForDay].filter(
        (cls) => !isLessonExcluded(dayIdx, cls, excludedSet),
      );
      if (dayClasses.length === 0) return;
      try {
        const res = await toggleDayAttendance(
          dayIdx,
          DAYS_FULL[dayIdx],
          dayClasses,
          degreeUrl || undefined,
        );
        setAttendanceRecords(res.records);
        getICloudAutoSyncEnabled().then((enabled) => {
          if (enabled) syncWithICloudStorage().catch(() => {});
        }).catch(() => {});
      } catch (err) {
        console.error(err);
      }
    },
    [schedule, manualEvents, excludedSet, degreeUrl, selectedTab?.url],
  );

  const { attendedIdSet, attendedDateSet } = useMemo(() => {
    const idSet = new Set<string>();
    const dateSet = new Set<string>();
    for (const r of attendanceRecords) {
      idSet.add(r.id);
      dateSet.add(r.date);
    }
    return { attendedIdSet: idSet, attendedDateSet: dateSet };
  }, [attendanceRecords]);

  const lessonNotesBySubject = useMemo(() => {
    const map = new Map<string, AppNote[]>();
    for (const n of allNotes) {
      if (n.targetType !== "lesson" || !n.lessonSubject) continue;
      const key = n.lessonSubject.trim().toLowerCase();
      const list = map.get(key);
      if (list) list.push(n);
      else map.set(key, [n]);
    }
    return map;
  }, [allNotes]);

  const dayNotesByDayIdx = useMemo(() => {
    const out: Record<number, AppNote[]> = {};
    for (const w of WEEKDAYS_ORARI) {
      const currentWeekDate = getDateForDayIndex(w.dayIdx).dateStr;
      out[w.dayIdx] = filterNotesForDay(allNotes, w.dayIdx, currentWeekDate);
    }
    return out;
  }, [allNotes]);

  const checkIsAttended = useCallback(
    (cls: ClassEvent, dayIdx: number = selectedDay) => {
      const { dateStr } = getDateForDayIndex(dayIdx);
      const id = generateAttendanceId(dateStr, cls.subject, cls.startTime);
      return attendedIdSet.has(id);
    },
    [selectedDay, attendedIdSet],
  );

  const dayHasAttendance = useCallback(
    (dayIdx: number) => {
      const { dateStr } = getDateForDayIndex(dayIdx);
      return attendedDateSet.has(dateStr);
    },
    [attendedDateSet],
  );

  const onRefresh = useCallback(async () => {
    if (!degreeUrl) return;
    setRefreshing(true);
    await loadData(true);
    setRefreshing(false);
  }, [degreeUrl, loadData]);

  const selectTab = async (tab: Tab) => {
    setSelectedTab(tab);
    const nowTs = String(Date.now());
    const pairs: [string, string][] = [["defaultTabUrl", tab.url]];
    if (tab.name) {
      pairs.push(["defaultTabLabel", tab.name]);
    }
    if (degreeUrl) {
      pairs.push([`defaultTabUrl_${degreeUrl}`, tab.url]);
      pairs.push([`defaultTabUpdated_${degreeUrl}`, nowTs]);
      if (tab.name) {
        pairs.push([`defaultTabLabel_${degreeUrl}`, tab.name]);
      }
    }
    await AsyncStorage.multiSet(pairs).catch(() => {});
    notifyCourseConfigChanged();
    if (schedulesMap[tab.url]) {
      // Istantaneo da memoria: zero caricamento e zero rete!
      setSchedule(schedulesMap[tab.url]);
    } else {
      setLoading(true);
      const data = await fetchScheduleData(tab.url);
      setSchedule(data);
      setSchedulesMap((prev) => ({ ...prev, [tab.url]: data }));
      setLoading(false);
    }
  };

  const handleSaveManualEvent = async (
    data: Omit<ManualClassEvent, "id" | "createdAt" | "courseUrl">,
    id?: string,
  ) => {
    try {
      const dataWithTab = {
        ...data,
        tabUrl: data.tabUrl || selectedTab?.url,
        channelName: data.channelName || selectedTab?.name,
      };
      if (id) {
        const existing = manualEvents.find((e) => e.id === id);
        if (existing) {
          const updated: ManualClassEvent = {
            ...existing,
            ...dataWithTab,
          };
          await updateManualEvent(updated, degreeUrl || undefined);
        }
      } else {
        await addManualEvent(dataWithTab, degreeUrl || undefined);
      }
      await loadManualEvents();
      getICloudAutoSyncEnabled().then((enabled) => {
        if (enabled) syncWithICloudStorage().catch(() => {});
      }).catch(() => {});
      if (schedule) {
        AsyncStorage.getItem("selectedDegreeName").then((degName) => {
          triggerCalendarAutoSyncIfNeeded(
            schedule,
            degName || "Corso di Laurea",
            selectedTab?.name,
            theme.primary,
          ).catch(() => {});
        }).catch(() => {});
      }
    } catch (err) {
      console.error("Errore salvataggio lezione manuale:", err);
    }
  };

  const handleDeleteManualEvent = async (id: string) => {
    try {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setManualEvents((prev) => prev.filter((e) => e.id !== id));
      await deleteManualEvent(id, degreeUrl || undefined);
      getICloudAutoSyncEnabled().then((enabled) => {
        if (enabled) syncWithICloudStorage().catch(() => {});
      }).catch(() => {});
      if (schedule) {
        AsyncStorage.getItem("selectedDegreeName").then((degName) => {
          triggerCalendarAutoSyncIfNeeded(
            schedule,
            degName || "Corso di Laurea",
            selectedTab?.name,
            theme.primary,
          ).catch(() => {});
        }).catch(() => {});
      }
    } catch (err) {
      console.error("Errore eliminazione lezione manuale:", err);
    }
  };

  const availableClassrooms = useMemo<ResolvedClassroom[]>(() => {
    if (!schedule) return [];
    const roomMap = new Map<string, ResolvedClassroom>();
    const contextHeader = [
      schedule.info?.faculty || "",
      schedule.info?.course || "",
      schedule.info?.semester || "",
      ...(schedule.alerts || []),
    ].join("\n");

    // 1. Aule dichiarate nell'intestazione del foglio attivo (anno/canale selezionato)
    (schedule.classrooms || []).forEach((c) => {
      const canon = getCanonicalRoomKey(c.aulaName);
      const dispName = normalizeDisplayName(c.aulaName);
      if (!canon || canon === "aula" || dispName.toLowerCase() === "aula") return;
      const fallbackRes = resolveClassroom(c.aulaName, contextHeader);
      const bCode = (c.building || fallbackRes.buildingCode || "")
        .match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]
        ?.toUpperCase();
      const bInfo = bCode ? resolveSapienzaBuildingByCode(bCode) : null;
      // La via ufficiale del foglio aule ha sempre priorità rispetto al foglio singolo del corso
      const finalAddress =
        bInfo?.address || formatSapienzaAddress(c.address || fallbackRes.address, bCode);
      const existing = roomMap.get(canon);
      if (!existing || (!existing.address && finalAddress)) {
        roomMap.set(canon, {
          displayName: dispName,
          buildingName: bCode ? `Edificio ${bCode}` : c.building || fallbackRes.buildingName,
          buildingCode: bCode || fallbackRes.buildingCode,
          address: finalAddress,
          campus: bInfo?.campus || fallbackRes.campus,
          latitude: bInfo?.latitude || fallbackRes.latitude,
          longitude: bInfo?.longitude || fallbackRes.longitude,
        });
      }
    });

    // 2. Aule effettivamente presenti nelle lezioni del foglio attivo
    Object.values(schedule.days || {}).forEach((dayClasses) => {
      (dayClasses || []).forEach((cls) => {
        if (!cls.room) return;
        const canon = getCanonicalRoomKey(cls.room);
        const dispName = normalizeDisplayName(cls.room);
        if (!canon || canon === "aula" || dispName.toLowerCase() === "aula") return;
        if (roomMap.has(canon)) return;
        const fallbackRes = resolveClassroom(cls.room, contextHeader);
        const bCode = (cls.building || fallbackRes.buildingCode || "")
          .match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]
          ?.toUpperCase();
        const bInfo = bCode ? resolveSapienzaBuildingByCode(bCode) : null;
        const finalAddress =
          bInfo?.address || formatSapienzaAddress(cls.address || fallbackRes.address, bCode);
        roomMap.set(canon, {
          displayName: dispName,
          buildingName: bCode ? `Edificio ${bCode}` : cls.building || fallbackRes.buildingName,
          buildingCode: bCode || fallbackRes.buildingCode,
          address: finalAddress,
          campus: bInfo?.campus || fallbackRes.campus,
          latitude: bInfo?.latitude || fallbackRes.latitude,
          longitude: bInfo?.longitude || fallbackRes.longitude,
        });
      });
    });

    return Array.from(roomMap.values()).sort((a, b) =>
      a.displayName.localeCompare(b.displayName, "it", {
        numeric: true,
        sensitivity: "base",
      }),
    );
  }, [schedule]);

  const handleRoomClick = (cls: ClassEvent) => {
    if (!cls.room) return;
    if (cls.building && cls.address) {
      const bCode =
        cls.building.match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]?.toUpperCase() ||
        cls.building.replace(/^Edificio\s+/i, "");
      const bInfo = resolveSapienzaBuildingByCode(bCode, cls.building);
      setSelectedRoomModal({
        displayName: cls.room,
        buildingName: bInfo?.code ? `Edificio ${bInfo.code}` : cls.building,
        buildingCode: bInfo?.code || bCode,
        // La via ufficiale del foglio aule ha sempre priorità rispetto al foglio singolo del corso
        address: bInfo?.address || formatSapienzaAddress(cls.address, bInfo?.code || bCode),
        campus: bInfo?.campus,
        latitude: bInfo?.latitude,
        longitude: bInfo?.longitude,
      });
      setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
      return;
    }
    if (cls.isManual) {
      const targetRef = { displayName: cls.room, buildingCode: "" };
      const catalogRooms = getCachedEngineeringClassroomsSync();
      const matchedCourse = availableClassrooms.find((c) => areSameClassroom(c, targetRef));
      const matchedCatalog = catalogRooms.find((c) =>
        areSameClassroom(matchedCourse || targetRef, c),
      );
      if (matchedCatalog) {
        setSelectedRoomModal({
          ...matchedCatalog,
          displayName: cls.room,
        });
        setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
        return;
      }
      if (matchedCourse) {
        setSelectedRoomModal({
          ...matchedCourse,
          displayName: cls.room,
        });
        setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
        return;
      }
      const contextHeader = [
        schedule?.info.faculty,
        schedule?.info.course,
        schedule?.info.semester,
        ...(schedule?.alerts || []),
      ].join("\n");
      const resolved = resolveClassroom(cls.room, contextHeader);
      if (resolved.address || resolved.buildingCode) {
        setSelectedRoomModal({
          ...resolved,
          displayName: cls.room,
        });
        setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
        return;
      }
      setSelectedRoomModal({
        displayName: cls.room,
        buildingName: "",
        buildingCode: "",
        address: cls.address || "",
      });
      setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
      return;
    }
    const contextHeader = [
      schedule?.info.faculty,
      schedule?.info.course,
      schedule?.info.semester,
      ...(schedule?.alerts || []),
    ].join("\n");
    const res = resolveClassroom(cls.room, contextHeader);
    setSelectedRoomModal(res);
    setSelectedRoomSubjects(cls.subject ? [cls.subject.toUpperCase()] : []);
  };

  const classesByDay = useMemo(() => {
    const parseTimeMins = (t?: string): number => {
      if (!t) return 9999;
      const [h, m] = t.trim().split(":").map(Number);
      if (Number.isNaN(h)) return 9999;
      return h * 60 + (Number.isNaN(m) ? 0 : m);
    };
    const map: ClassEvent[][] = [];
    // Se lo schedule del corso sta ancora caricando, evita di mostrare le sole lezioni manuali in cima per 1 secondo
    if (!schedule && loading) {
      for (let dayIdx = 0; dayIdx < 7; dayIdx++) map[dayIdx] = [];
      return map;
    }
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const scraped = schedule?.days[dayIdx] || [];
      const { dateStr } = getDateForDayIndex(dayIdx);
      const manualForDay = manualEvents
        .filter(
          (e) =>
            e.dayIndex === dayIdx &&
            (!e.tabUrl || e.tabUrl === selectedTab?.url) &&
            isManualEventActiveOnDate(e, dateStr),
        )
        .map(manualEventToClassEvent);

      const combined = [...scraped, ...manualForDay];
      map[dayIdx] = combined.sort((a, b) => {
        const startDiff = parseTimeMins(a.startTime) - parseTimeMins(b.startTime);
        if (startDiff !== 0) return startDiff;
        const manualDiff = (a.isManual ? 1 : 0) - (b.isManual ? 1 : 0);
        if (manualDiff !== 0) return manualDiff;
        const endDiff = parseTimeMins(a.endTime) - parseTimeMins(b.endTime);
        if (endDiff !== 0) return endDiff;
        return (a.subject || "").localeCompare(b.subject || "", "it");
      });
    }
    return map;
  }, [schedule, loading, manualEvents, selectedTab?.url]);

  const officialUsedColors = useMemo(() => {
    const set = new Set<string>();
    if (schedule?.days) {
      schedule.days.flat().forEach((c) => {
        if (c.subject) {
          set.add(getSubjectColor(c.subject).toLowerCase());
        }
      });
    }
    return set;
  }, [schedule]);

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

  const academicStatus = useMemo(
    () => getAcademicPeriodStatus(academicCalendar, schedule?.info?.semester),
    [academicCalendar, schedule?.info?.semester],
  );
  const lectureCycleBannerText = useMemo(
    () => formatLectureCycleBannerText(getCurrentLectureCycle(academicCalendar)),
    [academicCalendar],
  );

  const isCurrentClass = useCallback(
    (cls: ClassEvent, dayIdx: number) => {
      if (!academicStatus.isLecturesActiveToday) return false;
      if (dayIdx !== todayIdx) return false;
      const now = new Date();
      const jsDayNow = now.getDay();
      const currentDayOfWeek = jsDayNow === 0 ? 6 : jsDayNow - 1;
      if (currentDayOfWeek !== todayIdx) return false;

      if (!cls.startTime || !cls.endTime) return false;
      const [startH, startM] = cls.startTime.split(":").map(Number);
      const [endH, endM] = cls.endTime.split(":").map(Number);
      if (isNaN(startH) || isNaN(endH)) return false;

      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const startMinutes = startH * 60 + (startM || 0);
      const endMinutes = endH * 60 + (endM || 0);

      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    },
    [todayIdx, academicStatus.isLecturesActiveToday],
  );

  const renderClassCard = (cls: ClassEvent, i: number, dayIdx: number) => {
    const accentColor = cls.isManual
      ? getManualSubjectColor(cls.subject, officialUsedColors)
      : getSubjectColor(cls.subject);
    const isLive = isCurrentClass(cls, dayIdx);
    const isAttended = checkIsAttended(cls, dayIdx);
    const isExcluded = isLessonExcluded(dayIdx, cls, excludedSet);
    const { dateStr } = getDateForDayIndex(dayIdx);
    const subjectBucket = lessonNotesBySubject.get(cls.subject.trim().toLowerCase());
    const lectureNotes = subjectBucket
      ? filterNotesForLesson(subjectBucket, cls.subject, cls.startTime, dateStr, dayIdx)
      : [];
    const cleanRoom = cls.room
      ? cls.room.trim().toLowerCase().startsWith("aula")
        ? cls.room.trim()
        : `Aula ${cls.room.trim()}`
      : undefined;

    const handleOpenLectureNotes = () => {
      setSelectedContextNotes({
        title: "Note della Lezione",
        subject: cls.subject,
        room: cleanRoom,
        time: `${cls.startTime} - ${cls.endTime}`,
        dayName: DAYS_FULL[dayIdx],
        dateStr,
        initialLesson: {
          subject: cls.subject,
          room: cls.room,
          time: `${cls.startTime} - ${cls.endTime}`,
          teacher: cls.teacher,
          dayIndex: dayIdx,
          dayName: DAYS_FULL[dayIdx],
          dateStr,
        },
        initialDay: null,
      });
      setContextNotesModalVisible(true);
    };

    const cardView = (
      <ScheduleClassCard
        cls={cls}
        cardWidth={cardWidth}
        accentColor={accentColor}
        isLive={isLive}
        isAttended={isAttended}
        isExcluded={isExcluded}
        lectureNotes={lectureNotes}
        theme={theme}
        onPressRoom={() => handleRoomClick(cls)}
        onAddNote={() => {
          setEditingNote(null);
          setInitialNoteLesson({
            subject: cls.subject,
            room: cls.room,
            time: `${cls.startTime} - ${cls.endTime}`,
            teacher: cls.teacher,
            dayIndex: dayIdx,
            dayName: DAYS_FULL[dayIdx],
            dateStr,
          });
          setInitialNoteDay(null);
          setNoteModalVisible(true);
        }}
        onOpenNotes={handleOpenLectureNotes}
      />
    );

    const isManualRow = Boolean(cls.isManual && cls.manualId);

    const cardElement = (
      <CardContextMenu
        key={
          cls.manualId
            ? `manual-${cls.manualId}`
            : `class-${dayIdx}-${cls.startTime}-${cls.endTime}-${cls.subject}-${i}`
        }
        title={cls.subject}
        isAttended={isAttended}
        isManual={isManualRow}
        isExcluded={isExcluded}
        isNativeAvailable={isNativeComponentAvailable}
        cornerRadius={CARD_RADIUS.card}
        style={[
          styles.cardMenuWrapper,
          { width: cardWidth, marginBottom: 0 },
        ]}
        onTogglePresence={() => handleClassLongPress(cls, dayIdx)}
        onToggleExclude={() => handleToggleExcludeLesson(cls, dayIdx)}
        onAddOrViewNote={() => {
          if (lectureNotes.length > 0) {
            handleOpenLectureNotes();
          } else {
            setEditingNote(null);
            setInitialNoteLesson({
              subject: cls.subject,
              room: cls.room,
              time: `${cls.startTime} - ${cls.endTime}`,
              teacher: cls.teacher,
              dayIndex: dayIdx,
              dayName: DAYS_FULL[dayIdx],
              dateStr,
            });
            setInitialNoteDay(null);
            setNoteModalVisible(true);
          }
        }}
        onEditManual={() => {
          if (cls.manualId) {
            const found = manualEvents.find((e) => e.id === cls.manualId);
            if (found) {
              setEditingManualEvent(found);
              setManualModalVisible(true);
            }
          }
        }}
        onDeleteManual={() => {
          if (cls.manualId) handleDeleteManualEvent(cls.manualId);
        }}
      >
        {cardView}
      </CardContextMenu>
    );

    const openMoreActions = () => {
      const presenceLabel = isAttended ? "Rimuovi presenza" : "Segna presenza";
      const excludeLabel = isExcluded ? "Ripristina lezione" : "Escludi lezione";
      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: cls.subject,
            options: [presenceLabel, excludeLabel, "Annulla"],
            cancelButtonIndex: 2,
            destructiveButtonIndex: isAttended ? 0 : undefined,
          },
          (buttonIndex) => {
            if (buttonIndex === 0) {
              handleClassLongPress(cls, dayIdx);
            } else if (buttonIndex === 1) {
              handleToggleExcludeLesson(cls, dayIdx);
            }
          },
        );
      } else {
        Alert.alert(cls.subject, "Scegli un'azione", [
          {
            text: presenceLabel,
            style: isAttended ? "destructive" : "default",
            onPress: () => handleClassLongPress(cls, dayIdx),
          },
          {
            text: excludeLabel,
            onPress: () => handleToggleExcludeLesson(cls, dayIdx),
          },
          { text: "Annulla", style: "cancel" },
        ]);
      }
    };

    const manualId = isManualRow ? cls.manualId : undefined;
    const rowKey = manualId
      ? `swipe-manual-${manualId}`
      : `swipe-class-${dayIdx}-${cls.startTime}-${cls.endTime}-${cls.subject}-${i}`;

    return (
      <SwipeActionsRow
        key={rowKey}
        marginBottom={12}
        borderRadius={CARD_RADIUS.card}
        style={{ width: cardWidth }}
        resetSignal={`${swipeResetSignal}_${selectedDay}`}
        autoCloseDelayMs={4000}
        onHorizontalGestureActiveChange={handleCardSwipeHorizontalActive}
        onPressMore={openMoreActions}
        onPressEdit={
          manualId
            ? () => {
                const found = manualEvents.find((e) => e.id === manualId);
                if (found) {
                  setEditingManualEvent(found);
                  setManualModalVisible(true);
                }
              }
            : undefined
        }
        onPressDelete={
          manualId ? () => handleDeleteManualEvent(manualId) : undefined
        }
      >
        {cardElement}
      </SwipeActionsRow>
    );
  };

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.safeArea}>
      <DynamicThemedBackground />
      {/* ── Liquid Glass Header: Titolo "Orari" + Selezione Anni & Canali (fino ai canali) ── */}
      <View
        collapsable={false}
        style={[
          styles.liquidGlassHeader,
          { paddingTop: insets.top > 0 ? insets.top + 6 : 14 },
        ]}
      >
        <BlurView tint="dark" intensity={65} style={StyleSheet.absoluteFill} />
        <View style={styles.liquidGlassOverlay} />

        {/* Titolo iOS Large Title "Orari" */}
        <View style={styles.liquidGlassTitleRow}>
          <Text style={styles.liquidGlassTitle}>Orari</Text>
        </View>

        {/* Selezione Gerarchica Anni e Canali */}
        <YearChannelSelector
          tabs={tabs}
          selectedTab={selectedTab}
          onSelectTab={selectTab}
        />
      </View>

            {/* ── Banner Aggiornamento App Disponibile ── */}
      {appUpdate?.hasUpdate && !updateBannerDismissed ? (
        <View style={styles.centeredCardContainer}>
          <TouchableOpacity
            style={[
              styles.updateBanner,
              { backgroundColor: theme.cardTint, borderColor: theme.border },
            ]}
            activeOpacity={0.8}
            onPress={() => {
              Linking.openURL(appUpdate.htmlUrl || GITHUB_LATEST_RELEASE_URL);
            }}
          >
            <View
              style={[
                styles.updateIconSquircle,
                { backgroundColor: theme.primary },
              ]}
            >
              <Ionicons name="arrow-up-circle" size={19} color="#ffffff" />
            </View>
            <View style={{ flex: 1, paddingRight: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={styles.updateBannerTitle}>
                  Versione {appUpdate.latestVersion}
                </Text>
                <View
                  style={[
                    styles.updateBadge,
                    { backgroundColor: theme.primary },
                  ]}
                >
                  <Text style={styles.updateBadgeText}>UPDATE</Text>
                </View>
              </View>
              <Text style={styles.updateBannerSub} numberOfLines={1}>
                {"Tocca per scaricare l'aggiornamento"}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setUpdateBannerDismissed(true)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={{ padding: 4 }}
            >
              <Ionicons name="close" size={16} color="#8e8e93" />
            </TouchableOpacity>
          </TouchableOpacity>
        </View>
      ) : null}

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
                  academicStatus.kind === "exam_session"
                    ? "rgba(245, 158, 11, 0.42)"
                    : academicStatus.isLongBreak
                      ? "rgba(45, 212, 191, 0.42)"
                      : "rgba(56, 189, 248, 0.38)",
              },
            ]}
          >
            <View
              style={[
                styles.semesterIconBox,
                {
                  backgroundColor:
                    academicStatus.kind === "exam_session"
                      ? "rgba(245, 158, 11, 0.2)"
                      : academicStatus.isLongBreak
                        ? "rgba(45, 212, 191, 0.2)"
                        : "rgba(56, 189, 248, 0.2)",
                },
              ]}
            >
              <Ionicons
                name={
                  academicStatus.kind === "exam_session"
                    ? "school"
                    : academicStatus.isLongBreak
                      ? "sunny"
                      : "pause-circle"
                }
                size={16}
                color={
                  academicStatus.kind === "exam_session"
                    ? "#f59e0b"
                    : academicStatus.isLongBreak
                      ? "#2dd4bf"
                      : "#38bdf8"
                }
              />
            </View>
            <View style={styles.semesterContent}>
              <Text
                style={[
                  styles.semesterTitle,
                  {
                    color:
                      academicStatus.kind === "exam_session"
                        ? "#f59e0b"
                        : academicStatus.isLongBreak
                          ? "#2dd4bf"
                          : "#38bdf8",
                  },
                ]}
              >
                {academicStatus.title.toUpperCase()}
                {academicStatus.dateRangeLabel ? ` · ${academicStatus.dateRangeLabel.toUpperCase()}` : ""}
              </Text>
              <Text style={styles.semesterValue} numberOfLines={2}>
                {academicStatus.scheduleRelation === "preview"
                  ? `Anteprima ${academicStatus.scheduleSemesterNumber ? `${academicStatus.scheduleSemesterNumber}° Semestre` : "prossimo semestre"} · Lezioni dal ${academicStatus.scheduleStartDisplay}${academicStatus.scheduleStartsInDays ? ` (tra ${academicStatus.scheduleStartsInDays}g)` : ""}`
                  : academicStatus.scheduleRelation === "archive"
                    ? `Lezioni concluse · Orario consultabile sotto${academicStatus.nextPeriod ? ` · ${academicStatus.nextPeriod.label} dal ${academicStatus.nextPeriod.startDisplay}` : ""}`
                    : academicStatus.nextPeriod
                      ? `${academicStatus.nextPeriod.label} dal ${academicStatus.nextPeriod.startDisplay}`
                      : lectureCycleBannerText || "Nessuna lezione attiva oggi"}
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
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 }}>
                  <Ionicons
                    name={academicStatus.isLongBreak ? "sunny" : "pause-circle"}
                    size={12.5}
                    color={academicStatus.isLongBreak ? "#2dd4bf" : "#38bdf8"}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color: academicStatus.isLongBreak ? "#2dd4bf" : "#38bdf8",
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

      {/* ── Info banner (Comunicazioni / Avvisi) con campanello ── */}
      {schedule?.alerts && schedule.alerts.length > 0 ? (
        <View style={styles.centeredCardContainer}>
          <TouchableOpacity
            style={styles.infoBanner}
            onPress={() => setAlertsModalVisible(true)}
            activeOpacity={0.75}
          >
            <View style={styles.infoBannerHeaderRow}>
              <View style={styles.alertIconSquircle}>
                <Ionicons name="notifications" size={15} color="#ff9f0a" />
              </View>
              <Text style={styles.infoBannerText} numberOfLines={1}>
                {schedule.alerts[0]}
              </Text>
              {schedule.alerts.length > 1 ? (
                <View style={styles.moreAlertsBadge}>
                  <Text style={styles.moreAlertsText}>
                    +{schedule.alerts.length - 1}
                  </Text>
                </View>
              ) : null}
              <Ionicons
                name="chevron-forward"
                size={14}
                color="#71717a"
                style={{ marginLeft: 6 }}
              />
            </View>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* ── Selettore Giorno della settimana - Liquid Glass Week Bar (Posizione originale con Sabato e Domenica) ── */}
      <View style={styles.daySelectorContainer}>
        <View style={styles.daySegmentedBar}>
          <View style={styles.daySegmentInnerContainer}>
            {sliderReady && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.slidingActivePill,
                  {
                    left: sliderPillAnim,
                    width: sliderWidthAnim,
                    backgroundColor: weekendPillAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [theme.bg, theme.weekend.bg],
                    }),
                    borderColor: weekendPillAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [theme.primary, theme.weekend.color],
                    }),
                    shadowColor: weekendPillAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [theme.primary, theme.weekend.color],
                    }),
                  },
                ]}
              />
            )}

            {WEEKDAYS_ORARI.map((w, idx) => {
              const isSelected = selectedDay === w.dayIdx;
              const isItemToday = todayIdx === w.dayIdx;
              const isItemWeekend = Boolean(w.isWeekend);
              const hasAttendance = dayHasAttendance(w.dayIdx);

              const textScale =
                screenWidth > 0
                  ? pagerScrollAnim.interpolate({
                      inputRange: [
                        (idx - 1) * screenWidth,
                        idx * screenWidth,
                        (idx + 1) * screenWidth,
                      ],
                      outputRange: [1, 1.15, 1],
                      extrapolate: "clamp",
                    })
                  : 1;

              const textColor =
                screenWidth > 0
                  ? pagerScrollAnim.interpolate({
                      inputRange: [
                        (idx - 1) * screenWidth,
                        idx * screenWidth,
                        (idx + 1) * screenWidth,
                      ],
                      outputRange: [
                        isItemWeekend ? "#d4d4d8" : "#a1a1aa",
                        "#ffffff",
                        isItemWeekend ? "#d4d4d8" : "#a1a1aa",
                      ],
                      extrapolate: "clamp",
                    })
                  : isSelected
                  ? "#ffffff"
                  : isItemWeekend
                  ? "#d4d4d8"
                  : "#a1a1aa";

              return (
                <Fragment key={w.dayIdx}>
                  {idx === 5 && <View style={styles.dayWeekendDivider} />}
                  <TouchableOpacity
                    onLayout={(e) => handleSegmentLayout(idx, e)}
                    onPress={() => handleDayChange(w.dayIdx)}
                    onLongPress={() => handleDayLongPress(w.dayIdx)}
                    delayLongPress={400}
                    activeOpacity={0.7}
                    style={styles.daySegmentItem}
                  >
                    <Animated.Text
                      style={[
                        styles.daySegmentLabel,
                        {
                          transform: [{ scale: textScale }],
                          color: textColor,
                        },
                      ]}
                    >
                      {w.label}
                    </Animated.Text>

                    {/* Pallino indicatore (Oggi bianco / Presenza registrata colore tema costante) */}
                    {isItemToday ? (
                      <View
                        style={[
                          styles.daySegmentDot,
                          { backgroundColor: "#ffffff" },
                        ]}
                      />
                    ) : hasAttendance ? (
                      <View
                        style={[
                          styles.daySegmentDot,
                          { backgroundColor: theme.primary },
                        ]}
                      />
                    ) : null}
                  </TouchableOpacity>
                </Fragment>
              );
            })}
          </View>
        </View>
      </View>

      {/* ── Pager Orizzontale Continuo dei Giorni (Visualizzazione continua metà e metà al 50% di swipe) ── */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={styles.loadingText}>{"Carico l'orario delle lezioni..."}</Text>
        </View>
      ) : (
        <ScrollView
          ref={horizontalPagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          directionalLockEnabled
          nestedScrollEnabled
          contentOffset={{ x: todayIdx * screenWidth, y: 0 }}
          onScroll={handlePagerScroll}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          onScrollAnimationEnd={handleScrollAnimationEnd}
          scrollEventThrottle={16}
          style={styles.horizontalPager}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {WEEKDAYS_ORARI.map((w) => {
            const dayClasses = classesByDay[w.dayIdx] || [];
            const currentWeekDate = getDateForDayIndex(w.dayIdx).dateStr;
            const dayNotes = dayNotesByDayIdx[w.dayIdx] || [];
            const futureEventsForDay = manualEvents
              .filter(
                (e) =>
                  e.dayIndex === w.dayIdx &&
                  e.repetitionType === 'single' &&
                  (!e.tabUrl || e.tabUrl === selectedTab?.url) &&
                  e.startDate > currentWeekDate
              )
              .sort((a, b) => a.startDate.localeCompare(b.startDate));
            return (
              <View key={w.dayIdx} style={[styles.pagerPage, { width: screenWidth }]}>
                <ScrollView
                  style={styles.mainScrollView}
                  contentContainerStyle={{ paddingTop: 8, paddingBottom: 130 }}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={onRefresh}
                      tintColor={theme.primary}
                      colors={[theme.primary]}
                    />
                  }
                >
                  {/* Day label con indicatore */}
                  <View style={styles.dayLabelRow}>
                    <View style={styles.dayLabelLeft}>
                      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <Text style={styles.dayLabel}>
                          {DAYS_FULL[w.dayIdx]} · {dayClasses.length} LEZIONI
                        </Text>
                        {/* Cerchio color tema con icona note del giorno (senza scritta +1) */}
                        {dayNotes.length > 0 && (
                          <TouchableOpacity
                            style={[
                              styles.dayNoteCircleBadge,
                              {
                                backgroundColor: theme.subtle,
                                borderColor: theme.border,
                              },
                            ]}
                            onPress={() => {
                              setSelectedContextNotes({
                                title: `Note di ${DAYS_FULL[w.dayIdx]}`,
                                dayName: DAYS_FULL[w.dayIdx],
                                dateStr: currentWeekDate,
                                initialLesson: null,
                                initialDay: {
                                  dayIndex: w.dayIdx,
                                  dateStr: currentWeekDate,
                                  dayName: DAYS_FULL[w.dayIdx],
                                },
                              });
                              setContextNotesModalVisible(true);
                            }}
                            activeOpacity={0.75}
                            accessibilityLabel={`${dayNotes.length} note per questa giornata`}
                          >
                            <Ionicons
                              name={dayNotes.some((n) => n.reminderEnabled) ? "notifications" : "document-text"}
                              size={12}
                              color={theme.accent}
                            />
                          </TouchableOpacity>
                        )}
                        {futureEventsForDay.length > 0 && (
                          <CardContextMenu
                            title={
                              futureEventsForDay.length === 1
                                ? `${futureEventsForDay[0].subject} (${formatDisplayDateShort(futureEventsForDay[0].startDate)})`
                                : `${futureEventsForDay.length} Lezioni Programmate`
                            }
                            isManual={true}
                            isNativeAvailable={isNativeComponentAvailable}
                            onEditManual={() => {
                              setEditingManualEvent(futureEventsForDay[0]);
                              setManualModalVisible(true);
                            }}
                            onDeleteManual={() => {
                              handleDeleteManualEvent(futureEventsForDay[0].id);
                            }}
                          >
                            <View
                              style={[
                                styles.futureDayBadge,
                                { backgroundColor: theme.cardTint, borderColor: theme.border },
                              ]}
                            >
                              <Ionicons name="calendar-outline" size={10} color={theme.accent} style={{ marginRight: 3 }} />
                              <Text style={[styles.futureDayBadgeText, { color: theme.accent }]} numberOfLines={1}>
                                {futureEventsForDay.length === 1
                                  ? `1 programmata (${formatDisplayDateShort(futureEventsForDay[0].startDate)})`
                                  : `${futureEventsForDay.length} future (${formatDisplayDateShort(futureEventsForDay[0].startDate)})`}
                              </Text>
                            </View>
                          </CardContextMenu>
                        )}
                      </View>
                      <Text style={styles.dayHintText}>Tieni premuto per azioni</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {/* Tasto rapido aggiungi nota al giorno */}
                      <TouchableOpacity
                        style={styles.addManualButton}
                        onPress={() => {
                          setEditingNote(null);
                          setInitialNoteLesson(null);
                          setInitialNoteDay({
                            dayIndex: w.dayIdx,
                            dateStr: currentWeekDate,
                            dayName: DAYS_FULL[w.dayIdx],
                          });
                          setNoteModalVisible(true);
                        }}
                        activeOpacity={0.7}
                        accessibilityLabel="Aggiungi nota al giorno"
                      >
                        <Ionicons name="document-text-outline" size={15} color="#ffffff" />
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.addManualButton}
                        onPress={() => {
                          setEditingManualEvent(null);
                          setManualModalVisible(true);
                        }}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="add" size={17} color="#ffffff" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Class cards */}
                  {dayClasses.length === 0 ? (
                    w.isWeekend ? (
                      <View style={styles.weekendEmptyContainer}>
                        <View style={styles.weekendCard}>
                          <View
                            style={[
                              styles.weekendIconCircle,
                              { backgroundColor: "rgba(245, 158, 11, 0.12)" },
                            ]}
                          >
                            <Ionicons
                              name="sunny"
                              size={32}
                              color="#f59e0b"
                            />
                          </View>
                          <Text style={styles.weekendTitle}>
                            Fine settimana libero
                          </Text>
                          <Text style={styles.weekendSub}>
                            Nessuna lezione in programma per {w.fullLabel.toLowerCase()}.
                          </Text>
                          <NativeActionButton
                            label="Vedi lezioni di lunedì"
                            onPress={() => handleDayChange(0)}
                            accentColor={theme.primary}
                            glow={true}
                            icon={
                              <Ionicons
                                name="calendar-outline"
                                size={17}
                                color="#ffffff"
                                style={{ marginRight: 7 }}
                              />
                            }
                            style={{ alignSelf: "center", minWidth: 210, height: 46 }}
                          />
                        </View>
                      </View>
                    ) : (
                      <View style={styles.emptyDay}>
                        <Ionicons
                          name={w.dayIdx === todayIdx ? "sunny-outline" : "calendar-outline"}
                          size={48}
                          color="#3a3a3c"
                        />
                        <Text style={styles.emptyDayText}>
                          {w.dayIdx === todayIdx ? "Nessuna lezione oggi" : "Nessuna lezione prevista"}
                        </Text>
                      </View>
                    )
                  ) : (
                    <View style={styles.classList}>
                      {dayClasses.map((cls, i) => renderClassCard(cls, i, w.dayIdx))}
                    </View>
                  )}
                </ScrollView>
              </View>
            );
          })}
        </ScrollView>
      )}

{/* ── Modal Avvisi (Alerts) Nativo iOS a Mezza Altezza (Mezzo Modale) ── */}
      <NativeSheetModal
        visible={alertsModalVisible}
        onClose={() => setAlertsModalVisible(false)}
        title="Comunicazioni"
        backgroundColor={UNIFORM_MODAL_BG}
        sheetAllowedDetents={[0.48, 0.75]}
        sheetInitialDetentIndex={0}
      >
        <View collapsable={false} style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}>
          <ScrollView
            style={{ flex: 1, paddingHorizontal: 16, paddingTop: 16 }}
            contentContainerStyle={{ paddingBottom: 32 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {schedule?.alerts && schedule.alerts.length > 0 ? (
              schedule.alerts.map((alert, idx) => (
                <View key={idx} style={styles.modalAlertItem}>
                  <View style={styles.alertItemAccent} />
                  <View style={styles.alertItemContent}>
                    <Text style={styles.modalAlertText}>{alert}</Text>
                  </View>
                </View>
              ))
            ) : (
              <View
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: 40,
                }}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={40}
                  color="#8e8e93"
                  style={{ marginBottom: 12 }}
                />
                <Text style={{ color: "#8e8e93", fontSize: 15 }}>
                  Nessuna comunicazione presente
                </Text>
              </View>
            )}
          </ScrollView>
        </View>
      </NativeSheetModal>

      {/* Modal Calendario Accademico */}
      <AcademicCalendarModal
        visible={academicCalendarModalVisible}
        onClose={() => setAcademicCalendarModalVisible(false)}
        calendar={academicCalendar}
        scheduleSemesterText={schedule?.info?.semester}
        onCalendarUpdated={setAcademicCalendar}
      />

      {/* Modal Mappe per l'aula */}
      <ClassroomModal
        visible={!!selectedRoomModal}
        classroom={selectedRoomModal}
        subjects={selectedRoomSubjects}
        onClose={() => setSelectedRoomModal(null)}
      />

      {/* ── Modal Lezioni Manuali ── */}
      <ManualEventModal
        visible={manualModalVisible}
        editingEvent={editingManualEvent}
        initialDayIndex={selectedDay}
        tabUrl={selectedTab?.url}
        channelName={selectedTab?.name}
        existingEvents={manualEvents}
        suggestedClassrooms={availableClassrooms}
        onClose={() => {
          setManualModalVisible(false);
          setEditingManualEvent(null);
        }}
        onSave={handleSaveManualEvent}
        onDelete={handleDeleteManualEvent}
      />

      {/* Modal Note e Promemoria */}
      <NoteEditModal
        visible={noteModalVisible}
        onClose={() => {
          setNoteModalVisible(false);
          setEditingNote(null);
          setInitialNoteLesson(null);
          setInitialNoteDay(null);
        }}
        noteToEdit={editingNote}
        initialLesson={initialNoteLesson}
        initialDay={initialNoteDay}
        theme={theme}
      />

      {/* Modal Elenco Note di Contesto (Giorno o Lezione) */}
      <ContextNotesListModal
        visible={contextNotesModalVisible}
        onClose={() => setContextNotesModalVisible(false)}
        title={selectedContextNotes?.title || 'Note'}
        subtitle={selectedContextNotes?.subtitle}
        subject={selectedContextNotes?.subject}
        room={selectedContextNotes?.room}
        time={selectedContextNotes?.time}
        dayName={selectedContextNotes?.dayName}
        dateStr={selectedContextNotes?.dateStr}
        notes={activeContextNotesList}
        onOpenEditNote={(note) => {
          setEditingNote(note);
          setInitialNoteLesson(null);
          setInitialNoteDay(null);
          setNoteModalVisible(true);
        }}
        onAddNewNote={() => {
          setEditingNote(null);
          setInitialNoteLesson(selectedContextNotes?.initialLesson || null);
          setInitialNoteDay(selectedContextNotes?.initialDay || null);
          setNoteModalVisible(true);
        }}
        theme={theme}
      />
    </SafeAreaView>
  );
}

/* ──────── STYLES ──────── */
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: UNIFORM_SCREEN_BG,
  },
  mainScrollView: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  welcomeText: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 10,
  },
  subText: {
    fontSize: 16,
    color: "#8e8e93",
    textAlign: "center",
    marginBottom: 40,
  },
  primaryButton: {
    backgroundColor: SAPIENZA_RED,
    flexDirection: "row",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 28,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "600",
    marginRight: 8,
  },

  /* Liquid Glass Header */
  liquidGlassHeader: {
    overflow: "hidden",
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.12)",
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
    marginBottom: 8,
  },
  liquidGlassOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(24, 24, 26, 0.65)",
  },
  liquidGlassTitleRow: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 16,
  },
  liquidGlassTitle: {
    fontSize: 34,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.35,
  },

  /* Top Tabs */
  topTabsContainer: {
    paddingTop: 16,
  },
  tabsScroll: { maxHeight: 34, marginBottom: 10 },
  tabsRow: { paddingHorizontal: 16, alignItems: "center" },
  tabChip: {
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 14,
    height: 30,
    borderRadius: 15,
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    justifyContent: "center",
  },
  tabChipActive: { backgroundColor: SAPIENZA_RED, borderColor: SAPIENZA_RED },
  tabChipText: { color: "#8e8e93", fontWeight: "600", fontSize: 12 },
  tabChipTextActive: { color: "#fff" },

  centeredCardContainer: {
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  horizontalPager: {
    flex: 1,
    width: "100%",
  },
  pagerPage: {
    flex: 1,
    height: "100%",
  },

  /* Semester Card */
  semesterCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "rgba(130, 36, 51, 0.4)",
    width: "100%",
  },
  semesterIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: SAPIENZA_RED,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  semesterContent: {
    flex: 1,
  },
  semesterTitle: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#e05666",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  semesterValue: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#ffffff",
    lineHeight: 16,
  },

  /* Info Banner Fluttuante iOS (con supporto accordion espandibile) */
  infoBanner: {
    backgroundColor: "rgba(255, 159, 10, 0.08)",
    borderRadius: CARD_RADIUS.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 159, 10, 0.22)",
    width: "100%",
  },
  infoBannerExpanded: {
    backgroundColor: "rgba(255, 159, 10, 0.12)",
    borderColor: "rgba(255, 159, 10, 0.38)",
    paddingVertical: 12,
  },
  infoBannerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  infoBannerTitle: {
    color: "#ff9f0a",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  infoBannerSubtitle: {
    color: "#a1a1aa",
    fontSize: 11,
    fontWeight: "500",
    marginTop: 1,
  },
  expandedAlertsList: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 159, 10, 0.18)",
  },
  expandedAlertItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 6,
    paddingHorizontal: 2,
  },
  expandedAlertDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#ff9f0a",
    marginTop: 6,
    marginRight: 8,
  },
  expandedAlertText: {
    color: "#f4f4f5",
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    flex: 1,
  },
  alertIconSquircle: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(255, 159, 10, 0.16)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  infoBannerText: {
    color: "#e4e4e7",
    fontSize: 13,
    fontWeight: "500",
    flex: 1,
    lineHeight: 18,
  },
  moreAlertsBadge: {
    backgroundColor: "rgba(255, 159, 10, 0.22)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginLeft: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 159, 10, 0.4)",
  },
  moreAlertsText: { color: "#ff9f0a", fontSize: 11, fontWeight: "700" },

  /* Day selector - Liquid Glass Week Bar (Uniforme a Viaggi con Sabato e Domenica) */
  daySelectorContainer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 2,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  daySegmentedBar: {
    width: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: CARD_RADIUS.card,
    padding: 3,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  daySegmentInnerContainer: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    height: 38,
    position: "relative",
  },
  slidingActivePill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    height: 38,
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.7,
    shadowRadius: 6,
    elevation: 4,
    zIndex: 1,
  },
  daySegmentItem: {
    flex: 1,
    height: 38,
    borderRadius: CARD_RADIUS.cardInner,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 8,
    backgroundColor: "transparent",
    borderWidth: 0,
    zIndex: 2,
    position: "relative",
  },
  dayWeekendDivider: {
    width: 1,
    height: 18,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    alignSelf: "center",
    marginHorizontal: 1,
  },
  daySegmentLabel: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: "800",
    color: "#a1a1aa",
    textAlign: "center",
    includeFontPadding: false,
  },
  daySegmentLabelWeekend: {
    color: "#d4d4d8",
  },
  daySegmentLabelActive: {
    color: "#ffffff",
    fontWeight: "800",
  },
  daySegmentDot: {
    position: "absolute",
    bottom: 6,
    alignSelf: "center",
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  daySegmentDotActive: {
    backgroundColor: "#ffffff",
  },

  /* Loading State */
  loadingContainer: {
    alignItems: "center",
    marginTop: 60,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  loadingText: { color: "#8e8e93", marginTop: 16, fontSize: 14 },

  /* Day label */
  dayLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 12,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  dayLabelLeft: {
    flex: 1,
  },
  dayLabel: {
    color: "#8e8e93",
    fontSize: 12,
    fontWeight: "bold",
    letterSpacing: 1,
  },
  dayHintText: {
    color: "#71717a",
    fontSize: 10.5,
    fontWeight: "500",
    marginTop: 2,
  },
  futureDayBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  futureDayBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  addManualButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    overflow: "hidden",
  },
  addManualButtonText: {
    fontSize: 12,
    fontWeight: "700",
    marginLeft: 4,
  },
  manualBadgeRow: {
    flexDirection: "row",
    marginTop: 4,
  },
  manualBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  manualBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#f59e0b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  /* Empty state */
  emptyDay: {
    alignItems: "center",
    marginTop: 60,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  emptyDayText: { color: "#3a3a3c", fontSize: 16, marginTop: 12 },
  weekendEmptyContainer: {
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 16,
    marginTop: 20,
  },
  weekendCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.cardLarge,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 4,
  },
  weekendIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  weekendTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#ffffff",
    marginBottom: 8,
    textAlign: "center",
  },
  weekendSub: {
    fontSize: 14,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
    maxWidth: 290,
  },

  /* Class cards (Formato Calendario ad Alto Impatto con Orari Evidenti) */
  classList: {
    flex: 1,
    paddingHorizontal: 16,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  cardMenuWrapper: {
    width: "100%",
    marginBottom: 12,
  },
  classCard: {
    width: "100%",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 3,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  classCardLive: {
    borderColor: "rgba(52, 199, 89, 0.45)",
    backgroundColor: "#1a221c",
  },
  classCardAttended: {
    borderColor: "rgba(16, 185, 129, 0.4)",
    backgroundColor: "#152119",
  },
  /* Colonna Orario a mo' di Calendario */
  timeColumn: {
    width: 62,
    alignItems: "center",
    justifyContent: "center",
  },
  timeStartText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  timeLineConnector: {
    alignItems: "center",
    marginVertical: 3,
  },
  timeLineBar: {
    width: 2,
    height: 6,
    borderRadius: 1,
    opacity: 0.7,
  },
  durationBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    marginVertical: 2,
  },
  durationBadgeAttended: {
    backgroundColor: "rgba(16, 185, 129, 0.2)",
  },
  durationBadgeText: {
    color: "#a1a1aa",
    fontSize: 10,
    fontWeight: "700",
  },
  durationBadgeTextAttended: {
    color: "#10b981",
  },
  timeEndText: {
    color: "#8e8e93",
    fontSize: 13,
    fontWeight: "700",
  },
  calendarAccentBar: {
    width: 4,
    alignSelf: "stretch",
    minHeight: 52,
    borderRadius: 2,
    marginHorizontal: 10,
    marginVertical: 4,
  },
  cardBody: {
    flex: 1,
    justifyContent: "center",
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 5,
    gap: 6,
  },
  subjectText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 20,
    flex: 1,
  },
  badgesCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  presenceSymbolBox: {
    justifyContent: "center",
    alignItems: "center",
    marginRight: 2,
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(52, 199, 89, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(52, 199, 89, 0.35)",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#34c759",
    marginRight: 4,
  },
  liveText: {
    color: "#34c759",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 5,
  },
  teacherText: {
    color: "#8e8e93",
    fontSize: 13,
    marginLeft: 6,
    flex: 1,
  },
  roomBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderCurve: "continuous",
    marginTop: 3,
  },
  roomBadgeText: {
    color: "#ef4444",
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 4.5,
    marginRight: 2,
  },

  /* Modal Fluttuante iOS */
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
    padding: 16,
    paddingBottom: 32,
  },
  modalContent: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.cardLarge,
    width: "100%",
    maxHeight: "82%",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#2c2c2e",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  modalGrabber: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "#3a3a3c",
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 4,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#2c2c2e",
  },
  modalHeaderIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "rgba(255, 159, 10, 0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
  },
  modalSubtitle: {
    color: "#8e8e93",
    fontSize: 12,
    marginTop: 1,
  },
  modalCloseIconButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#2c2c2e",
    justifyContent: "center",
    alignItems: "center",
  },
  modalScroll: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    maxHeight: 380,
  },
  modalAlertItem: {
    flexDirection: "row",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  alertItemAccent: {
    width: 4,
    backgroundColor: "#ff9f0a",
  },
  alertItemContent: {
    flex: 1,
    padding: 14,
  },
  modalAlertText: {
    color: "#f4f4f5",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "400",
  },
  commuterQuickBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(130, 36, 51, 0.12)",
    borderRadius: CARD_RADIUS.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(130, 36, 51, 0.3)",
  },
  commuterBannerIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(130, 36, 51, 0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  commuterBannerTitle: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  commuterBannerSub: {
    color: "#94a3b8",
    fontSize: 11,
    marginTop: 1,
  },
  /* Banner Aggiornamento In-App */
  updateBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
    marginBottom: 4,
    padding: 10,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    width: "100%",
  },
  updateIconSquircle: {
    width: 32,
    height: 32,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  updateBannerTitle: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.2,
    marginRight: 6,
  },
  updateBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  updateBadgeText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  updateBannerSub: {
    color: "#94a3b8",
    fontSize: 11,
    marginTop: 2,
  },
  swipeDeleteContainer: {
    backgroundColor: "#ff3b30",
    flex: 1,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingRight: 22,
    borderRadius: CARD_RADIUS.card,
    height: "100%",
  },
  swipeDeleteContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  swipeDeleteText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
  },
  dayNoteBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
    maxWidth: 200,
  },
  dayNoteBadgeText: {
    color: "#f59e0b",
    fontSize: 10.5,
    fontWeight: "700",
  },
  dayNoteCircleBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  lectureNoteCircleBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
});
