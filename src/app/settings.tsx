import {
  AppTheme,
  CARD_RADIUS,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
  UNIFORM_SCREEN_BG,
} from "@/constants/theme";
import {
  DYNAMIC_BACKGROUND_OPTIONS,
  DynamicBackgroundPreset,
  useTheme,
} from "@/context/ThemeContext";
import { DynamicThemedBackground } from "../components/DynamicThemedBackground";
import { MenuView } from "@expo/ui/community/menu";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import * as Clipboard from "expo-clipboard";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useIsFocused } from "@react-navigation/native";
import { router, useFocusEffect } from "expo-router";
import { INPUT_TEXT_STYLE } from "@/constants/inputField";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Reanimated, { FadeOut, LinearTransition } from "react-native-reanimated";
import {
  initialWindowMetrics,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { AlarmsConfigModal } from "../components/AlarmsConfigModal";
import { CommuterConfigModal } from "../components/CommuterConfigModal";
import { CourseDownloadView } from "../components/CourseDownloadView";
import { DefaultTabPicker } from "../components/DefaultTabPicker";
import { DocumentContextMenu } from "../components/DocumentContextMenu";
import { FriendsProfileModal } from "../components/FriendsProfileModal";
import { NativeActionButton } from "../components/NativeActionButton";
import { NativeSheetModal } from "../components/NativeSheetModal";
import { NotesRegistryModal } from "../components/NotesRegistryModal";
import { PastAttendanceModal } from "../components/PastAttendanceModal";
import { StudentInfoModal } from "../components/StudentInfoModal";
import { SwipeActionsRow } from "../components/SwipeActionsRow";
import { TuitionFeesModal } from "../components/TuitionFeesModal";
import { parseTabHierarchy } from "../components/YearChannelSelector";
import { CommuterConfig } from "../types/commuter";
import { FriendsSnapshot } from "../types/commuterRoom";
import {
  fetchTuitionFees,
  getCachedTuitionFeesSync,
  getCachedTuitionUserStateSync,
  getTuitionSummary,
  loadTuitionUserState,
  subscribeToTuitionStateChanges,
  TuitionFeesData,
  TuitionUserStateMap,
} from "../utils/tuitionFees";
import {
  ensureMyFriendProfile,
  getCachedFriendsSnapshotSync,
  loadFriendsState,
  refreshFriends,
  subscribeToFriends,
} from "../utils/commuterFriendsService";
import {
  AlarmSettings,
  DEFAULT_ALARM_SETTINGS,
  ENABLE_COMMUTER_ALARMS,
  getAlarmSettings,
  refreshCommuterAlarmsInBackground,
  subscribeToAlarmChanges,
} from "../utils/alarmSync";
import {
  CALENDAR_LESSONS_ALERT_OPTIONS,
  CALENDAR_TRAINS_ALERT_OPTIONS,
  CalendarAlertConfig,
  CalendarAlertOption,
  CalendarAlertType,
  CalendarType,
  DEFAULT_LESSONS_CALENDAR_TITLE,
  DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE,
  DEFAULT_TRAIN_RETURN_CALENDAR_TITLE,
  DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE,
  deleteStudICICalendar,
  getCalendarAlertConfig,
  getCalendarAutoSync,
  getCalendarColor,
  getCalendarEnabled,
  getCalendarTitle,
  getLastCalendarSync,
  getThemeCalendarDefaultColor,
  getTrainSeparateReturn,
  hasCustomCalendarColor,
  isCalendarSyncActive,
  pullExternalAppleCalendarChanges,
  refreshAppleCalendarIfConfigured,
  resetCalendarColorToTheme,
  setCalendarAlertConfig,
  setCalendarAutoSync,
  setCalendarEnabled,
  setCalendarTitle,
  subscribeToCalendarConfigChanges,
  switchTrainCalendarMode,
  syncDualCalendarsToAppleCalendar,
  syncScheduleToAppleCalendar,
  syncTrainsToAppleCalendar,
  updateAppleCalendarColor,
} from "../utils/appleCalendar";
import {
  AttendanceRecord,
  AttendanceStats,
  clearAllAttendance,
  deleteAttendanceRecord,
  getAttendanceRecords,
  getAttendanceStats,
  subscribeToAttendanceChanges,
} from "../utils/attendance";
import { MAX_CLOUD_FILE_BYTES } from "../utils/cloudFiles";
import {
  copyCloudSyncCodeToClipboard,
  dissociateDevice,
  ensureDeviceRegisteredInCloud,
  getCloudSyncId,
  getICloudAutoSyncEnabled,
  getLastCloudSync,
  getPairedDevicesInfo,
  isCloudConfigured,
  isValidSyncCode,
  linkDeviceWithCode,
  notifyAppReset,
  notifyCourseConfigChanged,
  PairedDevicesStatus,
  resetAppCloudAndStorage,
  restoreFromCloudBackup,
  saveCourseDefaultTabPreference,
  setCustomCloudSyncId,
  setICloudAutoSyncEnabled,
  subscribeToLiveSync,
  syncWithICloudStorage,
} from "../utils/cloudSync";
import {
  getCommuterConfig,
  saveCommuterConfig,
} from "../utils/commuterStorage";
import { extractClassCode, getDegreeClassTheme } from "../utils/degreeColors";
import { getManualEvents, ManualClassEvent } from "../utils/manualEvents";
import { getNotes, subscribeToNotesChanges } from "../utils/notesStorage";
import { exportAttendanceToPdf, exportScheduleToPdf } from "../utils/pdfExport";
import {
  deleteSavedDocument,
  downloadCloudFileForDoc,
  getSavedDocuments,
  persistPickedFile,
  resolveSavedFileUri,
  SavedDocument,
  SavedItemType,
  saveSavedDocument,
  saveSavedDocumentsBatch,
  subscribeToSavedDocumentsChanges,
  uploadPendingFiles,
} from "../utils/savedDocuments";
import {
  checkCourseUpdates,
  clearScraperMemoryCache,
  Degree,
  fetchAllCourseData,
  fetchDegrees,
  fetchScheduleData,
  fetchTabs,
  getCachedScheduleData,
  getCachedTabs,
  notifyDegreeChanged,
  ScheduleData,
  Tab,
} from "../utils/scraper";
import { invalidateViaggioStartupSnapshot } from "../utils/commuterOptimizer";
import {
  getStudentInfo,
  saveStudentInfo,
  StudentInfo,
  subscribeToStudentInfoChanges,
} from "../utils/studentInfo";
import { getManualSubjectColor, getSubjectColor } from "../utils/subjectColors";
import {
  AppUpdateInfo,
  checkForAppUpdate,
  GITHUB_LATEST_RELEASE_URL,
} from "../utils/updateChecker";

const SAPIENZA_RED = "#822433";
const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const isNativeComponentAvailable = Platform.OS === "ios" && !isExpoGo;

const formatSyncDate = (ts: number | null): string => {
  if (!ts) return "Non sincronizzato";
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const timeStr = d.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (isToday) return `Oggi alle ${timeStr}`;
  return `${d.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} alle ${timeStr}`;
};

function getSafeDocumentPicker(): typeof import("expo-document-picker") | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-document-picker");
  } catch {
    return null;
  }
}

let cachedWebViewModule:
  | typeof import("react-native-webview").WebView
  | null
  | undefined;

function getSafeWebView():
  | typeof import("react-native-webview").WebView
  | null {
  if (cachedWebViewModule !== undefined) return cachedWebViewModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-webview");
    cachedWebViewModule = mod?.WebView || mod?.default || null;
  } catch {
    cachedWebViewModule = null;
  }
  return cachedWebViewModule ?? null;
}

interface BatchDraftItem {
  tempId: string;
  type: SavedItemType;
  title: string;
  url: string;
  fileName?: string;
  fileUri?: string;
  fileSize?: number;
  mimeType?: string;
  note: string;
}

function formatDocFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Riga di selezione file (solo caricamento da dispositivo, niente link) */
function FileSourceSection({
  item,
  accent,
  onPick,
}: {
  item: BatchDraftItem;
  accent: string;
  onPick: () => void;
}) {
  return (
    <>
      <View style={styles.separator} />
      <TouchableOpacity
        style={styles.batchFilePickerRow}
        activeOpacity={0.7}
        onPress={onPick}
      >
        <View style={styles.modalInputIconBox}>
          <Ionicons
            name={item.fileName ? "document-attach" : "cloud-upload-outline"}
            size={19}
            color={accent}
          />
        </View>
        <View style={{ flex: 1 }}>
          {item.fileName ? (
            <>
              <Text style={styles.batchPickedFileName} numberOfLines={1}>
                {item.fileName}
              </Text>
              <Text style={styles.batchPickedFileSize}>
                {formatDocFileSize(item.fileSize)} • Tocca per sostituire
              </Text>
            </>
          ) : (
            <Text style={styles.batchFilePlaceholder}>
              Tocca per caricare un file PDF
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={16} color="#48484a" />
      </TouchableOpacity>
    </>
  );
}

const CUSTOM_ALERT_PRESET_ROWS: number[][] = [
  [5, 10, 15],
  [30, 45, 60],
];

interface CalendarAlertSectionProps {
  sectionTitle: string;
  footerText: string;
  options: CalendarAlertOption[];
  config: CalendarAlertConfig;
  theme: AppTheme;
  onSelectType: (type: CalendarAlertType) => void;
  onChangeCustomMinutes: (minutes: number) => void;
}

function CalendarAlertSection({
  sectionTitle,
  footerText,
  options,
  config,
  theme,
  onSelectType,
  onChangeCustomMinutes,
}: CalendarAlertSectionProps) {
  const selectedOption = options.find((opt) => opt.type === config.alertType);
  const activeSummary =
    config.alertType === "custom"
      ? `${config.customMinutes} min prima`
      : selectedOption?.label || "";

  return (
    <>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionHeaderNoMargin}>{sectionTitle}</Text>
        {!!activeSummary && (
          <Text
            style={[styles.alertHeaderSummary, { color: theme.accent }]}
            numberOfLines={1}
          >
            {activeSummary}
          </Text>
        )}
      </View>

      <View style={styles.modalGroupedCard}>
        {options.map((opt, idx) => {
          const isSelected = config.alertType === opt.type;
          const isLastOption = idx === options.length - 1;
          return (
            <Fragment key={opt.type}>
              <TouchableOpacity
                activeOpacity={0.68}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${opt.label}. ${opt.description}`}
                onPress={() => {
                  if (opt.type !== config.alertType) {
                    LayoutAnimation.configureNext(
                      LayoutAnimation.Presets.easeInEaseOut,
                    );
                  }
                  onSelectType(opt.type);
                }}
                style={[
                  styles.alertGroupedRow,
                  isSelected && { backgroundColor: `${theme.primary}12` },
                ]}
              >
                <View
                  style={[
                    styles.iconBox,
                    isSelected
                      ? {
                          backgroundColor: theme.subtle,
                          borderColor: theme.border,
                        }
                      : styles.alertIconBoxMuted,
                  ]}
                >
                  <Ionicons
                    name={opt.iconName as any}
                    size={17}
                    color={isSelected ? theme.accent : "#8e8e93"}
                  />
                </View>

                <View style={styles.alertRowTextWrap}>
                  <Text
                    style={[
                      styles.alertRowTitle,
                      isSelected && styles.alertRowTitleSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text style={styles.alertRowSubtitle}>{opt.description}</Text>
                </View>

                {isSelected && (
                  <Ionicons
                    name="checkmark"
                    size={19}
                    color={theme.accent}
                    style={{ marginLeft: 8 }}
                  />
                )}
              </TouchableOpacity>

              {!isLastOption && <View style={styles.alertInsetSeparator} />}
            </Fragment>
          );
        })}

        {config.alertType === "custom" && (
          <View style={styles.alertCustomDrawer}>
            <View style={styles.alertCustomHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.alertCustomHeading}>
                  Anticipo personalizzato
                </Text>
                <Text style={styles.alertCustomSubheading}>
                  Minuti di anticipo prima dell&apos;evento
                </Text>
              </View>
            </View>

            {CUSTOM_ALERT_PRESET_ROWS.map((rowMins) => (
              <View key={rowMins.join("-")} style={styles.alertQuickRow}>
                {rowMins.map((mins) => {
                  const isSelected = config.customMinutes === mins;
                  return (
                    <TouchableOpacity
                      key={mins}
                      style={[
                        styles.alertCustomChip,
                        isSelected && [
                          styles.alertChipActive,
                          {
                            backgroundColor: `${theme.primary}25`,
                            borderColor: theme.primary,
                            shadowColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() => onChangeCustomMinutes(mins)}
                    >
                      <Ionicons
                        name={isSelected ? "checkmark-circle" : "time-outline"}
                        size={13}
                        color={isSelected ? theme.accent : "#8e8e93"}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.alertChipText,
                          isSelected && [
                            styles.alertChipTextActive,
                            { color: theme.accent },
                          ],
                        ]}
                        numberOfLines={1}
                      >
                        {mins} min
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}

            <View style={styles.alertCustomStepperRow}>
              <TouchableOpacity
                style={[
                  styles.alertCustomStepperBtn,
                  config.customMinutes <= 5 && { opacity: 0.35 },
                ]}
                disabled={config.customMinutes <= 5}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Riduci minuti di anticipo"
                onPress={() =>
                  onChangeCustomMinutes(Math.max(5, config.customMinutes - 5))
                }
              >
                <Ionicons name="remove" size={16} color="#ffffff" />
              </TouchableOpacity>

              <View
                style={[
                  styles.alertCustomValuePill,
                  {
                    borderColor: theme.primary,
                    backgroundColor: `${theme.primary}22`,
                    shadowColor: theme.primary,
                  },
                ]}
              >
                <Text
                  style={[styles.alertCustomValueText, { color: theme.accent }]}
                >
                  {`${config.customMinutes} min prima`}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.alertCustomStepperBtn}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Aumenta minuti di anticipo"
                onPress={() => onChangeCustomMinutes(config.customMinutes + 5)}
              >
                <Ionicons name="add" size={16} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <Text style={styles.sectionFooter}>{footerText}</Text>
    </>
  );
}

export default function ProfiloScreen() {
  const insets = useSafeAreaInsets();
  // Inset bloccati fin dal primo frame: se il provider restituisce ancora 0, usa le metriche iniziali sincrone
  const stableTopInset =
    insets.top > 0 ? insets.top : (initialWindowMetrics?.insets.top ?? 0);
  const stableBottomInset =
    insets.bottom > 0 ? insets.bottom : (initialWindowMetrics?.insets.bottom ?? 0);
  const {
    theme,
    themeId,
    setThemeId,
    availableThemes,
    dynamicBackground,
    setDynamicBackground,
  } = useTheme();
  const [bgSectionExpanded, setBgSectionExpanded] = useState(false);
  const isNativeIos =
    Platform.OS === "ios" &&
    Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
  const [degreeName, setDegreeName] = useState<string>("");
  const [degreeClassName, setDegreeClassName] = useState<string>("");
  const [degreeUrl, setDegreeUrl] = useState<string | null>(null);
  const [defaultTabUrl, setDefaultTabUrl] = useState<string | null>(null);
  const [availableTabs, setAvailableTabs] = useState<Tab[]>([]);
  const [degrees, setDegrees] = useState<Degree[]>([]);
  const degreesLengthRef = useRef<number>(0);
  useEffect(() => {
    degreesLengthRef.current = degrees.length;
  }, [degrees.length]);
  const [courseModalVisible, setCourseModalVisible] = useState(false);
  const [tuitionModalVisible, setTuitionModalVisible] = useState(false);
  const [tuitionData, setTuitionData] = useState<TuitionFeesData | null>(() =>
    getCachedTuitionFeesSync(),
  );
  const [tuitionUserState, setTuitionUserState] = useState<TuitionUserStateMap>(
    () => getCachedTuitionUserStateSync() || {},
  );

  useEffect(() => {
    let active = true;
    fetchTuitionFees()
      .then((res) => {
        if (active && res) setTuitionData(res);
      })
      .catch(() => {});
    loadTuitionUserState()
      .then((st) => {
        if (active) setTuitionUserState(st);
      })
      .catch(() => {});
    const unsub = subscribeToTuitionStateChanges(() => {
      loadTuitionUserState()
        .then((st) => {
          if (active) setTuitionUserState(st);
        })
        .catch(() => {});
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const tuitionSummary = useMemo(
    () => getTuitionSummary(tuitionData, tuitionUserState),
    [tuitionData, tuitionUserState],
  );
  const [channelModalVisible, setChannelModalVisible] = useState(false);
  const [selectedTabForSpecifiche, setSelectedTabForSpecifiche] =
    useState<Tab | null>(null);
  const [attendanceModalVisible, setAttendanceModalVisible] = useState(false);
  const [showAllDashboardSubjects, setShowAllDashboardSubjects] =
    useState(false);
  const [pastAttendanceModalVisible, setPastAttendanceModalVisible] =
    useState(false);
  const [pastAttendanceSchedule, setPastAttendanceSchedule] =
    useState<ScheduleData | null>(null);
  const [pastAttendanceManualEvents, setPastAttendanceManualEvents] = useState<
    ManualClassEvent[]
  >([]);
  const [pastAttendanceTabUrl, setPastAttendanceTabUrl] = useState<
    string | null
  >(null);
  const [searchCourse, setSearchCourse] = useState("");
  const [downloadingCourse, setDownloadingCourse] = useState<Degree | null>(
    null,
  );
  const [downloadProgressText, setDownloadProgressText] = useState("");
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);
  const [attendanceStats, setAttendanceStats] =
    useState<AttendanceStats | null>(null);

  // Stati Sincronizzazione, Calendario Apple ed Esportazione PDF
  const [cloudModalVisible, setCloudModalVisible] = useState(false);
  const [friendsModalVisible, setFriendsModalVisible] = useState(false);
  const [friendsSnap, setFriendsSnap] = useState<FriendsSnapshot>(() =>
    getCachedFriendsSnapshotSync(),
  );

  useEffect(() => {
    let mounted = true;
    loadFriendsState()
      .then((snap) => {
        if (!mounted) return;
        setFriendsSnap(snap);
        if (snap.identity) {
          refreshFriends(false).catch(() => {});
        }
        ensureMyFriendProfile({
          avatarColor: theme.primary,
        }).catch(() => {});
      })
      .catch(() => {});
    const unsub = subscribeToFriends((snap) => {
      if (!mounted) return;
      setFriendsSnap(snap);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [theme.primary]);
  const [cloudSyncId, setCloudSyncId] = useState<string>("");
  const [lastCloudSyncTime, setLastCloudSyncTime] = useState<number | null>(
    null,
  );
  const [lastCalendarSyncTime, setLastCalendarSyncTime] = useState<
    number | null
  >(null);
  const [calendarModalVisible, setCalendarModalVisible] = useState(false);
  const [activeCalendarTab, setActiveCalendarTab] =
    useState<CalendarType>("lessons");

  // Stato Calendario Lezioni
  const [lessonsTitle, setLessonsTitle] = useState(
    DEFAULT_LESSONS_CALENDAR_TITLE,
  );
  const [lessonsTitleInput, setLessonsTitleInput] = useState(
    DEFAULT_LESSONS_CALENDAR_TITLE,
  );
  const [isSavingLessonsTitle, setIsSavingLessonsTitle] = useState(false);
  const [lessonsAutoSync, setLessonsAutoSync] = useState(false);
  const [lessonsEnabled, setLessonsEnabled] = useState(true);
  const [lessonsAlertConfig, setLessonsAlertConfig] =
    useState<CalendarAlertConfig>({
      alertType: "none",
      customMinutes: 15,
    });
  const [lastLessonsSyncTime, setLastLessonsSyncTime] = useState<number | null>(
    null,
  );

  // Stato Calendario Treni
  const [trainsTitle, setTrainsTitle] = useState(
    DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE,
  );
  const [trainsTitleInput, setTrainsTitleInput] = useState(
    DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE,
  );
  const [isSavingTrainsTitle, setIsSavingTrainsTitle] = useState(false);
  const [trainsAutoSync, setTrainsAutoSync] = useState(false);
  const [trainsEnabled, setTrainsEnabled] = useState(true);
  const [trainsAlertConfig, setTrainsAlertConfig] =
    useState<CalendarAlertConfig>({
      alertType: "none",
      customMinutes: 15,
    });
  const [lastTrainsSyncTime, setLastTrainsSyncTime] = useState<number | null>(
    null,
  );

  // Stato Calendario Treni Ritorno
  const [trainsSeparateReturn, setTrainsSeparateReturn] = useState(false);
  const [trainsReturnTitle, setTrainsReturnTitle] = useState(
    DEFAULT_TRAIN_RETURN_CALENDAR_TITLE,
  );
  const [trainsReturnTitleInput, setTrainsReturnTitleInput] = useState(
    DEFAULT_TRAIN_RETURN_CALENDAR_TITLE,
  );
  const [isSavingTrainsReturnTitle, setIsSavingTrainsReturnTitle] =
    useState(false);

  // Colori live dei calendari (tema coordinato o personalizzati da Apple Calendar)
  const [lessonsColor, setLessonsColor] = useState(theme.primary);
  const [trainsColor, setTrainsColor] = useState(
    getThemeCalendarDefaultColor("trains", theme.primary),
  );
  const [trainsReturnColor, setTrainsReturnColor] = useState(
    getThemeCalendarDefaultColor("trains_return", theme.primary),
  );
  const [lessonsHasCustomColor, setLessonsHasCustomColor] = useState(false);
  const [trainsHasCustomColor, setTrainsHasCustomColor] = useState(false);
  const [trainsReturnHasCustomColor, setTrainsReturnHasCustomColor] =
    useState(false);

  const themePrimaryRef = useRef(theme.primary);
  useEffect(() => {
    themePrimaryRef.current = theme.primary;
  }, [theme.primary]);

  const calendarScrollRef = useRef<ScrollView>(null);
  const calendarModalVisibleRef = useRef(false);
  useEffect(() => {
    calendarModalVisibleRef.current = calendarModalVisible;
  }, [calendarModalVisible]);

  const syncCalendarMetadataState = useCallback(
    async (
      primaryOverride?: string,
      options?: { pullExternal?: boolean; syncInputs?: boolean },
    ) => {
      const basePrimary = primaryOverride || themePrimaryRef.current;
      const shouldPull = options?.pullExternal ?? true;
      const shouldSyncInputs = options?.syncInputs ?? false;

      if (shouldPull) {
        await pullExternalAppleCalendarChanges(basePrimary).catch(() => {});
      }

      const [
        lTitle,
        tSepRet,
        tRetTitle,
        lColor,
        tColor,
        tRetColor,
        lCustom,
        tCustom,
        tRetCustom,
        lEnabled,
        tEnabled,
        lAuto,
        tAuto,
        lastL,
        lastT,
      ] = await Promise.all([
        getCalendarTitle("lessons"),
        getTrainSeparateReturn(),
        getCalendarTitle("trains_return"),
        getCalendarColor("lessons", basePrimary),
        getCalendarColor("trains", basePrimary),
        getCalendarColor("trains_return", basePrimary),
        hasCustomCalendarColor("lessons"),
        hasCustomCalendarColor("trains"),
        hasCustomCalendarColor("trains_return"),
        getCalendarEnabled("lessons"),
        getCalendarEnabled("trains"),
        getCalendarAutoSync("lessons"),
        getCalendarAutoSync("trains"),
        getLastCalendarSync("lessons"),
        getLastCalendarSync("trains"),
      ]);
      const resolvedTrainsTitle = await getCalendarTitle("trains", tSepRet);

      setLessonsTitle(lTitle);
      setTrainsTitle(resolvedTrainsTitle);
      setTrainsSeparateReturn(tSepRet);
      setTrainsReturnTitle(tRetTitle);
      if (shouldSyncInputs || !calendarModalVisibleRef.current) {
        setLessonsTitleInput(lTitle);
        setTrainsTitleInput(resolvedTrainsTitle);
        setTrainsReturnTitleInput(tRetTitle);
      }

      setLessonsColor(lColor);
      setTrainsColor(tColor);
      setTrainsReturnColor(tRetColor);
      setLessonsHasCustomColor(lCustom);
      setTrainsHasCustomColor(tCustom);
      setTrainsReturnHasCustomColor(tRetCustom);
      setLessonsEnabled(lEnabled);
      setTrainsEnabled(tEnabled);
      setLessonsAutoSync(lAuto);
      setTrainsAutoSync(tAuto);
      setLastLessonsSyncTime(lastL);
      setLastTrainsSyncTime(lastT);
      setLastCalendarSyncTime(Math.max(lastL || 0, lastT || 0) || null);
    },
    [],
  );

  // Riallinea solo i colori visualizzati in UI quando ThemeContext cambia effettivamente tema
  // (evita la lettura ridondante al primo mount già coperta da loadProfileData)
  const isSettingsFocused = useIsFocused();
  const isSettingsFocusedRef = useRef(isSettingsFocused);
  useEffect(() => {
    isSettingsFocusedRef.current = isSettingsFocused;
  }, [isSettingsFocused]);

  const prevSyncedThemePrimaryRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevSyncedThemePrimaryRef.current === null) {
      prevSyncedThemePrimaryRef.current = theme.primary;
      return;
    }
    if (prevSyncedThemePrimaryRef.current === theme.primary) return;
    prevSyncedThemePrimaryRef.current = theme.primary;
    syncCalendarMetadataState(theme.primary, {
      pullExternal: false,
      syncInputs: false,
    }).catch(() => {});
  }, [theme.primary, syncCalendarMetadataState]);

  // Quando l'utente torna in StudICI mentre la schermata Profilo è attiva
  // o riceve un aggiornamento esterno di configurazione, riallinea subito nomi e colori.
  useEffect(() => {
    const subAppState = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && isSettingsFocusedRef.current) {
        syncCalendarMetadataState(undefined, {
          pullExternal: true,
          syncInputs: true,
        }).catch(() => {});
      }
    });
    const unsubscribeConfig = subscribeToCalendarConfigChanges(() => {
      syncCalendarMetadataState(undefined, {
        pullExternal: false,
        syncInputs: false,
      }).catch(() => {});
    });
    return () => {
      subAppState.remove();
      unsubscribeConfig();
    };
  }, [syncCalendarMetadataState]);
  const [isDeletingCalendar, setIsDeletingCalendar] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [restoreCodeInput, setRestoreCodeInput] = useState("");
  const [iCloudAutoSync, setICloudAutoSync] = useState(false);
  const [pairedDevices, setPairedDevices] =
    useState<PairedDevicesStatus | null>(null);
  const [commuterConfig, setCommuterConfig] = useState<CommuterConfig | null>(
    null,
  );
  const [commuterModalVisible, setCommuterModalVisible] = useState(false);
  const [alarmSettings, setAlarmSettings] = useState<AlarmSettings>(
    DEFAULT_ALARM_SETTINGS,
  );
  const [alarmsModalVisible, setAlarmsModalVisible] = useState(false);
  const [themeSectionExpanded, setThemeSectionExpanded] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // Stati Dati Studente (Matricola & Email)
  const [studentInfo, setStudentInfo] = useState<StudentInfo>({
    matricola: "",
    email: "",
    updatedAt: 0,
  });
  const [studentModalVisible, setStudentModalVisible] = useState(false);
  const [tempMatricola, setTempMatricola] = useState("");
  const [tempEmail, setTempEmail] = useState("");
  const [isStudentInfoHidden, setIsStudentInfoHidden] = useState(false);

  const handleToggleStudentInfoHidden = useCallback(() => {
    setIsStudentInfoHidden((prev) => {
      const next = !prev;
      AsyncStorage.setItem("@studici_student_info_hidden", String(next)).catch(
        () => {},
      );
      return next;
    });
  }, []);

  // Stati Documenti e Link da conservare (Lista modale, Batch aggiunta, Dettaglio modifica)
  const [savedDocs, setSavedDocs] = useState<SavedDocument[]>([]);
  const [docsListModalVisible, setDocsListModalVisible] = useState(false);
  const [batchDrafts, setBatchDrafts] = useState<BatchDraftItem[]>([]);
  const [batchAddModalVisible, setBatchAddModalVisible] = useState(false);
  const [editingDoc, setEditingDoc] = useState<SavedDocument | null>(null);
  const [editDraft, setEditDraft] = useState<BatchDraftItem>({
    tempId: "",
    type: "link",
    title: "",
    url: "",
    note: "",
  });
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<
    (SavedDocument & { resolvedUri: string | null }) | null
  >(null);

  // Note e Promemoria
  const [notesRegistryModalVisible, setNotesRegistryModalVisible] =
    useState(false);
  const [notesSummary, setNotesSummary] = useState({ total: 0, reminders: 0 });

  useEffect(() => {
    const updateSummary = async () => {
      const list = await getNotes();
      setNotesSummary({
        total: list.length,
        reminders: list.filter((n) => n.reminderEnabled).length,
      });
    };
    updateSummary();
    const unsub = subscribeToNotesChanges(() => {
      updateSummary();
    });
    return unsub;
  }, []);

  useEffect(() => {
    checkForAppUpdate().then((info) => setAppUpdate(info));
  }, []);

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    const info = await checkForAppUpdate();
    setAppUpdate(info);
    setCheckingUpdate(false);
    if (info.hasUpdate) {
      Alert.alert(
        "Aggiornamento Disponibile",
        `È disponibile la nuova versione v${info.latestVersion} (versione attuale: v${info.currentVersion}).`,
        [
          { text: "Più tardi", style: "cancel" },
          {
            text: "Aggiorna",
            style: "default",
            onPress: () =>
              Linking.openURL(info.htmlUrl || GITHUB_LATEST_RELEASE_URL),
          },
        ],
      );
    } else {
      Alert.alert(
        "App aggiornata",
        `Hai già installato l'ultima versione disponibile (v${info.currentVersion}).`,
        [{ text: "OK" }],
      );
    }
  };

  const { width: windowWidth } = useWindowDimensions();
  const [measuredCardWidth, setMeasuredCardWidth] = useState<number>(0);
  const themeCardWidth =
    measuredCardWidth > 0 ? measuredCardWidth : Math.max(windowWidth - 32, 280);

  const [docContainerWidth, setDocContainerWidth] = useState<number>(0);
  const docCardWidth =
    docContainerWidth > 0 ? docContainerWidth : Math.max(windowWidth - 32, 280);

  const themeMenuActions = useMemo(
    () =>
      availableThemes.map((t) => ({
        id: t.id,
        title: t.name,
        image: "circle.fill" as const,
        imageColor: t.primary,
        state: (t.id === themeId ? "on" : "off") as "on" | "off",
      })),
    [availableThemes, themeId],
  );

  const dynamicBgMenuActions = useMemo(
    () =>
      DYNAMIC_BACKGROUND_OPTIONS.map((opt) => ({
        id: opt.id,
        title: opt.name,
        subtitle: opt.description,
        image: opt.sfSymbol,
        imageColor: opt.id === "off" ? "#8e8e93" : theme.accent,
        state: (opt.id === dynamicBackground ? "on" : "off") as "on" | "off",
      })),
    [dynamicBackground, theme.accent],
  );

  const activeDynamicBgOption = useMemo(
    () =>
      DYNAMIC_BACKGROUND_OPTIONS.find((o) => o.id === dynamicBackground) ||
      DYNAMIC_BACKGROUND_OPTIONS[0],
    [dynamicBackground],
  );

  const readAndApplyCalendarSettings = useCallback(async () => {
    const [
      lastL,
      lastT,
      lTitle,
      tSepRet,
      tRetTitle,
      lAuto,
      tAuto,
      lEnabled,
      tEnabled,
      lAlert,
      tAlert,
      lColor,
      tColor,
      tRetColor,
      lCustomColor,
      tCustomColor,
      tRetCustomColor,
    ] = await Promise.all([
      getLastCalendarSync("lessons"),
      getLastCalendarSync("trains"),
      getCalendarTitle("lessons"),
      getTrainSeparateReturn(),
      getCalendarTitle("trains_return"),
      getCalendarAutoSync("lessons"),
      getCalendarAutoSync("trains"),
      getCalendarEnabled("lessons"),
      getCalendarEnabled("trains"),
      getCalendarAlertConfig("lessons"),
      getCalendarAlertConfig("trains"),
      getCalendarColor("lessons", themePrimaryRef.current),
      getCalendarColor("trains", themePrimaryRef.current),
      getCalendarColor("trains_return", themePrimaryRef.current),
      hasCustomCalendarColor("lessons"),
      hasCustomCalendarColor("trains"),
      hasCustomCalendarColor("trains_return"),
    ]);

    const resolvedTrainsTitle = await getCalendarTitle("trains", tSepRet);

    setLastCalendarSyncTime(Math.max(lastL || 0, lastT || 0) || null);
    setLastLessonsSyncTime(lastL);
    setLastTrainsSyncTime(lastT);
    setLessonsTitle(lTitle);
    setLessonsTitleInput(lTitle);
    setTrainsTitle(resolvedTrainsTitle);
    setTrainsTitleInput(resolvedTrainsTitle);
    setTrainsSeparateReturn(tSepRet);
    setTrainsReturnTitle(tRetTitle);
    setTrainsReturnTitleInput(tRetTitle);
    setLessonsAutoSync(lAuto);
    setTrainsAutoSync(tAuto);
    setLessonsEnabled(lEnabled);
    setTrainsEnabled(tEnabled);
    setLessonsAlertConfig(lAlert);
    setTrainsAlertConfig(tAlert);
    setLessonsColor(lColor);
    setTrainsColor(tColor);
    setTrainsReturnColor(tRetColor);
    setLessonsHasCustomColor(lCustomColor);
    setTrainsHasCustomColor(tCustomColor);
    setTrainsReturnHasCustomColor(tRetCustomColor);
  }, []);

  const lastSettingsCalPullRef = useRef<number>(0);

  const loadProfileData = useCallback(async (options?: { includeNetwork?: boolean }) => {
    const includeNetwork = options?.includeNetwork ?? true;
    try {
      // 1. Lettura iniziale e lancio parallelo di tutte le fonti locali da AsyncStorage (0 attese di rete)
      const storedPairs = await AsyncStorage.multiGet([
        "selectedDegreeUrl",
        "selectedDegreeName",
        "selectedDegreeClassName",
        "defaultTabUrl",
        "@studici_student_info_hidden",
      ]);
      const storedMap = Object.fromEntries(storedPairs);
      const storedUrl = storedMap["selectedDegreeUrl"] || null;
      const storedName = storedMap["selectedDegreeName"] || "";
      const storedClassName = storedMap["selectedDegreeClassName"] || "";
      const storedDefaultTab =
        (storedUrl
          ? await AsyncStorage.getItem(`defaultTabUrl_${storedUrl}`).catch(
              () => null,
            )
          : null) ||
        storedMap["defaultTabUrl"] ||
        null;
      const studentHiddenVal = storedMap["@studici_student_info_hidden"];

      // Allinea eventuali modifiche esterne Apple Calendar (throttled 30s per evitare IPC ad ogni cambio tab)
      if (includeNetwork && Date.now() - lastSettingsCalPullRef.current >= 30_000) {
        lastSettingsCalPullRef.current = Date.now();
        pullExternalAppleCalendarChanges(themePrimaryRef.current)
          .then((res) => {
            if (res?.updated) {
              readAndApplyCalendarSettings().catch(() => {});
            }
          })
          .catch(() => {});
      }

      const [
        localTabs,
        attList,
        cloudId,
        lastCloud,
        icloudEnabled,
        commConfig,
        alarmCfg,
        student,
        docs,
        calReady,
      ] = await Promise.all([
        storedUrl ? getCachedTabs(storedUrl) : Promise.resolve([]),
        getAttendanceRecords(storedUrl || undefined),
        getCloudSyncId(),
        getLastCloudSync(),
        getICloudAutoSyncEnabled(),
        getCommuterConfig(),
        getAlarmSettings(),
        getStudentInfo(),
        getSavedDocuments(),
        readAndApplyCalendarSettings().then(() => true),
      ]);

      // Batch unico di aggiornamento UI per profilo, canali, presenze e impostazioni locali
      setDegreeUrl(storedUrl);
      setDegreeName(storedName);
      setDegreeClassName(storedClassName);
      setDefaultTabUrl(storedDefaultTab);
      if (localTabs && localTabs.length > 0) {
        setAvailableTabs(localTabs);
      }
      setAttendanceRecords(attList);
      setAttendanceStats(getAttendanceStats(attList));
      setCloudSyncId(cloudId);
      setLastCloudSyncTime(lastCloud);
      setICloudAutoSync(icloudEnabled);
      setCommuterConfig(commConfig);
      setAlarmSettings(alarmCfg);
      setStudentInfo(student);
      setSavedDocs(docs);
      if (studentHiddenVal !== null && studentHiddenVal !== undefined) {
        setIsStudentInfoHidden(studentHiddenVal === "true");
      }
      void calReady;

      if (!includeNetwork) return;

      uploadPendingFiles().catch(() => {});

      // 2. Aggiornamenti silenti di rete in BACKGROUND (completamente asincroni, zero ritardi per l'utente)
      getPairedDevicesInfo()
        .then((pairs) => {
          if (pairs) setPairedDevices(pairs);
        })
        .catch(() => {});

      ensureDeviceRegisteredInCloud().catch(() => {});

      if (storedUrl && (!localTabs || localTabs.length === 0)) {
        fetchTabs(storedUrl)
          .then((tabs) => {
            if (tabs && tabs.length > 0) setAvailableTabs(tabs);
          })
          .catch(() => {});
      }

      if (degreesLengthRef.current === 0) {
        fetchDegrees()
          .then((degList) => {
            if (degList && degList.length > 0) setDegrees(degList);
          })
          .catch(() => {});
      }
    } catch (e) {
      console.error("Errore caricamento profilo:", e);
    }
  }, [readAndApplyCalendarSettings]);

  // Pre-idrata lo stato locale al mount iniziale (lazy: false, 0 byte di rete)
  // così il primo ingresso nella tab "Profilo" è istantaneo e già popolato.
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProfileData({ includeNetwork: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadProfileData]);

  useFocusEffect(
    useCallback(() => {
      loadProfileData({ includeNetwork: true });
    }, [loadProfileData]),
  );

  useEffect(() => {
    const unsubscribe = subscribeToLiveSync((status, updated) => {
      setPairedDevices(status);
      getCloudSyncId().then(setCloudSyncId);
      getLastCloudSync().then(setLastCloudSyncTime);
      getICloudAutoSyncEnabled().then(setICloudAutoSync);
      if (updated) {
        loadProfileData();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [loadProfileData]);

  // Sincronizzazione istantanea in tempo reale del Registro Presenze
  useEffect(() => {
    const unsubAtt = subscribeToAttendanceChanges(async () => {
      try {
        const currentUrl = await AsyncStorage.getItem("selectedDegreeUrl");
        const attList = await getAttendanceRecords(currentUrl || undefined);
        setAttendanceRecords((prev) => {
          if (
            prev.length === attList.length &&
            prev.every((r, idx) => r.id === attList[idx]?.id)
          ) {
            return prev;
          }
          setAttendanceStats(getAttendanceStats(attList));
          return attList;
        });
      } catch (e) {
        console.warn("Errore aggiornamento reattivo presenze:", e);
      }
    });
    return () => {
      unsubAtt();
    };
  }, []);

  useEffect(() => {
    const unsubAlarms = subscribeToAlarmChanges((nextSettings) => {
      setAlarmSettings(nextSettings);
    });
    const unsubStudent = subscribeToStudentInfoChanges(async () => {
      const s = await getStudentInfo();
      setStudentInfo(s);
    });
    const unsubDocs = subscribeToSavedDocumentsChanges(async () => {
      const d = await getSavedDocuments();
      setSavedDocs(d);
    });
    return () => {
      unsubAlarms();
      unsubStudent();
      unsubDocs();
    };
  }, []);

  const handleOpenDocumentUrl = useCallback(async (urlStr: string) => {
    try {
      let clean = urlStr.trim();
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(clean)) {
        clean = `https://${clean}`;
      }
      const canOpen = await Linking.canOpenURL(clean);
      if (canOpen) {
        await Linking.openURL(clean);
      } else {
        Alert.alert("Link non valido", `Impossibile aprire l'URL: ${clean}`);
      }
    } catch (e: any) {
      Alert.alert(
        "Errore apertura",
        e?.message || "Impossibile aprire il link.",
      );
    }
  }, []);

  const handleOpenItem = useCallback(
    async (doc: SavedDocument) => {
      try {
        if (doc.type === "link" && doc.url) {
          await handleOpenDocumentUrl(doc.url);
        } else if (doc.type === "file") {
          // 1) copia locale (anche dopo cambio container iOS); 2) altrimenti scarica dal cloud
          const localUri = await resolveSavedFileUri(doc.fileUri);
          const canPreviewInApp = Platform.OS === "ios" && Boolean(getSafeWebView());

          if (!localUri && !doc.cloudChunks) {
            if (doc.url) {
              await handleOpenDocumentUrl(doc.url);
            } else {
              Alert.alert(
                doc.title,
                "Il file non è disponibile su questo dispositivo né sul cloud. Aprilo sul dispositivo in cui è stato aggiunto per sincronizzarlo.",
              );
            }
            return;
          }

          if (canPreviewInApp) {
            // Anteprima nativa subito: se serve, il download dal cloud avviene con lo spinner già visibile
            setViewerDoc({ ...doc, resolvedUri: localUri });
          }
          let finalUri = localUri;
          if (!finalUri) {
            finalUri = await downloadCloudFileForDoc(doc);
            if (!finalUri) {
              setViewerDoc(null);
              Alert.alert(
                "Download non riuscito",
                "Impossibile scaricare il file dal cloud. Controlla la connessione e riprova.",
              );
              return;
            }
            if (canPreviewInApp) {
              setViewerDoc({ ...doc, resolvedUri: finalUri });
            }
          }
          if (!canPreviewInApp) {
            if (await Sharing.isAvailableAsync()) {
              await Sharing.shareAsync(finalUri, {
                mimeType: doc.mimeType,
                dialogTitle: doc.title,
              });
            } else {
              await Linking.openURL(finalUri);
            }
          }
        } else if (doc.type === "note") {
          Alert.alert(doc.title, doc.note || "(Nessun testo)", [
            { text: "Chiudi", style: "cancel" },
            {
              text: "Copia testo",
              onPress: async () => {
                if (doc.note) {
                  await Clipboard.setStringAsync(doc.note);
                  Alert.alert(
                    "Copiato",
                    "Testo della nota copiato negli appunti.",
                  );
                }
              },
            },
          ]);
        }
      } catch (err: any) {
        Alert.alert(
          "Errore apertura",
          err?.message || "Impossibile aprire l'elemento.",
        );
      }
    },
    [handleOpenDocumentUrl],
  );

  const handleDeleteDocDirectly = useCallback(
    async (docId: string, title?: string) => {
      try {
        await deleteSavedDocument(docId);
        const updated = await getSavedDocuments();
        setSavedDocs(updated);
      } catch (err: any) {
        Alert.alert(
          "Errore eliminazione",
          err?.message || "Impossibile eliminare l'elemento.",
        );
      }
    },
    [],
  );

  const handleOpenAddBatchModal = useCallback(() => {
    setBatchDrafts([
      {
        tempId: `draft_${Date.now()}_0`,
        type: "link",
        title: "",
        url: "",
        note: "",
      },
    ]);
    setBatchAddModalVisible(true);
  }, []);

  const handleAddBatchSlot = useCallback(() => {
    setBatchDrafts((prev) => [
      ...prev,
      {
        tempId: `draft_${Date.now()}_${prev.length}`,
        type: "link",
        title: "",
        url: "",
        note: "",
      },
    ]);
  }, []);

  const handleRemoveBatchSlot = useCallback((tempId: string) => {
    setBatchDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  }, []);

  const handleUpdateDraft = useCallback(
    (tempId: string, field: keyof BatchDraftItem, value: any) => {
      setBatchDrafts((prev) =>
        prev.map((d) => (d.tempId === tempId ? { ...d, [field]: value } : d)),
      );
    },
    [],
  );

  const handlePickFileForDraft = useCallback(async (tempId: string) => {
    try {
      const DocumentPicker = getSafeDocumentPicker();
      if (
        !DocumentPicker ||
        typeof DocumentPicker.getDocumentAsync !== "function"
      ) {
        Alert.alert(
          "Selezione file non disponibile",
          "La selezione diretta di file dalla memoria del dispositivo richiede una nuova build di sviluppo (eas build / npx expo run:ios|android). Installa l'ultima build per abilitare il caricamento.",
          [{ text: "OK" }],
        );
        return;
      }

      const res = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const file = res.assets[0];
      if (file.size && file.size > MAX_CLOUD_FILE_BYTES) {
        Alert.alert(
          "File molto grande",
          "Il file supera i 10 MB: resterà solo su questo dispositivo e non sarà sincronizzato sugli altri. Per condividerlo su più dispositivi usa un link (es. Drive).",
        );
      }
      const permanentUri = await persistPickedFile(file.uri, file.name);

      setBatchDrafts((prev) =>
        prev.map((d) => {
          if (d.tempId !== tempId) return d;
          return {
            ...d,
            fileName: file.name,
            fileUri: permanentUri,
            fileSize: file.size,
            mimeType: file.mimeType || undefined,
            title: d.title.trim()
              ? d.title
              : file.name.replace(/\.[^/.]+$/, ""),
          };
        }),
      );
    } catch (err: any) {
      Alert.alert(
        "Errore selezione file",
        err?.message || "Impossibile caricare il file dal dispositivo.",
      );
    }
  }, []);

  const handleSaveBatchDrafts = useCallback(async () => {
    const validDrafts = batchDrafts.filter((d) => {
      if (d.type === "link")
        return d.url.trim().length > 0 || d.title.trim().length > 0;
      if (d.type === "file") return !!d.fileUri || d.title.trim().length > 0;
      if (d.type === "note")
        return d.note.trim().length > 0 || d.title.trim().length > 0;
      return false;
    });

    if (validDrafts.length === 0) {
      Alert.alert(
        "Campi non compilati",
        "Inserisci almeno un link, un file o una nota prima di procedere.",
      );
      return;
    }

    const itemsToSave = validDrafts.map((d) => {
      let fallbackTitle = d.title.trim();
      if (!fallbackTitle) {
        if (d.type === "file" && d.fileName) fallbackTitle = d.fileName;
        else if (d.type === "link" && d.url)
          fallbackTitle =
            d.url.replace(/^https?:\/\//i, "").split("/")[0] || "Link";
        else if (d.type === "note")
          fallbackTitle = d.note.slice(0, 30) || "Nota";
        else fallbackTitle = "Elemento";
      }

      return {
        type: d.type,
        title: fallbackTitle,
        url: d.type === "link" ? (d.url ? d.url.trim() : undefined) : undefined,
        fileName: d.type === "file" ? d.fileName : undefined,
        fileUri: d.type === "file" ? d.fileUri : undefined,
        fileSize: d.type === "file" ? d.fileSize : undefined,
        mimeType: d.type === "file" ? d.mimeType : undefined,
        note: d.note.trim() || undefined,
      };
    });

    try {
      await saveSavedDocumentsBatch(itemsToSave);
      const updated = await getSavedDocuments();
      setSavedDocs(updated);
      setBatchAddModalVisible(false);
      setBatchDrafts([]);
    } catch (err: any) {
      Alert.alert(
        "Errore salvataggio",
        err?.message || "Impossibile salvare gli elementi.",
      );
    }
  }, [batchDrafts]);

  const handleOpenEditModal = useCallback((doc: SavedDocument) => {
    setEditingDoc(doc);
    setEditDraft({
      tempId: doc.id,
      type: doc.type,
      title: doc.title,
      url: doc.url || "",
      fileName: doc.fileName,
      fileUri: doc.fileUri,
      fileSize: doc.fileSize,
      mimeType: doc.mimeType,
      note: doc.note || "",
    });
    setEditModalVisible(true);
  }, []);

  const handleCloseEditModal = useCallback(() => {
    setEditModalVisible(false);
    setEditingDoc(null);
  }, []);

  const editModalDismissRef = useRef<(() => void) | null>(null);

  const handlePickFileForEditDraft = useCallback(async () => {
    try {
      const DocumentPicker = getSafeDocumentPicker();
      if (
        !DocumentPicker ||
        typeof DocumentPicker.getDocumentAsync !== "function"
      ) {
        Alert.alert(
          "Selezione file non disponibile",
          "La selezione diretta di file dalla memoria del dispositivo richiede una nuova build di sviluppo (eas build / npx expo run:ios|android). Installa l'ultima build per abilitare il caricamento.",
          [{ text: "OK" }],
        );
        return;
      }

      const res = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const file = res.assets[0];
      if (file.size && file.size > MAX_CLOUD_FILE_BYTES) {
        Alert.alert(
          "File molto grande",
          "Il file supera i 10 MB: resterà solo su questo dispositivo e non sarà sincronizzato sugli altri. Per condividerlo su più dispositivi usa un link (es. Drive).",
        );
      }
      const permanentUri = await persistPickedFile(file.uri, file.name);

      setEditDraft((prev) => ({
        ...prev,
        fileName: file.name,
        fileUri: permanentUri,
        fileSize: file.size,
        mimeType: file.mimeType || undefined,
        title: prev.title.trim()
          ? prev.title
          : file.name.replace(/\.[^/.]+$/, ""),
      }));
    } catch (err: any) {
      Alert.alert(
        "Errore selezione file",
        err?.message || "Impossibile caricare il file dal dispositivo.",
      );
    }
  }, []);

  const handleDeleteEditingDoc = useCallback(() => {
    if (!editingDoc) return;
    Alert.alert(
      "Elimina elemento",
      `Vuoi davvero eliminare "${editingDoc.title}"?`,
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Elimina",
          style: "destructive",
          onPress: async () => {
            await deleteSavedDocument(editingDoc.id);
            const fresh = await getSavedDocuments();
            setSavedDocs(fresh);
            if (editModalDismissRef.current) {
              editModalDismissRef.current();
            } else {
              handleCloseEditModal();
            }
          },
        },
      ],
    );
  }, [editingDoc, handleCloseEditModal]);

  const handleSaveEditDoc = useCallback(async () => {
    if (!editingDoc) return;
    const fallbackTitle =
      editDraft.title.trim() ||
      editDraft.fileName ||
      (editDraft.url
        ? editDraft.url.replace(/^https?:\/\//i, "").split("/")[0]
        : "") ||
      editingDoc.title;

    await saveSavedDocument({
      id: editingDoc.id,
      type: editDraft.type,
      title: fallbackTitle,
      url:
        editDraft.type === "link"
          ? editDraft.url
            ? editDraft.url.trim()
            : undefined
          : undefined,
      fileName: editDraft.type === "file" ? editDraft.fileName : undefined,
      fileUri: editDraft.type === "file" ? editDraft.fileUri : undefined,
      fileSize: editDraft.type === "file" ? editDraft.fileSize : undefined,
      mimeType: editDraft.type === "file" ? editDraft.mimeType : undefined,
      note:
        editDraft.type === "note"
          ? editDraft.note.trim() || undefined
          : undefined,
    });
    const updated = await getSavedDocuments();
    setSavedDocs(updated);
    setEditModalVisible(false);
    setEditingDoc(null);
  }, [editingDoc, editDraft]);

  const handleCopyDocLink = useCallback(async (doc: SavedDocument) => {
    if (!doc.url) return;
    await Clipboard.setStringAsync(doc.url);
    Alert.alert("Link copiato", "Il link è stato copiato negli appunti.");
  }, []);

  const selectDegree = async (degree: Degree) => {
    setCourseModalVisible(false);

    try {
      // 1. Controlla se il corso è già presente in cache locale (download effettuato in precedenza)
      const cacheKey = `allSchedules_v8_${degree.url}`;
      const cachedRaw = await AsyncStorage.getItem(cacheKey);

      if (cachedRaw) {
        let cachedData: {
          tabs?: Tab[];
          schedules?: Record<string, any>;
        } | null = null;
        try {
          cachedData = JSON.parse(cachedRaw);
        } catch {}

        if (
          cachedData &&
          Array.isArray(cachedData.tabs) &&
          cachedData.tabs.length > 0
        ) {
          const tabs = cachedData.tabs;
          const savedTabForDegree = await AsyncStorage.getItem(
            `defaultTabUrl_${degree.url}`,
          );
          const activeTabObj =
            (savedTabForDegree &&
              tabs.find((t) => t.url === savedTabForDegree)) ||
            tabs[0] ||
            null;
          const activeTab = activeTabObj?.url || null;

          // Salva istantaneamente i parametri del corso selezionato
          await AsyncStorage.multiSet([
            ["selectedDegreeUrl", degree.url],
            ["selectedDegreeName", degree.name],
            ["selectedDegreeClassName", degree.className || ""],
          ]);
          await saveCourseDefaultTabPreference(
            degree.url,
            activeTab,
            activeTabObj?.name,
          );
          invalidateViaggioStartupSnapshot();
          notifyCourseConfigChanged();
          notifyDegreeChanged(degree.url, degree.name);

          setDegreeUrl(degree.url);
          setDegreeName(degree.name);
          setDegreeClassName(degree.className || "");
          setDefaultTabUrl(activeTab);
          setAvailableTabs(tabs);
          setDownloadingCourse(null);

          // Ricarica le presenze e i dati del profilo per la facoltà appena attivata
          loadProfileData();

          // Esegui la verifica orari ordinaria in background (senza attese o blocchi UI)
          checkCourseUpdates(degree.url)
            .then(async (checkRes) => {
              if (checkRes.hasChanges) {
                console.log(
                  "Verifica ordinaria: rilevate variazioni per il corso",
                  degree.name,
                );
                fetchAllCourseData(degree.url, true, undefined, {
                  changedTabUrls: checkRes.changedTabUrls,
                  preloadedHtmlByUrl: checkRes.preloadedHtmlByUrl,
                }).catch(() => {});
              }
            })
            .catch(() => {});

          router.replace("/");
          return;
        }
      }

      // 2. Se non è presente in cache, scarica per la prima volta
      setDownloadingCourse(degree);
      setDownloadProgressText("Preparazione e analisi canali...");

      const { tabs } = await fetchAllCourseData(
        degree.url,
        false,
        (stepMsg) => {
          setDownloadProgressText(stepMsg);
        },
      );

      await AsyncStorage.setItem("selectedDegreeUrl", degree.url);
      await AsyncStorage.setItem("selectedDegreeName", degree.name);
      if (degree.className) {
        await AsyncStorage.setItem("selectedDegreeClassName", degree.className);
      }

      const savedTabForDegree = await AsyncStorage.getItem(
        `defaultTabUrl_${degree.url}`,
      );
      const firstTabObj =
        (savedTabForDegree && tabs?.find((t) => t.url === savedTabForDegree)) ||
        (tabs && tabs[0] ? tabs[0] : null);
      const firstTab = firstTabObj ? firstTabObj.url : null;
      await saveCourseDefaultTabPreference(
        degree.url,
        firstTab,
        firstTabObj?.name,
      );
      invalidateViaggioStartupSnapshot();
      notifyCourseConfigChanged();
      notifyDegreeChanged(degree.url, degree.name);

      setDegreeUrl(degree.url);
      setDegreeName(degree.name);
      setDegreeClassName(degree.className || "");
      setDefaultTabUrl(firstTab);
      setAvailableTabs(tabs);
      setDownloadingCourse(null);

      loadProfileData();

      if (tabs && tabs.length > 1) {
        const match = tabs.find((t) => t.url === firstTab) || tabs[0];
        setSelectedTabForSpecifiche(match || null);
        setChannelModalVisible(true);
      } else {
        router.replace("/");
      }
    } catch (err) {
      console.error("Errore durante download nuovo corso:", err);
      setDownloadingCourse(null);
      Alert.alert(
        "Errore di Connessione",
        "Impossibile scaricare i dati del corso dal sito Sapienza. Controlla la tua connessione e riprova.",
        [{ text: "OK" }],
      );
    }
  };

  const selectDefaultTab = async (tab: Tab) => {
    setDefaultTabUrl(tab.url);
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
    await AsyncStorage.multiSet(pairs);
    invalidateViaggioStartupSnapshot();
    notifyCourseConfigChanged();
    notifyDegreeChanged(degreeUrl, degreeName || undefined);
    setChannelModalVisible(false);
    refreshCommuterAlarmsInBackground(true).catch(() => {});
  };

  const clearCacheAndReload = async () => {
    if (!degreeUrl) return;
    try {
      const dummyDegree: Degree = {
        name: degreeName || "Corso di Laurea",
        url: degreeUrl,
        className: "",
      };
      setDownloadingCourse(dummyDegree);
      setDownloadProgressText("Svuotamento cache e aggiornamento...");

      const allKeys = await AsyncStorage.getAllKeys();
      const keysToKeep = [
        "selectedDegreeUrl",
        "selectedDegreeName",
        "selectedDegreeClassName",
        "defaultTabUrl",
      ];
      const cacheKeys = allKeys.filter((k) => !keysToKeep.includes(k));
      await AsyncStorage.multiRemove(cacheKeys);
      clearScraperMemoryCache();

      const { tabs } = await fetchAllCourseData(degreeUrl, true, (stepMsg) => {
        setDownloadProgressText(stepMsg);
      });
      setAvailableTabs(tabs);
      invalidateViaggioStartupSnapshot();
      notifyCourseConfigChanged();
      notifyDegreeChanged(degreeUrl, degreeName || undefined);
      setDownloadingCourse(null);

      Alert.alert(
        "Cache Aggiornata",
        "Orari e aule di tutti i canali sono stati riscaricati dal sito Sapienza.",
        [{ text: "OK", onPress: () => router.replace("/") }],
      );
    } catch (e) {
      console.error(e);
      setDownloadingCourse(null);
      Alert.alert(
        "Errore",
        "Si è verificato un errore durante l'aggiornamento.",
      );
    }
  };

  const resetApp = async () => {
    Alert.alert(
      "Ripristina applicazione",
      "Sei sicuro di voler ripristinare l'applicazione? Perderai tutti i tuoi dati",
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Ripristina",
          style: "destructive",
          onPress: async () => {
            try {
              await resetAppCloudAndStorage();
            } finally {
              notifyAppReset();
              router.replace("/");
            }
          },
        },
      ],
    );
  };

  const handleOpenAttendanceModal = async () => {
    try {
      const currentUrl =
        degreeUrl || (await AsyncStorage.getItem("selectedDegreeUrl"));
      const attList = await getAttendanceRecords(currentUrl || undefined);
      setAttendanceRecords(attList);
      setAttendanceStats(getAttendanceStats(attList));
    } catch (e) {
      console.warn("Errore caricamento presenze per modale:", e);
    }
    setAttendanceModalVisible(true);
  };

  const handleOpenPastAttendance = () => {
    setAttendanceModalVisible(false);
    setTimeout(() => {
      setPastAttendanceModalVisible(true);
    }, 320);

    (async () => {
      try {
        const currentUrl =
          degreeUrl || (await AsyncStorage.getItem("selectedDegreeUrl"));
        if (currentUrl) {
          const [manuals, allCourseData, currentTabUrl] = await Promise.all([
            getManualEvents(currentUrl),
            fetchAllCourseData(currentUrl, false),
            selectedTabForSpecifiche?.url
              ? Promise.resolve(selectedTabForSpecifiche.url)
              : defaultTabUrl
                ? Promise.resolve(defaultTabUrl)
                : AsyncStorage.getItem(`defaultTabUrl_${currentUrl}`),
          ]);
          setPastAttendanceManualEvents(manuals);
          const activeTab = currentTabUrl || allCourseData.tabs[0]?.url;
          setPastAttendanceTabUrl(activeTab || null);
          if (activeTab && allCourseData.schedules[activeTab]) {
            setPastAttendanceSchedule(allCourseData.schedules[activeTab]);
          }
        }
      } catch (e) {
        console.warn("Errore caricamento dati per presenze passate:", e);
      }
    })();
  };

  const handleDeleteAttendanceDirect = async (record: AttendanceRecord) => {
    try {
      setAttendanceRecords((prev) => {
        const next = prev.filter((r) => r.id !== record.id);
        setAttendanceStats(getAttendanceStats(next));
        return next;
      });
      await deleteAttendanceRecord(record.id, degreeUrl || undefined);
      if (iCloudAutoSync) {
        syncWithICloudStorage().catch(() => {});
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteAttendance = (record: AttendanceRecord) => {
    Alert.alert(
      "Rimuovi Presenza",
      `Vuoi rimuovere la presenza per ${record.subject} del ${record.displayDate || record.date}?`,
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Rimuovi",
          style: "destructive",
          onPress: () => handleDeleteAttendanceDirect(record),
        },
      ],
    );
  };

  const handleClearAllAttendance = () => {
    Alert.alert(
      "Azzera registro presenze",
      "Sei sicuro di voler cancellare tutte le presenze registrate finora? Questa operazione non può essere annullata.",
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Azzera tutto",
          style: "destructive",
          onPress: async () => {
            if (Platform.OS === "ios") {
              LayoutAnimation.configureNext(
                LayoutAnimation.Presets.easeInEaseOut,
              );
            }
            await clearAllAttendance(degreeUrl || undefined);
            setAttendanceRecords([]);
            setAttendanceStats(getAttendanceStats([]));
            setAttendanceModalVisible(false);
            if (iCloudAutoSync) {
              syncWithICloudStorage().catch(() => {});
            }
          },
        },
      ],
    );
  };

  const renderAttendanceCardContent = (item: AttendanceRecord) => {
    const subjectColor = item.isManual
      ? getManualSubjectColor(item.subject)
      : getSubjectColor(item.subject);

    return (
      <>
        <View
          style={[
            styles.attendanceDateSquircle,
            {
              backgroundColor: `${subjectColor}18`,
              borderColor: `${subjectColor}40`,
            },
          ]}
        >
          <Text style={[styles.attendanceDayName, { color: subjectColor }]}>
            {item.dayName?.slice(0, 3).toUpperCase() || "GIORNO"}
          </Text>
          <Text style={styles.attendanceDateNum}>
            {item.displayDate?.split(" ")[0] || ""}
          </Text>
        </View>

        {/* Barra di accento colore materia */}
        <View
          style={[
            styles.attendanceAccentBar,
            { backgroundColor: subjectColor },
          ]}
        />

        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text
              style={[
                styles.attendanceHistorySubject,
                { flexShrink: 1, color: "#ffffff" },
              ]}
              numberOfLines={1}
            >
              {item.subject?.toUpperCase()}
            </Text>
            {item.isManual && (
              <View style={styles.manualAttendanceBadge}>
                <Text style={styles.manualAttendanceBadgeText}>MANUALE</Text>
              </View>
            )}
          </View>
          <View style={styles.attendanceTimeRow}>
            <Ionicons
              name="time-outline"
              size={13}
              color="#94a3b8"
              style={{ marginRight: 4 }}
            />
            <Text style={styles.attendanceHistoryTime}>
              {item.startTime} - {item.endTime} ({item.duration}h)
            </Text>
          </View>
          {item.room ? (
            <View style={styles.attendanceRoomRow}>
              <Ionicons
                name="location-outline"
                size={12}
                color={theme.accent}
                style={{ marginRight: 3 }}
              />
              <Text
                style={[styles.attendanceHistoryRoom, { color: theme.accent }]}
                numberOfLines={1}
              >
                {item.room}
              </Text>
            </View>
          ) : null}
        </View>
      </>
    );
  };

  /** Trasforma il nome della materia in Title Case compatto ed elegante per la legenda */
  const formatLegendSubject = (name: string): string => {
    if (!name) return "";
    const lowerWords = new Set([
      "di",
      "a",
      "da",
      "in",
      "con",
      "su",
      "per",
      "tra",
      "fra",
      "e",
      "ed",
      "del",
      "della",
      "dello",
      "degli",
      "delle",
      "dei",
    ]);
    return name
      .toLowerCase()
      .split(/\s+/)
      .map((word, idx) => {
        if (idx > 0 && lowerWords.has(word)) {
          return word;
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(" ");
  };

  /** Dashboard KPI presenze in stile moderno iOS (3 tile + barra Screen Time materie) */
  const renderAttendanceDashboard = (options?: { isModal?: boolean }) => {
    const isModal = Boolean(options?.isModal);
    const totalHours = attendanceStats?.totalHours || 0;
    const totalLessons = attendanceStats?.totalLessons || 0;
    const subjectsCount = attendanceStats?.subjectsCount || 0;
    const subjects = attendanceStats?.subjectStats || [];
    const hasRecords = attendanceRecords.length > 0;

    return (
      <TouchableOpacity
        style={[
          styles.attendanceDashboardCard,
          isModal && { marginBottom: 16 },
        ]}
        activeOpacity={isModal ? 1 : 0.75}
        onPress={isModal ? undefined : handleOpenAttendanceModal}
        disabled={isModal}
      >
        {!isModal && (
          <View style={styles.attendanceCardHeader}>
            <View
              style={[
                styles.attendanceCardHeaderIcon,
                {
                  backgroundColor: theme.subtle,
                  borderColor: theme.border,
                  borderWidth: StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={17}
                color={theme.accent}
              />
            </View>
            <Text style={styles.attendanceCardTitle}>Registro presenze</Text>
            <View style={{ flex: 1 }} />
            {hasRecords && (
              <View
                style={[
                  styles.attendanceCardBadgePill,
                  {
                    backgroundColor: theme.subtle,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.attendanceCardBadgeText,
                    { color: theme.accent },
                  ]}
                >
                  {attendanceRecords.length}{" "}
                  {attendanceRecords.length === 1 ? "lezione" : "lezioni"}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={14} color="#8e8e93" />
          </View>
        )}

        {/* 3 Metric Tiles iOS (Tutti grigi con micro-bordo uniforme) */}
        <View style={styles.kpiTilesRow}>
          {/* Tile 1: Frequenza */}
          <View style={styles.kpiTile}>
            <View style={styles.kpiTileHeader}>
              <Ionicons name="time-outline" size={12} color="#10b981" />
              <Text style={[styles.kpiTileLabel, { color: "#10b981" }]}>
                Frequenza
              </Text>
            </View>
            <Text style={styles.kpiTileValue}>
              {totalHours}
              <Text style={styles.kpiTileUnit}> h</Text>
            </Text>
            <Text style={styles.kpiTileSub}>ore totali</Text>
          </View>

          {/* Tile 2: Lezioni */}
          <View style={styles.kpiTile}>
            <View style={styles.kpiTileHeader}>
              <Ionicons name="checkmark-done" size={12} color="#0a84ff" />
              <Text style={[styles.kpiTileLabel, { color: "#0a84ff" }]}>
                Lezioni
              </Text>
            </View>
            <Text style={styles.kpiTileValue}>{totalLessons}</Text>
            <Text style={styles.kpiTileSub}>frequentate</Text>
          </View>

          {/* Tile 3: Materie */}
          <View style={styles.kpiTile}>
            <View style={styles.kpiTileHeader}>
              <Ionicons name="book" size={12} color="#bf5af2" />
              <Text style={[styles.kpiTileLabel, { color: "#bf5af2" }]}>
                Materie
              </Text>
            </View>
            <Text style={styles.kpiTileValue}>{subjectsCount}</Text>
            <Text style={styles.kpiTileSub}>distinte</Text>
          </View>
        </View>

        {/* Barra di distribuzione Screen Time per materia con lista dettagliata */}
        {hasRecords && totalHours > 0 && subjects.length > 0 && (
          <View style={styles.attendanceBreakdownContainer}>
            <View style={styles.breakdownBar}>
              {subjects.map((s, idx) => {
                const color = getSubjectColor(s.subject);
                return (
                  <View
                    key={s.subject}
                    style={{
                      flex: Math.max(1, s.hours),
                      backgroundColor: color,
                      marginRight: idx < subjects.length - 1 ? 2 : 0,
                      borderRadius: 1.5,
                    }}
                  />
                );
              })}
            </View>

            {/* Lista elegante Screen Time delle materie senza troncature */}
            <View style={styles.legendListContainer}>
              {(isModal || showAllDashboardSubjects
                ? subjects
                : subjects.slice(0, 3)
              ).map((s, idx, arr) => {
                const color = getSubjectColor(s.subject);
                return (
                  <View key={s.subject}>
                    <View style={styles.legendRowItem}>
                      <View
                        style={[styles.legendDot, { backgroundColor: color }]}
                      />
                      <Text style={styles.legendSubjectTitle} numberOfLines={1}>
                        {formatLegendSubject(s.subject)}
                      </Text>
                      <Text style={styles.legendHoursValue}>
                        {s.hours}
                        <Text style={styles.legendHoursUnit}>h</Text>
                      </Text>
                    </View>
                    {idx < arr.length - 1 && (
                      <View style={styles.legendDivider} />
                    )}
                  </View>
                );
              })}

              {!isModal && subjects.length > 3 && (
                <TouchableOpacity
                  style={styles.legendMoreRow}
                  activeOpacity={0.7}
                  onPress={(e) => {
                    e.stopPropagation();
                    setShowAllDashboardSubjects((prev) => !prev);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showAllDashboardSubjects
                      ? "Mostra meno materie"
                      : "Mostra tutte le materie"
                  }
                >
                  <Text style={styles.legendMoreText}>
                    {showAllDashboardSubjects
                      ? "Mostra meno"
                      : `+${subjects.length - 3} ${
                          subjects.length - 3 === 1
                            ? "altra materia"
                            : "altre materie"
                        }`}
                  </Text>
                  <Ionicons
                    name={
                      showAllDashboardSubjects ? "chevron-up" : "chevron-down"
                    }
                    size={11}
                    color="#71717a"
                    style={{ marginLeft: 4 }}
                  />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const openSourceWebsite = async () => {
    await WebBrowser.openBrowserAsync("https://ici.web.uniroma1.it/node/388");
  };

  const handleSyncCloud = async () => {
    setIsSyncingCloud(true);
    try {
      const res = await syncWithICloudStorage();
      const updatedPairs = await getPairedDevicesInfo();
      setPairedDevices(updatedPairs);
      if (res.success) {
        setLastCloudSyncTime(await getLastCloudSync());
        if (res.updated) await loadProfileData();
        Alert.alert("Sincronizzazione", res.message);
      } else {
        if (res.notPaired) {
          Alert.alert(
            "Nessun dispositivo Associato",
            "Copia il codice e inseriscilo sul secondo dispositivo per avviare la sincronizzazione.",
          );
        } else {
          Alert.alert("Sincronizzazione non riuscita", res.message);
        }
      }
    } catch {
      Alert.alert(
        "Errore",
        "Impossibile completare la sincronizzazione cloud.",
      );
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const openCalendarModal = () => {
    setLessonsTitleInput(lessonsTitle);
    setTrainsTitleInput(trainsTitle);
    setTrainsReturnTitleInput(trainsReturnTitle);
    calendarModalVisibleRef.current = true;
    setCalendarModalVisible(true);
    syncCalendarMetadataState(undefined, {
      pullExternal: true,
      syncInputs: true,
    }).catch(() => {});
  };

  const handleSelectTheme = async (nextThemeId: string) => {
    await setThemeId(nextThemeId);
    const nextTheme = availableThemes.find((t) => t.id === nextThemeId);
    if (nextTheme) {
      await updateAppleCalendarColor(nextTheme.primary, true).catch(() => {});
      await syncCalendarMetadataState(nextTheme.primary, {
        pullExternal: false,
        syncInputs: false,
      }).catch(() => {});
    }
  };

  const handleResetCalendarColor = async (target: CalendarType) => {
    await resetCalendarColorToTheme(target, theme.primary);
    await syncCalendarMetadataState(theme.primary, {
      pullExternal: false,
      syncInputs: false,
    });
  };

  const handleSaveLessonsTitle = async () => {
    const trimmed = lessonsTitleInput.trim();
    if (!trimmed) {
      Alert.alert(
        "Nome non valido",
        "Inserisci un nome valido per il calendario delle lezioni.",
      );
      return;
    }
    setIsSavingLessonsTitle(true);
    try {
      const res = await setCalendarTitle(trimmed, "lessons");
      setLessonsTitle(trimmed);
      setLessonsTitleInput(trimmed);
      if (lessonsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert("Nome salvato", res.message);
    } catch (err: any) {
      Alert.alert("Errore", err?.message || "Impossibile aggiornare il nome.");
    } finally {
      setIsSavingLessonsTitle(false);
    }
  };

  const handleResetLessonsTitle = async () => {
    setIsSavingLessonsTitle(true);
    try {
      await setCalendarTitle(DEFAULT_LESSONS_CALENDAR_TITLE, "lessons");
      setLessonsTitle(DEFAULT_LESSONS_CALENDAR_TITLE);
      setLessonsTitleInput(DEFAULT_LESSONS_CALENDAR_TITLE);
      if (lessonsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert(
        "Ripristinato",
        "Nome del calendario lezioni ripristinato a quello predefinito.",
      );
    } catch (err: any) {
      Alert.alert(
        "Errore",
        err?.message || "Impossibile ripristinare il nome.",
      );
    } finally {
      setIsSavingLessonsTitle(false);
    }
  };

  const handleSaveTrainsTitle = async () => {
    const trimmed = trainsTitleInput.trim();
    if (!trimmed) {
      Alert.alert(
        "Nome non valido",
        "Inserisci un nome valido per il calendario dei treni.",
      );
      return;
    }
    setIsSavingTrainsTitle(true);
    try {
      const res = await setCalendarTitle(trimmed, "trains");
      setTrainsTitle(trimmed);
      setTrainsTitleInput(trimmed);
      if (trainsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert("Nome salvato", res.message);
    } catch (err: any) {
      Alert.alert("Errore", err?.message || "Impossibile aggiornare il nome.");
    } finally {
      setIsSavingTrainsTitle(false);
    }
  };

  const handleResetTrainsTitle = async () => {
    setIsSavingTrainsTitle(true);
    const targetDefault = trainsSeparateReturn
      ? DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE
      : DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE;
    try {
      await setCalendarTitle(targetDefault, "trains");
      setTrainsTitle(targetDefault);
      setTrainsTitleInput(targetDefault);
      if (trainsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert(
        "Ripristinato",
        `Nome del calendario treni ripristinato a "${targetDefault}".`,
      );
    } catch (err: any) {
      Alert.alert(
        "Errore",
        err?.message || "Impossibile ripristinare il nome.",
      );
    } finally {
      setIsSavingTrainsTitle(false);
    }
  };

  const handleSaveTrainsReturnTitle = async () => {
    const trimmed = trainsReturnTitleInput.trim();
    if (!trimmed) {
      Alert.alert(
        "Nome non valido",
        "Inserisci un nome valido per il calendario dei treni di ritorno.",
      );
      return;
    }
    setIsSavingTrainsReturnTitle(true);
    try {
      const res = await setCalendarTitle(trimmed, "trains_return");
      setTrainsReturnTitle(trimmed);
      setTrainsReturnTitleInput(trimmed);
      if (trainsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert("Nome salvato", res.message);
    } catch (err: any) {
      Alert.alert("Errore", err?.message || "Impossibile aggiornare il nome.");
    } finally {
      setIsSavingTrainsReturnTitle(false);
    }
  };

  const handleResetTrainsReturnTitle = async () => {
    setIsSavingTrainsReturnTitle(true);
    try {
      await setCalendarTitle(
        DEFAULT_TRAIN_RETURN_CALENDAR_TITLE,
        "trains_return",
      );
      setTrainsReturnTitle(DEFAULT_TRAIN_RETURN_CALENDAR_TITLE);
      setTrainsReturnTitleInput(DEFAULT_TRAIN_RETURN_CALENDAR_TITLE);
      if (trainsAutoSync) {
        refreshAppleCalendarIfConfigured(theme.primary).catch(() => {});
      }
      Alert.alert(
        "Ripristinato",
        `Nome del calendario treni ritorno ripristinato a "${DEFAULT_TRAIN_RETURN_CALENDAR_TITLE}".`,
      );
    } catch (err: any) {
      Alert.alert(
        "Errore",
        err?.message || "Impossibile ripristinare il nome.",
      );
    } finally {
      setIsSavingTrainsReturnTitle(false);
    }
  };

  const handleToggleTrainsSeparateReturn = async (val: boolean) => {
    if (isSyncingCalendar || isCalendarSyncActive()) return;
    setTrainsSeparateReturn(val);

    const prevTitle = trainsTitle.trim();
    const isDefault =
      !prevTitle ||
      prevTitle === DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE ||
      prevTitle === DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE ||
      prevTitle === "StudICI - Treni & Viaggio" ||
      prevTitle === "StudICI - Treni";

    if (isDefault) {
      const nextDefault = val
        ? DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE
        : DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE;
      setTrainsTitle(nextDefault);
      setTrainsTitleInput(nextDefault);
      await setCalendarTitle(nextDefault, "trains", undefined, val);
    }

    setIsSyncingCalendar(true);
    try {
      await switchTrainCalendarMode(val, theme.primary);
      const [lastL, lastT] = await Promise.all([
        getLastCalendarSync("lessons"),
        getLastCalendarSync("trains"),
      ]);
      setLastLessonsSyncTime(lastL);
      setLastTrainsSyncTime(lastT);
      setLastCalendarSyncTime(Math.max(lastL || 0, lastT || 0) || null);
      await syncCalendarMetadataState(theme.primary, {
        pullExternal: false,
        syncInputs: true,
      });
    } catch (err) {
      console.warn("Errore switch modalità treni:", err);
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const hasAnyCalendarEnabled = lessonsEnabled || trainsEnabled;
  const isCalendarSyncBtnDisabled =
    !hasAnyCalendarEnabled || isSyncingCalendar || isDeletingCalendar;
  const isCloudSyncBtnDisabled = !pairedDevices?.isPaired || isSyncingCloud;

  const handleToggleCalendarEnabled = async (
    target: CalendarType,
    val: boolean,
  ) => {
    if (isSyncingCalendar || isCalendarSyncActive() || isDeletingCalendar) {
      return;
    }

    const isLessons = target === "lessons";
    if (isLessons) {
      setLessonsEnabled(val);
    } else {
      setTrainsEnabled(val);
    }
    await setCalendarEnabled(val, target);

    if (!val) {
      if (isLessons && lessonsAutoSync) {
        setLessonsAutoSync(false);
        await setCalendarAutoSync(false, "lessons");
      } else if (!isLessons && trainsAutoSync) {
        setTrainsAutoSync(false);
        await setCalendarAutoSync(false, "trains");
      }

      setIsDeletingCalendar(true);
      try {
        await deleteStudICICalendar(target);
        const [lL, lT] = await Promise.all([
          getLastCalendarSync("lessons"),
          getLastCalendarSync("trains"),
        ]);
        setLastLessonsSyncTime(lL);
        setLastTrainsSyncTime(lT);
        setLastCalendarSyncTime(Math.max(lL || 0, lT || 0) || null);
        await syncCalendarMetadataState(undefined, {
          pullExternal: false,
          syncInputs: false,
        });
      } catch (err) {
        console.warn(`Errore rimozione calendario ${target}:`, err);
      } finally {
        setIsDeletingCalendar(false);
      }
    }
  };

  const handleToggleLessonsAutoSync = async (val: boolean) => {
    if (isSyncingCalendar || isCalendarSyncActive()) return;
    setLessonsAutoSync(val);
    await setCalendarAutoSync(val, "lessons");
    if (val && degreeUrl) {
      const tabUrl = defaultTabUrl || availableTabs[0]?.url;
      if (tabUrl) {
        setIsSyncingCalendar(true);
        try {
          const sch =
            (await getCachedScheduleData(tabUrl, degreeUrl)) ||
            (await fetchScheduleData(tabUrl));
          await syncScheduleToAppleCalendar(
            sch,
            courseMetadata.cleanCourseTitle,
            defaultTabLabel,
            undefined,
            theme.primary,
          );
          const lSync = await getLastCalendarSync("lessons");
          setLastLessonsSyncTime(lSync);
          setLastCalendarSyncTime(
            Math.max(lSync || 0, lastTrainsSyncTime || 0) || null,
          );
          await syncCalendarMetadataState(theme.primary, {
            pullExternal: false,
            syncInputs: true,
          });
        } catch (e) {
          console.warn("Errore auto-sync lezioni:", e);
        } finally {
          setIsSyncingCalendar(false);
        }
      }
    }
  };

  const handleToggleTrainsAutoSync = async (val: boolean) => {
    if (isSyncingCalendar || isCalendarSyncActive()) return;
    setTrainsAutoSync(val);
    await setCalendarAutoSync(val, "trains");
    if (val && degreeUrl) {
      const tabUrl = defaultTabUrl || availableTabs[0]?.url;
      if (tabUrl) {
        setIsSyncingCalendar(true);
        try {
          const sch =
            (await getCachedScheduleData(tabUrl, degreeUrl)) ||
            (await fetchScheduleData(tabUrl));
          await syncTrainsToAppleCalendar(sch, undefined, theme.primary);
          const tSync = await getLastCalendarSync("trains");
          setLastTrainsSyncTime(tSync);
          setLastCalendarSyncTime(
            Math.max(lastLessonsSyncTime || 0, tSync || 0) || null,
          );
          await syncCalendarMetadataState(theme.primary, {
            pullExternal: false,
            syncInputs: true,
          });
        } catch (e) {
          console.warn("Errore auto-sync treni:", e);
        } finally {
          setIsSyncingCalendar(false);
        }
      }
    }
  };

  const calendarRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const scheduleBackgroundCalendarRefresh = useCallback(
    (primaryColor: string) => {
      if (calendarRefreshTimerRef.current) {
        clearTimeout(calendarRefreshTimerRef.current);
      }
      calendarRefreshTimerRef.current = setTimeout(() => {
        calendarRefreshTimerRef.current = null;
        refreshAppleCalendarIfConfigured(primaryColor).catch(() => {});
      }, 700);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (calendarRefreshTimerRef.current) {
        clearTimeout(calendarRefreshTimerRef.current);
      }
    };
  }, []);

  const handleSelectLessonsAlert = async (type: CalendarAlertType) => {
    const nextCfg: CalendarAlertConfig = {
      alertType: type,
      customMinutes: lessonsAlertConfig.customMinutes,
    };
    setLessonsAlertConfig(nextCfg);
    await setCalendarAlertConfig("lessons", nextCfg);
    if (lessonsAutoSync) {
      scheduleBackgroundCalendarRefresh(theme.primary);
    }
  };

  const handleChangeLessonsCustomMinutes = async (minutes: number) => {
    const nextCfg: CalendarAlertConfig = {
      alertType: "custom",
      customMinutes: minutes,
    };
    setLessonsAlertConfig(nextCfg);
    await setCalendarAlertConfig("lessons", nextCfg);
    if (lessonsAutoSync) {
      scheduleBackgroundCalendarRefresh(theme.primary);
    }
  };

  const handleSelectTrainsAlert = async (type: CalendarAlertType) => {
    const nextCfg: CalendarAlertConfig = {
      alertType: type,
      customMinutes: trainsAlertConfig.customMinutes,
    };
    setTrainsAlertConfig(nextCfg);
    await setCalendarAlertConfig("trains", nextCfg);
    if (trainsAutoSync) {
      scheduleBackgroundCalendarRefresh(theme.primary);
    }
  };

  const handleChangeTrainsCustomMinutes = async (minutes: number) => {
    const nextCfg: CalendarAlertConfig = {
      alertType: "custom",
      customMinutes: minutes,
    };
    setTrainsAlertConfig(nextCfg);
    await setCalendarAlertConfig("trains", nextCfg);
    if (trainsAutoSync) {
      scheduleBackgroundCalendarRefresh(theme.primary);
    }
  };

  const handleSyncCalendar = async () => {
    if (!hasAnyCalendarEnabled || isDeletingCalendar) return;
    if (isSyncingCalendar) return;
    if (calendarRefreshTimerRef.current) {
      clearTimeout(calendarRefreshTimerRef.current);
      calendarRefreshTimerRef.current = null;
    }
    if (isCalendarSyncActive()) {
      setIsSyncingCalendar(true);
      let attempts = 0;
      while (isCalendarSyncActive() && attempts < 40) {
        attempts++;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (isCalendarSyncActive()) {
        setIsSyncingCalendar(false);
        return;
      }
    }
    if (!degreeUrl) {
      Alert.alert(
        "Nessun corso",
        "Configura prima un corso di laurea per sincronizzare le lezioni.",
      );
      return;
    }
    const tabUrl = defaultTabUrl || availableTabs[0]?.url;
    if (!tabUrl) {
      Alert.alert(
        "Nessun canale",
        "Seleziona prima un canale o anno per sincronizzare l'orario.",
      );
      return;
    }

    setIsSyncingCalendar(true);
    try {
      const schedule =
        (await getCachedScheduleData(tabUrl, degreeUrl)) ||
        (await fetchScheduleData(tabUrl));
      const res = await syncDualCalendarsToAppleCalendar(
        schedule,
        courseMetadata.cleanCourseTitle,
        defaultTabLabel,
        theme.primary,
      );

      const [lastL, lastT] = await Promise.all([
        getLastCalendarSync("lessons"),
        getLastCalendarSync("trains"),
      ]);
      setLastLessonsSyncTime(lastL);
      setLastTrainsSyncTime(lastT);
      setLastCalendarSyncTime(Math.max(lastL || 0, lastT || 0) || null);
      await syncCalendarMetadataState(theme.primary, {
        pullExternal: false,
        syncInputs: true,
      });

      if (res.success) {
        Alert.alert("Calendario Sincronizzato", res.message);
      } else {
        Alert.alert("Attenzione", res.message);
      }
    } catch (err: any) {
      Alert.alert(
        "Errore",
        err?.message || "Errore durante la sincronizzazione con il calendario.",
      );
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const handleExportSchedulePdf = async () => {
    if (!degreeUrl) {
      Alert.alert(
        "Nessun corso",
        "Configura prima un corso per esportare l'orario.",
      );
      return;
    }
    const tabUrl = defaultTabUrl || availableTabs[0]?.url;
    if (!tabUrl) {
      Alert.alert("Nessun canale", "Seleziona prima un canale.");
      return;
    }

    setIsExportingPdf(true);
    try {
      const schedule = await fetchScheduleData(tabUrl, true);
      const manualEvents = await getManualEvents(degreeUrl || undefined);
      await exportScheduleToPdf(
        schedule,
        courseMetadata.cleanCourseTitle,
        defaultTabLabel,
        manualEvents,
      );
    } catch (err: any) {
      Alert.alert(
        "Errore Esportazione",
        err?.message || "Impossibile generare il PDF dell'orario.",
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportAttendancePdf = async () => {
    setIsExportingPdf(true);
    try {
      await exportAttendanceToPdf(
        attendanceRecords,
        attendanceStats,
        courseMetadata.cleanCourseTitle,
      );
    } catch (err: any) {
      Alert.alert(
        "Errore Esportazione",
        err?.message || "Impossibile generare il PDF del registro presenze.",
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDissociateDevice = (
    targetDeviceId?: string,
    deviceName?: string,
  ) => {
    const targetName =
      deviceName ||
      pairedDevices?.otherDevice?.name ||
      "il dispositivo associato";

    Alert.alert(
      "Dissocia Dispositivo",
      `Vuoi dissociare "${targetName}"? La sincronizzazione con questo dispositivo verrà interrotta e, in caso di dissociazione da un master, verranno rimossi gli elementi ereditati ripristinando lo stato precedente.`,
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Dissocia",
          style: "destructive",
          onPress: async () => {
            setIsSyncingCloud(true);
            try {
              const res = await dissociateDevice(targetDeviceId);
              await loadProfileData();
              const updatedPairs = await getPairedDevicesInfo();
              setPairedDevices(updatedPairs);
              if (!updatedPairs.isPaired) {
                await setICloudAutoSyncEnabled(false);
                setICloudAutoSync(false);
              }
              Alert.alert(
                res.success ? "Dispositivo Dissociato" : "Errore",
                res.message,
              );
            } catch {
              Alert.alert("Errore", "Impossibile dissociare il dispositivo.");
            } finally {
              setIsSyncingCloud(false);
            }
          },
        },
      ],
    );
  };

  const handleChangeCustomSyncCode = () => {
    if (Platform.OS === "ios") {
      Alert.prompt(
        "Personalizza Codice Cloud",
        "Scegli un identificativo univoco (es. nome o matricola). Usando lo stesso testo su entrambi i dispositivi si collegheranno automaticamente.",
        [
          { text: "Annulla", style: "cancel" },
          {
            text: "Salva",
            onPress: async (val?: string) => {
              if (!val || !val.trim()) return;
              const res = await setCustomCloudSyncId(val.trim());
              if (res.success) {
                setCloudSyncId(val.trim().toUpperCase());
                await loadProfileData();
                Alert.alert("Codice Aggiornato", res.message);
              } else {
                Alert.alert("Nome Non Disponibile", res.message);
              }
            },
          },
        ],
        "plain-text",
        cloudSyncId,
      );
    }
  };

  const handleCopyCloudCode = async () => {
    try {
      const code = cloudSyncId || (await getCloudSyncId());
      if (code) {
        await Clipboard.setStringAsync(code);
        setCloudSyncId(code);
        Alert.alert(
          "Copiato",
          "Codice di sincronizzazione copiato negli appunti.",
        );
        if (isCloudConfigured()) {
          syncWithICloudStorage().catch(() => {});
        }
        return;
      }
      await copyCloudSyncCodeToClipboard();
    } catch {
      Alert.alert("Errore", "Impossibile copiare il codice.");
    }
  };

  const handleRestoreFromCloud = async () => {
    Keyboard.dismiss();
    if (!restoreCodeInput.trim()) {
      Alert.alert("Codice mancante", "Incolla il codice nel campo di testo.");
      return;
    }

    // Codice Dispositivo (STUD-XXXX-XXXX-XXXX o nome): collegamento + associazione
    if (isValidSyncCode(restoreCodeInput)) {
      setIsSyncingCloud(true);
      try {
        const res = await linkDeviceWithCode(restoreCodeInput);
        if (res.success) {
          setRestoreCodeInput("");
          await loadProfileData();
          const updatedPairs = await getPairedDevicesInfo();
          setPairedDevices(updatedPairs);
          refreshCommuterAlarmsInBackground(true).catch(() => {});
          Alert.alert("Dispositivo collegato", res.message);
        } else {
          Alert.alert("Associazione non riuscita", res.message);
        }
      } catch (err: any) {
        Alert.alert(
          "Errore",
          err?.message || "Impossibile associare il dispositivo.",
        );
      } finally {
        setIsSyncingCloud(false);
      }
      return;
    }

    // Codice di backup manuale (STUDICI_CLOUD:...)
    Alert.alert(
      "Ripristina dati cloud",
      "I dati attuali sul dispositivo verranno sostituiti con quelli presenti nel backup cloud. Continuare?",
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Ripristina",
          style: "destructive",
          onPress: async () => {
            const res = await restoreFromCloudBackup(restoreCodeInput);
            if (res.success) {
              setRestoreCodeInput("");
              setCloudModalVisible(false);
              await loadProfileData();
              Alert.alert("Ripristino completato", res.message);
            } else {
              Alert.alert("Errore ripristino", res.message);
            }
          },
        },
      ],
    );
  };

  const handleToggleICloudAutoSync = async (value: boolean) => {
    if (!pairedDevices?.isPaired) {
      Alert.alert(
        "Associazione richiesta",
        "Associa prima un secondo dispositivo usando il codice per attivare la sincronizzazione automatica.",
      );
      setICloudAutoSync(false);
      await setICloudAutoSyncEnabled(false);
      return;
    }
    if (value && !isCloudConfigured()) {
      Alert.alert(
        "Cloud non configurato",
        "La sincronizzazione automatica non è disponibile in questa build.",
      );
      return;
    }
    setICloudAutoSync(value);
    await setICloudAutoSyncEnabled(value);
    if (value) {
      const res = await syncWithICloudStorage();
      setLastCloudSyncTime(await getLastCloudSync());
      if (res.success) {
        if (res.updated) await loadProfileData();
      } else {
        Alert.alert("Sincronizzazione non riuscita", res.message);
      }
    }
  };

  const parsedAvailable = useMemo(
    () => parseTabHierarchy(availableTabs),
    [availableTabs],
  );
  const defaultTabInfo = useMemo(() => {
    if (!defaultTabUrl) return parsedAvailable[0] || null;
    return (
      parsedAvailable.find((p) => p.tab.url === defaultTabUrl) ||
      parsedAvailable[0] ||
      null
    );
  }, [defaultTabUrl, parsedAvailable]);

  const defaultTabObj =
    availableTabs.find((t) => t.url === defaultTabUrl) ||
    availableTabs[0] ||
    null;

  const defaultTabLabel = !defaultTabInfo
    ? defaultTabObj
      ? defaultTabObj.name
      : "Non impostato"
    : `${defaultTabInfo.year}${defaultTabInfo.channel ? ` · ${defaultTabInfo.channel}` : ""}`;

  const rawCourseName = degreeName || "";
  const rawCourseClass = degreeClassName || "";

  // Tipologia Laurea
  const isMagistrale =
    /magistrale|LM[- ]?\d+/i.test(rawCourseName) ||
    /LM[- ]?\d+/i.test(rawCourseClass);
  const isCicloUnico =
    /ciclo unico|quinquennale/i.test(rawCourseName) ||
    /ciclo unico/i.test(rawCourseClass);
  const degreeTypeLabel = isCicloUnico
    ? "Ciclo Unico"
    : isMagistrale
      ? "Magistrale"
      : "Triennale";

  // Risoluzione codice classe (es. "L-9R", "L-9", "LM-20", "L-8")
  const matchedDegree = degrees.find(
    (d) =>
      (degreeUrl && d.url === degreeUrl) ||
      (degreeName && d.name.toLowerCase() === degreeName.toLowerCase()),
  );
  const resolvedClassCode = extractClassCode(
    degreeClassName ||
      matchedDegree?.className ||
      rawCourseClass ||
      rawCourseName,
  );

  const cleanCourseTitle =
    rawCourseName
      .replace(/\s*[-–]\s*(?:triennale|magistrale)\b/gi, "")
      .trim() || "Nessun corso";

  const courseMetadata = {
    cleanCourseTitle,
    degreeTypeLabel,
    isMagistrale,
    isCicloUnico,
    resolvedClassCode,
    faculty: "Facoltà di Ingegneria Civile e Industriale",
  };

  const groupedAttendance = useMemo(() => {
    const groups: {
      date: string;
      displayDate: string;
      dayName: string;
      records: AttendanceRecord[];
    }[] = [];
    const map = new Map<
      string,
      {
        date: string;
        displayDate: string;
        dayName: string;
        records: AttendanceRecord[];
      }
    >();

    // Sort by timestamp descending (newest first)
    const sorted = [...attendanceRecords].sort(
      (a, b) => b.timestamp - a.timestamp,
    );

    for (const r of sorted) {
      const key = r.date || "other";
      if (!map.has(key)) {
        const group = {
          date: r.date,
          displayDate: r.displayDate || r.date,
          dayName: r.dayName || "Giorno",
          records: [],
        };
        map.set(key, group);
        groups.push(group);
      }
      map.get(key)!.records.push(r);
    }

    return groups;
  }, [attendanceRecords]);

  const filteredDegrees = useMemo(() => {
    if (!searchCourse.trim()) return degrees;
    const q = searchCourse.toLowerCase().trim();
    return degrees.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.className && d.className.toLowerCase().includes(q)),
    );
  }, [degrees, searchCourse]);

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.safeArea}>
      <DynamicThemedBackground />
      <View
        collapsable={false}
        style={[
          styles.header,
          {
            paddingTop: stableTopInset + 12,
            height: stableTopInset + 12 + 41 + 16,
          },
        ]}
      >
        <Text style={styles.largeTitle}>Profilo</Text>
      </View>

      <ScrollView
        style={styles.container}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={{
          paddingBottom: Math.max(20, stableBottomInset + 14),
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Apple ID Style Account Header Card con Metadati Corso */}
        <View style={styles.profileHeaderCard}>
          <View
            style={[
              styles.profileAvatarBox,
              { backgroundColor: theme.primary, shadowColor: theme.primary },
            ]}
          >
            <Ionicons name="school" size={26} color="#ffffff" />
          </View>
          <View style={styles.profileHeaderInfo}>
            <Text style={styles.profileDegreeTitle} numberOfLines={2}>
              {courseMetadata.cleanCourseTitle}
            </Text>
            <Text style={styles.profileFacultySubtitle}>
              {courseMetadata.faculty}
            </Text>

            {/* Badge Tipologia & Classe (stesso stile glowing della schermata di scelta facoltà) */}
            <View style={styles.profileBadgesRow}>
              <View
                style={[
                  styles.typeBadge,
                  {
                    backgroundColor: courseMetadata.isMagistrale
                      ? "rgba(168, 85, 247, 0.25)"
                      : courseMetadata.isCicloUnico
                        ? "rgba(234, 179, 8, 0.25)"
                        : "rgba(59, 130, 246, 0.25)",
                    borderColor: courseMetadata.isMagistrale
                      ? "#c084fc"
                      : courseMetadata.isCicloUnico
                        ? "#facc15"
                        : "#60a5fa",
                    shadowColor: courseMetadata.isMagistrale
                      ? "#c084fc"
                      : courseMetadata.isCicloUnico
                        ? "#facc15"
                        : "#60a5fa",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typeBadgeText,
                    {
                      color: courseMetadata.isMagistrale
                        ? "#e9d5ff"
                        : courseMetadata.isCicloUnico
                          ? "#fef08a"
                          : "#bfdbfe",
                    },
                  ]}
                >
                  {courseMetadata.degreeTypeLabel}
                </Text>
              </View>

              {courseMetadata.resolvedClassCode
                ? (() => {
                    const classTheme = getDegreeClassTheme(
                      courseMetadata.resolvedClassCode,
                    );
                    return (
                      <View
                        style={[
                          styles.classBadge,
                          {
                            backgroundColor: classTheme.backgroundColor,
                            borderColor: classTheme.borderColor,
                            shadowColor: classTheme.glowColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.classBadgeText,
                            { color: classTheme.textColor },
                          ]}
                        >
                          {courseMetadata.resolvedClassCode}
                        </Text>
                      </View>
                    );
                  })()
                : null}
            </View>
          </View>
        </View>

        {/* Gruppo 1: CORSO & DIDATTICA */}
        <Text style={styles.sectionHeader}>CORSO</Text>
        <View style={styles.groupedCard}>
          {/* Riga 1: Corso di Laurea */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={async () => {
              setCourseModalVisible(true);
              if (degrees.length === 0) {
                try {
                  const degList = await fetchDegrees();
                  if (degList && degList.length > 0) setDegrees(degList);
                } catch {}
              }
            }}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="school-outline" size={17} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Corso di laurea</Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {courseMetadata.cleanCourseTitle}
            </Text>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: Canale / Anno Predefinito */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => {
              const match =
                availableTabs.find((t) => t.url === defaultTabUrl) ||
                availableTabs[0];
              setSelectedTabForSpecifiche(match || null);
              setChannelModalVisible(true);
            }}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="funnel-outline" size={16} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Specifiche</Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {defaultTabLabel}
            </Text>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Modifica il corso di laurea e il canale/anno predefinito per
          l&apos;app.
        </Text>

        {/* Gruppo: DATI STUDENTE (Sezione Riformulata con 2 righe native, copia rapida e toggle privacy) */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeaderNoMargin}>DATI STUDENTE</Text>
          {Boolean(
            studentInfo.matricola?.trim() || studentInfo.email?.trim(),
          ) && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              {/* Tasto occhio per nascondere/mostrare per privacy */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleToggleStudentInfoHidden}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={
                  isStudentInfoHidden
                    ? "Mostra dati studente"
                    : "Nascondi dati studente"
                }
              >
                <Ionicons
                  name={isStudentInfoHidden ? "eye-off-outline" : "eye-outline"}
                  size={17}
                  color="#8e8e93"
                />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={styles.groupedCard}>
          {/* Riga 1: Matricola */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onLongPress={() => {
              setTempMatricola(studentInfo.matricola || "");
              setTempEmail(studentInfo.email || "");
              setStudentModalVisible(true);
            }}
            onPress={() => {
              if (studentInfo.matricola) {
                Clipboard.setStringAsync(studentInfo.matricola);
                Alert.alert(
                  "Copiato",
                  `Matricola ${studentInfo.matricola} copiata negli appunti.`,
                );
              } else {
                setTempMatricola("");
                setTempEmail(studentInfo.email || "");
                setStudentModalVisible(true);
              }
            }}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="card-outline" size={17} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Matricola</Text>
            <Text
              style={[
                styles.rowDetail,
                !studentInfo.matricola && { color: "#71717a" },
              ]}
              numberOfLines={1}
            >
              {studentInfo.matricola
                ? isStudentInfoHidden
                  ? "••••••••"
                  : studentInfo.matricola
                : "Non impostata"}
            </Text>
            <Ionicons
              name={studentInfo.matricola ? "copy-outline" : "chevron-forward"}
              size={15}
              color={studentInfo.matricola ? "#8e8e93" : "#48484a"}
            />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: Email Istituzionale */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onLongPress={() => {
              setTempMatricola(studentInfo.matricola || "");
              setTempEmail(studentInfo.email || "");
              setStudentModalVisible(true);
            }}
            onPress={() => {
              if (studentInfo.email) {
                Clipboard.setStringAsync(studentInfo.email);
                Alert.alert(
                  "Copiato",
                  `Email ${studentInfo.email} copiata negli appunti.`,
                );
              } else {
                setTempMatricola(studentInfo.matricola || "");
                setTempEmail("");
                setStudentModalVisible(true);
              }
            }}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="mail-outline" size={17} color={theme.accent} />
            </View>
            <Text
              style={[
                styles.rowTitle,
                { flex: 0, flexShrink: 0, marginRight: 8 },
              ]}
            >
              Email
            </Text>
            <Text
              style={[
                styles.rowDetail,
                { flex: 1, maxWidth: undefined },
                !studentInfo.email && { color: "#71717a" },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
              minimumFontScale={0.75}
            >
              {studentInfo.email
                ? isStudentInfoHidden
                  ? "••••••••••••••••"
                  : studentInfo.email
                : "Non impostata"}
            </Text>
            <Ionicons
              name={studentInfo.email ? "copy-outline" : "chevron-forward"}
              size={15}
              color={studentInfo.email ? "#8e8e93" : "#48484a"}
            />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>Salva i tuoi dati.</Text>

        {/* Gruppo: RATE E CONTRIBUTI */}
        <Text style={styles.sectionHeader}>RATE E CONTRIBUTI</Text>
        <View style={styles.groupedCard}>
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setTuitionModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor:
                    tuitionSummary.badgeTone === "success"
                      ? "rgba(16, 185, 129, 0.16)"
                      : tuitionSummary.badgeTone === "danger"
                        ? "rgba(239, 68, 68, 0.16)"
                        : tuitionSummary.badgeTone === "warning"
                          ? "rgba(245, 158, 11, 0.16)"
                          : theme.subtle,
                  borderColor:
                    tuitionSummary.badgeTone === "success"
                      ? "rgba(16, 185, 129, 0.35)"
                      : tuitionSummary.badgeTone === "danger"
                        ? "rgba(239, 68, 68, 0.35)"
                        : tuitionSummary.badgeTone === "warning"
                          ? "rgba(245, 158, 11, 0.35)"
                          : theme.border,
                },
              ]}
            >
              <Ionicons
                name="wallet-outline"
                size={17}
                color={
                  tuitionSummary.badgeTone === "success"
                    ? "#34d399"
                    : tuitionSummary.badgeTone === "danger"
                      ? "#f87171"
                      : tuitionSummary.badgeTone === "warning"
                        ? "#fbbf24"
                        : theme.accent
                }
              />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.rowTitle}>Rate e pagamenti</Text>
              <Text style={styles.docRowSubtitle} numberOfLines={1}>
                {tuitionSummary.subtitle}
              </Text>
            </View>
            {tuitionSummary.badgeText ? (
              <Text
                style={[
                  styles.rowDetail,
                  {
                    fontSize: 12.5,
                    fontWeight: "600",
                    color:
                      tuitionSummary.badgeTone === "success"
                        ? "#34d399"
                        : tuitionSummary.badgeTone === "danger"
                          ? "#f87171"
                          : tuitionSummary.badgeTone === "warning"
                            ? "#fbbf24"
                            : theme.accent,
                  },
                ]}
                numberOfLines={1}
              >
                {tuitionSummary.badgeText}
              </Text>
            ) : null}
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Scadenze rate, verifica ISEE, avvisi e agevolazioni ufficiali
          Sapienza.
        </Text>

        {/* Gruppo Unificato: PROMEMORIA, DOCUMENTI E LINK */}
        <Text style={styles.sectionHeader}>Documenti salvati</Text>
        <View style={styles.groupedCard}>
          {/* Riga 1: Promemoria e Note */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setNotesRegistryModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name="document-text-outline"
                size={17}
                color={theme.accent}
              />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.rowTitle}>Promemoria</Text>
              <Text style={styles.docRowSubtitle} numberOfLines={1}>
                {notesSummary.total === 0
                  ? "Nessun elemento registrato"
                  : `${notesSummary.total} ${notesSummary.total === 1 ? "nota salvata" : "note salvate"}${notesSummary.reminders > 0 ? ` • ${notesSummary.reminders} con promemoria` : ""}`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: Documenti e Link Salvati */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setDocsListModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="folder-outline" size={17} color={theme.accent} />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.rowTitle}>Documenti salvati</Text>
              <Text style={styles.docRowSubtitle} numberOfLines={1}>
                {savedDocs.length === 0
                  ? "Nessun elemento conservato"
                  : `${savedDocs.length} ${savedDocs.length === 1 ? "elemento salvato" : "elementi salvati"} (file, link, note)`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Gestisci promemoria, note, dispense, PDF e link salvati.
        </Text>

        {/* Gruppo: ASPETTO & TEMA */}
        <Text style={styles.sectionHeader}>ASPETTO</Text>
        <View
          style={styles.groupedCard}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && Math.abs(w - measuredCardWidth) > 1) {
              setMeasuredCardWidth(w);
            }
          }}
        >
          {isNativeComponentAvailable ? (
            <MenuView
              title="Tema"
              actions={themeMenuActions}
              shouldOpenOnLongPress={false}
              onPressAction={({ nativeEvent }) => {
                handleSelectTheme(nativeEvent.event);
              }}
              style={{ width: themeCardWidth }}
            >
              <View style={[styles.tableRow, { width: themeCardWidth }]}>
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="color-palette-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.rowTitle}>Tema</Text>
                <View style={styles.themeRowPreview}>
                  <View
                    style={[
                      styles.themeRowDot,
                      { backgroundColor: theme.primary },
                    ]}
                  />
                  <Text
                    style={[styles.rowDetail, styles.aspectRowDetail]}
                    numberOfLines={1}
                  >
                    {theme.name}
                  </Text>
                  <Ionicons name="chevron-forward" size={15} color="#48484a" />
                </View>
              </View>
            </MenuView>
          ) : (
            <>
              <TouchableOpacity
                style={styles.tableRow}
                activeOpacity={0.7}
                onPress={() => setThemeSectionExpanded((prev) => !prev)}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="color-palette-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.rowTitle}>Tema</Text>
                <View style={styles.themeRowPreview}>
                  <View
                    style={[
                      styles.themeRowDot,
                      { backgroundColor: theme.primary },
                    ]}
                  />
                  <Text
                    style={[styles.rowDetail, styles.aspectRowDetail]}
                    numberOfLines={1}
                  >
                    {theme.name}
                  </Text>
                  <Ionicons
                    name={themeSectionExpanded ? "chevron-up" : "chevron-down"}
                    size={15}
                    color="#48484a"
                  />
                </View>
              </TouchableOpacity>

              {themeSectionExpanded && (
                <View style={styles.themeDropdownContainer}>
                  <View style={styles.separator} />
                  <View style={styles.themeGrid}>
                    {availableThemes.map((t) => {
                      const isSelected = t.id === themeId;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          style={[
                            styles.themeCardItem,
                            isSelected && {
                              borderColor: t.primary,
                              backgroundColor: t.cardTint,
                            },
                          ]}
                          activeOpacity={0.7}
                          onPress={() => handleSelectTheme(t.id)}
                        >
                          <View
                            style={[
                              styles.themeColorDot,
                              { backgroundColor: t.primary },
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={13}
                                color="#ffffff"
                              />
                            )}
                          </View>
                          <Text
                            style={[
                              styles.themeCardName,
                              isSelected && {
                                color: "#ffffff",
                                fontWeight: "700",
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {t.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
            </>
          )}

          <View style={styles.separator} />

          {/* Riga: Sfondo dinamico animato a tema */}
          {isNativeComponentAvailable ? (
            <MenuView
              title="Sfondo dinamico"
              actions={dynamicBgMenuActions}
              shouldOpenOnLongPress={false}
              onPressAction={({ nativeEvent }) => {
                void setDynamicBackground(
                  nativeEvent.event as DynamicBackgroundPreset,
                );
              }}
              style={{ width: themeCardWidth }}
            >
              <View style={[styles.tableRow, { width: themeCardWidth }]}>
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.rowTitle}>Sfondo dinamico</Text>
                <View style={styles.themeRowPreview}>
                  <Text
                    style={[styles.rowDetail, styles.aspectRowDetail]}
                    numberOfLines={1}
                  >
                    {activeDynamicBgOption.name}
                  </Text>
                  <Ionicons name="chevron-forward" size={15} color="#48484a" />
                </View>
              </View>
            </MenuView>
          ) : (
            <>
              <TouchableOpacity
                style={styles.tableRow}
                activeOpacity={0.7}
                onPress={() => setBgSectionExpanded((prev) => !prev)}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.rowTitle}>Sfondo dinamico</Text>
                <View style={styles.themeRowPreview}>
                  <Text
                    style={[styles.rowDetail, styles.aspectRowDetail]}
                    numberOfLines={1}
                  >
                    {activeDynamicBgOption.name}
                  </Text>
                  <Ionicons
                    name={bgSectionExpanded ? "chevron-up" : "chevron-down"}
                    size={15}
                    color="#48484a"
                  />
                </View>
              </TouchableOpacity>

              {bgSectionExpanded && (
                <View style={styles.themeDropdownContainer}>
                  <View style={styles.separator} />
                  <View style={styles.themeGrid}>
                    {DYNAMIC_BACKGROUND_OPTIONS.map((opt) => {
                      const isSelected = opt.id === dynamicBackground;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[
                            styles.themeCardItem,
                            isSelected && {
                              borderColor: theme.primary,
                              backgroundColor: theme.cardTint,
                            },
                          ]}
                          activeOpacity={0.7}
                          onPress={() => {
                            void setDynamicBackground(opt.id);
                          }}
                        >
                          <View
                            style={[
                              styles.themeColorDot,
                              {
                                backgroundColor: isSelected
                                  ? theme.primary
                                  : "rgba(255,255,255,0.08)",
                              },
                            ]}
                          >
                            <Ionicons
                              name={isSelected ? "checkmark" : opt.icon}
                              size={13}
                              color="#ffffff"
                            />
                          </View>
                          <Text
                            style={[
                              styles.themeCardName,
                              isSelected && {
                                color: "#ffffff",
                                fontWeight: "700",
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {opt.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}
            </>
          )}
        </View>
        <Text style={styles.sectionFooter}>
          Personalizza il colore principale e lo sfondo animato dell&apos;app.
        </Text>

        {/* Gruppo: REGISTRO PRESENZE */}
        <Text style={styles.sectionHeader}>REGISTRO PRESENZE</Text>
        {renderAttendanceDashboard()}
        <Text style={styles.sectionFooter}>
          Tieni premuta una lezione nell&apos;orario per registrarne la
          frequenza.
        </Text>

        {/* Gruppo: SINCRONIZZAZIONE */}
        <Text style={styles.sectionHeader}>SINCRONIZZAZIONE</Text>
        <View style={styles.groupedCard}>
          {/* Riga 1: Sincronizzazione */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setCloudModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              {isSyncingCloud ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons name="cloud-outline" size={17} color={theme.accent} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Cloud</Text>
              <Text style={styles.rowSubTitle}>
                {lastCloudSyncTime
                  ? `${iCloudAutoSync ? "Auto • " : ""}${formatSyncDate(lastCloudSyncTime)}`
                  : "Non ancora sincronizzato"}
              </Text>
            </View>
            <NativeActionButton
              label={isSyncingCloud ? "In corso..." : "Sincronizza"}
              onPress={handleSyncCloud}
              disabled={isCloudSyncBtnDisabled}
              variant={isCloudSyncBtnDisabled ? "glass" : "filled"}
              glow={!isCloudSyncBtnDisabled}
              glowColor={theme.accent}
              accentColor={theme.primary}
              style={[
                styles.inlineActionBtnCallstack,
                !isCloudSyncBtnDisabled
                  ? {
                      shadowColor: theme.accent,
                      shadowOpacity: 0.35,
                      shadowRadius: 5,
                    }
                  : undefined,
              ]}
              pillStyle={{
                height: 32,
                borderRadius: 16,
                paddingHorizontal: 13,
                ...(isCloudSyncBtnDisabled
                  ? {
                      backgroundColor: "#2c2c2e",
                      borderColor: "rgba(255, 255, 255, 0.12)",
                    }
                  : {}),
              }}
              textStyle={styles.inlineActionBtnText}
            />
            <Ionicons
              name="chevron-forward"
              size={15}
              color="#48484a"
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: Calendario Apple */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={openCalendarModal}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              {isSyncingCalendar ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons
                  name="calendar-clear-outline"
                  size={17}
                  color={theme.accent}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Calendario Apple</Text>
              <Text style={styles.rowSubTitle}>
                {lastCalendarSyncTime
                  ? `${lessonsAutoSync || trainsAutoSync ? "Auto • " : ""}${formatSyncDate(lastCalendarSyncTime)}`
                  : !hasAnyCalendarEnabled
                    ? "Nessun calendario abilitato"
                    : "Non ancora sincronizzato"}
              </Text>
            </View>
            <NativeActionButton
              label={isSyncingCalendar ? "In corso..." : "Sincronizza"}
              onPress={handleSyncCalendar}
              disabled={isCalendarSyncBtnDisabled}
              variant={isCalendarSyncBtnDisabled ? "glass" : "filled"}
              glow={!isCalendarSyncBtnDisabled}
              glowColor={theme.accent}
              accentColor={theme.primary}
              style={[
                styles.inlineActionBtnCallstack,
                !isCalendarSyncBtnDisabled
                  ? {
                      shadowColor: theme.accent,
                      shadowOpacity: 0.35,
                      shadowRadius: 5,
                    }
                  : undefined,
              ]}
              pillStyle={{
                height: 32,
                borderRadius: 16,
                paddingHorizontal: 13,
                ...(isCalendarSyncBtnDisabled
                  ? {
                      backgroundColor: "#2c2c2e",
                      borderColor: "rgba(255, 255, 255, 0.12)",
                    }
                  : {}),
              }}
              textStyle={styles.inlineActionBtnText}
            />
            <Ionicons
              name="chevron-forward"
              size={15}
              color="#48484a"
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Mantieni allineati i tuoi orari, note, canali e presenze su tutti i
          tuoi dispositivi.
        </Text>

        {/* Gruppo: ITINERARIO PENDOLARE */}
        <Text style={styles.sectionHeader}>VIAGGIO</Text>
        <View style={styles.groupedCard}>
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setCommuterModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="train-outline" size={17} color={theme.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Impostazioni</Text>
              <Text style={styles.rowSubTitle}>
                {commuterConfig?.enabled === false
                  ? "Tocca per configurare"
                  : `${commuterConfig?.originAddress || "Amelia"} ➔ ${
                      commuterConfig?.departureStation?.shortName || "Orte"
                    } ➔ ${commuterConfig?.arrivalStation?.shortName || "Roma Tiburtina"}${
                      commuterConfig?.carLeg?.enabled ? " • Auto inclusa" : ""
                    }`}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={15}
              color="#48484a"
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga Amici di viaggio */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => setFriendsModalVisible(true)}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="people-outline" size={17} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Amici di viaggio</Text>
            {friendsSnap.incoming.length > 0 && (
              <View
                style={{
                  minWidth: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: "#0a84ff",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 6,
                  marginRight: 4,
                }}
              >
                <Text
                  style={{ color: "#ffffff", fontSize: 12, fontWeight: "800" }}
                >
                  !
                </Text>
              </View>
            )}
            <Ionicons
              name="chevron-forward"
              size={15}
              color="#48484a"
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>

          {ENABLE_COMMUTER_ALARMS && (
            <>
              <View style={styles.separator} />

              {/* Riga 2: Sveglie Automatiche */}
              <TouchableOpacity
                style={styles.tableRow}
                activeOpacity={0.7}
                onPress={() => setAlarmsModalVisible(true)}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="alarm-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Sveglie automatiche</Text>
                  <Text style={styles.rowSubTitle}>
                    {alarmSettings.enabled
                      ? `Attive • ${alarmSettings.minutesBeforeDeparture} min prima della partenza stimata`
                      : "Disattivate • Sul treno ideale della prima lezione"}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color="#48484a"
                  style={{ marginLeft: 6 }}
                />
              </TouchableOpacity>
            </>
          )}
        </View>
        <Text style={styles.sectionFooter}>
          {ENABLE_COMMUTER_ALARMS
            ? "Configura il tuo itinerario pendolare e le sveglie native calcolate automaticamente sul treno ideale della prima lezione."
            : "Configura il tuo itinerario pendolare per calcolare gli orari di partenza."}
        </Text>

        {/* Gruppo: ESPORTA & CONDIVIDI */}
        <Text style={styles.sectionHeader}>ESPORTAZIONE</Text>
        <View style={styles.groupedCard}>
          {/* Riga 1: PDF Orario Settimanale */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={handleExportSchedulePdf}
            disabled={isExportingPdf}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              {isExportingPdf ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons
                  name="document-text-outline"
                  size={17}
                  color={theme.accent}
                />
              )}
            </View>
            <Text style={styles.rowTitle}>Orario settimanale</Text>
            <Ionicons name="share-outline" size={18} color="#8e8e93" />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: PDF Registro presenze */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={handleExportAttendancePdf}
            disabled={isExportingPdf}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              {isExportingPdf ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons
                  name="stats-chart-outline"
                  size={16}
                  color={theme.accent}
                />
              )}
            </View>
            <Text style={styles.rowTitle}>Registro presenze</Text>
            <Ionicons name="share-outline" size={18} color="#8e8e93" />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionFooter}>
          Esporta orario e presenze in formato PDF.
        </Text>

        {/* Gruppo 2: FONTI UFFICIALI */}
        <Text style={styles.sectionHeader}>FONTI UFFICIALI</Text>
        <View style={styles.groupedCard}>
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={openSourceWebsite}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="globe-outline" size={17} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Portale Orari ICI</Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              web.uniroma1.it
            </Text>
            <Ionicons name="open-outline" size={15} color="#48484a" />
          </TouchableOpacity>
        </View>

        {/* Gruppo 3: SISTEMA & ARCHIVIAZIONE */}
        <Text style={styles.sectionHeader}>ARCHIVIAZIONE</Text>
        <View style={styles.groupedCard}>
          {/* Riga 1: Svuota Cache */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={clearCacheAndReload}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="refresh-outline" size={17} color={theme.accent} />
            </View>
            <Text style={styles.rowTitle}>Riscarica orari</Text>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>

          <View style={styles.separator} />

          {/* Riga 2: Reset Totale */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={resetApp}
          >
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: "rgba(255, 69, 58, 0.12)",
                  borderColor: "rgba(255, 69, 58, 0.25)",
                },
              ]}
            >
              <Ionicons name="trash-outline" size={16} color="#ff453a" />
            </View>
            <Text style={[styles.rowTitle, { color: "#ff453a" }]}>
              Ripristina applicazione
            </Text>
            <Ionicons name="chevron-forward" size={15} color="#48484a" />
          </TouchableOpacity>
        </View>

        {/* Gruppo: AGGIORNAMENTI & SIDELOADING */}
        <Text style={styles.sectionHeader}>AGGIORNAMENTI</Text>
        <View style={styles.groupedCard}>
          {/* Verifica Aggiornamenti GitHub */}
          <TouchableOpacity
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={handleManualCheckUpdate}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.subtle, borderColor: theme.border },
              ]}
            >
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons
                  name="cloud-download-outline"
                  size={17}
                  color={theme.accent}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Controlla versione</Text>
              <Text style={styles.rowSubTitle}>
                {appUpdate?.hasUpdate
                  ? `Nuova versione v${appUpdate.latestVersion} disponibile!`
                  : `Versione v${Constants.expoConfig?.version || "1.7.8"} (aggiornata)`}
              </Text>
            </View>
            {appUpdate?.hasUpdate ? (
              <View
                style={[styles.updatePill, { backgroundColor: theme.primary }]}
              >
                <Text style={styles.updatePillText}>UPDATE</Text>
              </View>
            ) : (
              <Ionicons name="checkmark-circle" size={16} color="#10b981" />
            )}
          </TouchableOpacity>
        </View>

        {/* Footer Info App */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.githubCircleBtn}
            activeOpacity={0.7}
            onPress={() =>
              Linking.openURL("https://github.com/Itachisann/StudICI")
            }
          >
            <Ionicons name="logo-github" size={24} color="#ffffff" />
          </TouchableOpacity>

          <Text style={styles.footerText}>
            {`StudICI · v${Constants.expoConfig?.version || "1.4.9"} (Build ${Constants.expoConfig?.ios?.buildNumber || "7"})`}
          </Text>
          <Text style={styles.footerSubText}>Sapienza Università di Roma</Text>
        </View>
      </ScrollView>

      {/* Modal Selezione Corso di Laurea in stile App / iOS */}
      {courseModalVisible && (
      <NativeSheetModal
        visible={courseModalVisible}
        onClose={() => {
          setCourseModalVisible(false);
          setSearchCourse("");
        }}
        title="Corso di laurea"
        backgroundColor={UNIFORM_MODAL_BG}
        searchBarOptions={{
          placeholder: "Cerca corso o classe (es. Meccanica, L-9)...",
          textColor: "#ffffff",
          tintColor: theme.primary,
          headerIconColor: "#8e8e93",
          hintTextColor: "#71717a",
          autoCapitalize: "none",
          onChangeText: (e) => setSearchCourse(e.nativeEvent.text),
          onCancelButtonPress: () => setSearchCourse(""),
        }}
      >
        <View collapsable={false} style={styles.modalContainer}>
          {degrees.length === 0 ? (
            <ActivityIndicator
              size="large"
              color={theme.primary}
              style={{ marginTop: 40 }}
            />
          ) : (
            <ScrollView
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentInsetAdjustmentBehavior="automatic"
            >
              {filteredDegrees.map((deg, i) => {
                const isSelected = degreeUrl === deg.url;
                const isMagistrale =
                  deg.name.toLowerCase().includes("magistrale") ||
                  deg.className?.toUpperCase().startsWith("LM");
                const cleanDegreeName = deg.name
                  .replace(
                    /\s*[-–]\s*(?:laurea\s+)?(?:triennale|magistrale|ciclo unico)\b/gi,
                    "",
                  )
                  .trim();
                return (
                  <TouchableOpacity
                    key={i}
                    style={[
                      styles.modalItem,
                      isSelected && [
                        styles.modalItemSelected,
                        {
                          backgroundColor: theme.bg,
                          borderColor: theme.primary,
                          shadowColor: theme.primary,
                        },
                      ],
                    ]}
                    activeOpacity={0.7}
                    onPress={() => selectDegree(deg)}
                  >
                    <View
                      style={[
                        styles.courseIconBox,
                        {
                          backgroundColor: theme.subtle,
                          borderColor: theme.border,
                          borderWidth: 1,
                        },
                        isSelected && {
                          backgroundColor: theme.primary,
                          borderColor: theme.primary,
                        },
                      ]}
                    >
                      <Ionicons
                        name="school"
                        size={18}
                        color={isSelected ? "#ffffff" : theme.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.modalItemTitle,
                          isSelected && { color: "#fff" },
                        ]}
                      >
                        {cleanDegreeName}
                      </Text>
                      <View style={styles.courseBadgesRow}>
                        <View
                          style={[
                            styles.typeBadge,
                            {
                              backgroundColor: isMagistrale
                                ? "rgba(168, 85, 247, 0.25)"
                                : "rgba(59, 130, 246, 0.25)",
                              borderColor: isMagistrale ? "#c084fc" : "#60a5fa",
                              shadowColor: isMagistrale ? "#c084fc" : "#60a5fa",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.typeBadgeText,
                              { color: isMagistrale ? "#e9d5ff" : "#bfdbfe" },
                            ]}
                          >
                            {isMagistrale ? "Magistrale" : "Triennale"}
                          </Text>
                        </View>
                        {deg.className
                          ? (() => {
                              const classTheme = getDegreeClassTheme(
                                deg.className,
                              );
                              return (
                                <View
                                  style={[
                                    styles.classBadge,
                                    {
                                      backgroundColor:
                                        classTheme.backgroundColor,
                                      borderColor: classTheme.borderColor,
                                      shadowColor: classTheme.glowColor,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.classBadgeText,
                                      { color: classTheme.textColor },
                                    ]}
                                  >
                                    {deg.className}
                                  </Text>
                                </View>
                              );
                            })()
                          : null}
                      </View>
                    </View>
                    {isSelected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={theme.primary}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
      </NativeSheetModal>
      )}

      {/* Modal Cambio Canale / Anno */}
      {channelModalVisible && (
      <NativeSheetModal
        visible={channelModalVisible}
        onClose={() => {
          setChannelModalVisible(false);
          setSelectedTabForSpecifiche(null);
        }}
        title="Specifiche"
        backgroundColor={UNIFORM_MODAL_BG}
        rightActions={[
          {
            label: "",
            sfSymbol: "checkmark",
            prominent: true,
            tintColor: theme.primary,
            disabled: !selectedTabForSpecifiche,
            accessibilityLabel: "Salva",
            onPress: async () => {
              if (selectedTabForSpecifiche) {
                await selectDefaultTab(selectedTabForSpecifiche);
              }
            },
          },
        ]}
      >
        <View collapsable={false} style={styles.modalContainer}>
          {channelModalVisible && (
            <DefaultTabPicker
              key={`${channelModalVisible}_${defaultTabUrl}`}
              tabs={availableTabs}
              initialTabUrl={defaultTabUrl}
              degreeName={degreeName}
              title="Specifiche"
              subtitle="Scegli l'anno e il canale che frequenti. Verranno aperti in automatico ad ogni avvio"
              confirmButtonText="Salva"
              hideFooterButton={true}
              onActiveTabChange={(tab) => {
                setSelectedTabForSpecifiche(tab);
              }}
              onConfirm={async (tab) => {
                await selectDefaultTab(tab);
              }}
            />
          )}
        </View>
      </NativeSheetModal>
      )}

      {/* Modal Registro presenze Completo */}
      {attendanceModalVisible && (
      <NativeSheetModal
        visible={attendanceModalVisible}
        onClose={() => setAttendanceModalVisible(false)}
        title="Presenze"
        backgroundColor={UNIFORM_MODAL_BG}
        rightActions={[
          {
            label: "Aggiungi",
            sfSymbol: "plus",
            tintColor: "#ffffff",
            dismissOnPress: true,
            onPress: handleOpenPastAttendance,
            accessibilityLabel: "Aggiungi presenza passata",
          },
          ...(attendanceRecords.length > 0
            ? [
                {
                  label: "Esporta",
                  sfSymbol: "square.and.arrow.up",
                  onPress: handleExportAttendancePdf,
                  tintColor: "#ffffff",
                },
              ]
            : []),
        ]}
      >
        <View collapsable={false} style={styles.modalContainer}>
          <ScrollView
            style={styles.modalScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingBottom: Math.max(90, insets.bottom + 70),
            }}
          >
            {groupedAttendance.length === 0 ? (
              <View style={styles.attendanceEmptyBox}>
                <Ionicons
                  name="calendar-outline"
                  size={36}
                  color="#71717a"
                  style={{ marginBottom: 10 }}
                />
                <Text style={styles.attendanceEmptyTitle}>
                  Nessuna presenza
                </Text>
                <Text style={styles.attendanceEmptySub}>
                  Tieni premuta una lezione nell&apos;orario per registrarne la
                  frequenza.
                </Text>
              </View>
            ) : (
              <>
                {renderAttendanceDashboard({ isModal: true })}

                {groupedAttendance.map((group) => (
                  <Reanimated.View
                    key={group.date}
                    style={styles.dayGroupContainer}
                    layout={LinearTransition.duration(200)}
                    exiting={FadeOut.duration(150)}
                  >
                    {/* Intestazione del Giorno */}
                    <View style={styles.dayGroupHeader}>
                      <Ionicons
                        name="calendar"
                        size={13}
                        color={theme.accent}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={styles.dayGroupTitle}>
                        {group.dayName.toUpperCase()} ·{" "}
                        {group.displayDate.toUpperCase()}
                      </Text>
                      <View style={styles.dayGroupBadge}>
                        <Text style={styles.dayGroupBadgeText}>
                          {group.records.length}{" "}
                          {group.records.length === 1 ? "lezione" : "lezioni"}
                        </Text>
                      </View>
                    </View>

                    {/* Lista Lezioni con SwipeActionsRow stile Apple Mail (cerchio cestino + full-swipe con aptico) */}
                    {group.records.map((item) => (
                      <SwipeActionsRow
                        key={item.id}
                        marginBottom={10}
                        borderRadius={CARD_RADIUS.card}
                        resetSignal={attendanceModalVisible ? 1 : 0}
                        autoCloseDelayMs={4000}
                        onPressDelete={() => handleDeleteAttendanceDirect(item)}
                      >
                        <TouchableOpacity
                          style={[
                            styles.attendanceHistoryItem,
                            { marginBottom: 0 },
                          ]}
                          activeOpacity={0.9}
                          onLongPress={() => handleDeleteAttendance(item)}
                        >
                          {renderAttendanceCardContent(item)}
                        </TouchableOpacity>
                      </SwipeActionsRow>
                    ))}
                  </Reanimated.View>
                ))}
              </>
            )}

            {attendanceRecords.length > 0 && (
              <NativeActionButton
                label="Azzera il registro"
                onPress={handleClearAllAttendance}
                variant="filled"
                glow={true}
                glowColor="rgba(239, 68, 68, 0.45)"
                accentColor="#ef4444"
                icon={
                  <Ionicons name="trash-outline" size={16} color="#ffffff" />
                }
                style={{
                  marginTop: 18,
                  marginBottom: 30,
                  height: 44,
                  borderRadius: 22,
                }}
                pillStyle={{
                  height: 44,
                  borderRadius: 22,
                  paddingHorizontal: 16,
                  backgroundColor: "#ef4444",
                  borderColor: "rgba(255, 255, 255, 0.15)",
                }}
                textStyle={{
                  color: "#ffffff",
                  fontSize: 14,
                  fontWeight: "700",
                  letterSpacing: -0.2,
                }}
              />
            )}
          </ScrollView>
        </View>
      </NativeSheetModal>
      )}

      {/* Modal Segnatura Presenza Passata */}
      <PastAttendanceModal
        visible={pastAttendanceModalVisible}
        onClose={() => {
          setPastAttendanceModalVisible(false);
          loadProfileData();
          setTimeout(() => {
            handleOpenAttendanceModal();
          }, 320);
        }}
        schedule={pastAttendanceSchedule}
        manualEvents={pastAttendanceManualEvents}
        attendanceRecords={attendanceRecords}
        degreeUrl={degreeUrl}
        tabUrl={
          pastAttendanceTabUrl ||
          selectedTabForSpecifiche?.url ||
          defaultTabUrl ||
          undefined
        }
      />

      {/* Modal Gestione Sincronizzazione */}
      {cloudModalVisible && (
      <NativeSheetModal
        visible={cloudModalVisible}
        onClose={() => setCloudModalVisible(false)}
        title="Cloud"
        backgroundColor={UNIFORM_MODAL_BG}
        rightActions={[
          {
            label: "Copia",
            sfSymbol: "doc.on.doc",
            onPress: handleCopyCloudCode,
            tintColor: "#ffffff",
            accessibilityLabel: "Copia codice di sincronizzazione",
          },
        ]}
      >
        <View collapsable={false} style={styles.modalContainer}>
          <ScrollView
            style={styles.modalScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingBottom: Math.max(insets.bottom + 84, 110),
            }}
          >
            {/* Box 1: Hero Card Sincronizzazione Unificata */}
            <View style={styles.cloudHeroCard}>
              <View style={styles.cloudHeroTop}>
                <View
                  style={[
                    styles.cloudHeroIconBadge,
                    {
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                      shadowOpacity: 0.4,
                      shadowRadius: 8,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 4,
                    },
                  ]}
                >
                  <Ionicons name="cloud" size={26} color="#ffffff" />
                </View>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={styles.cloudHeroTitle}>
                    Sincronizzazione Cloud
                  </Text>
                  <Text style={styles.cloudHeroSub}>
                    {lastCloudSyncTime
                      ? `Ultimo salvataggio: ${formatSyncDate(lastCloudSyncTime)}`
                      : "Nessun salvataggio recente"}
                  </Text>
                  {cloudSyncId ? (
                    <TouchableOpacity
                      style={[
                        styles.cloudIdBadge,
                        {
                          backgroundColor: theme.subtle,
                          borderColor: theme.border,
                        },
                      ]}
                      activeOpacity={0.7}
                      onPress={handleChangeCustomSyncCode}
                    >
                      <Ionicons
                        name="finger-print"
                        size={13}
                        color={theme.primary}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[styles.cloudIdText, { color: theme.primary }]}
                        selectable
                      >
                        {cloudSyncId}
                      </Text>
                      <Ionicons
                        name="pencil"
                        size={11}
                        color={theme.primary}
                        style={{ marginLeft: 6, opacity: 0.8 }}
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {/* Separatore orizzontale centrale */}
              <View style={styles.separator} />

              {/* Riga Switch Sincronizzazione Automatica */}
              <TouchableOpacity
                style={[
                  styles.cloudAutoSyncRow,
                  !pairedDevices?.isPaired && { opacity: 0.6 },
                ]}
                activeOpacity={pairedDevices?.isPaired ? 1 : 0.7}
                onPress={() => {
                  if (!pairedDevices?.isPaired) {
                    Alert.alert(
                      "Associazione Richiesta",
                      "Associa prima un secondo dispositivo usando il codice per attivare la sincronizzazione automatica.",
                    );
                  }
                }}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.cloudAutoSyncTitle}>
                    Sincronizzazione automatica
                  </Text>
                  <Text style={styles.cloudAutoSyncSub}>
                    {pairedDevices?.isPaired
                      ? pairedDevices.otherDevices &&
                        pairedDevices.otherDevices.length > 1
                        ? `Sincronizzazione attiva con ${pairedDevices.otherDevices.length} dispositivi`
                        : `Sincronizzazione attiva con ${pairedDevices.otherDevice?.name || "il dispositivo associato"}`
                      : "Richiede almeno un dispositivo associato"}
                  </Text>
                </View>
                <Switch
                  value={pairedDevices?.isPaired ? iCloudAutoSync : false}
                  disabled={!pairedDevices?.isPaired}
                  onValueChange={handleToggleICloudAutoSync}
                  trackColor={{ false: "#39393d", true: "#34c759" }}
                  ios_backgroundColor="#39393d"
                />
              </TouchableOpacity>

              {/* Separatore orizzontale centrale */}
              <View style={styles.separator} />

              {/* Azioni Principali: Tasto Sincronizza */}
              <View style={styles.cloudHeroActionRow}>
                <NativeActionButton
                  label={isSyncingCloud ? "In corso..." : "Sincronizza"}
                  onPress={handleSyncCloud}
                  disabled={isCloudSyncBtnDisabled}
                  variant={isCloudSyncBtnDisabled ? "glass" : "filled"}
                  glow={!isCloudSyncBtnDisabled}
                  glowColor={theme.accent}
                  accentColor={theme.primary}
                  icon={
                    <Ionicons
                      name={isSyncingCloud ? "refresh" : "sync-outline"}
                      size={16}
                      color="#ffffff"
                    />
                  }
                  style={{
                    flex: 1,
                    width: "100%",
                    height: 44,
                    borderRadius: 22,
                    ...(!isCloudSyncBtnDisabled
                      ? {
                          shadowColor: theme.accent,
                          shadowOpacity: 0.45,
                          shadowRadius: 8,
                        }
                      : {}),
                  }}
                  pillStyle={{
                    height: 44,
                    borderRadius: 22,
                    paddingHorizontal: 14,
                    ...(isCloudSyncBtnDisabled
                      ? {
                          backgroundColor: "#2c2c2e",
                          borderColor: "rgba(255, 255, 255, 0.12)",
                        }
                      : {}),
                  }}
                  textStyle={styles.cloudPrimaryBtnPillText}
                />
              </View>
            </View>

            {/* Footnote sotto il box principale */}
            <Text style={styles.cloudBoxFootnote}>
              Mantieni allineati i tuoi orari, note, canali e presenze su tutti
              i tuoi dispositivi.
            </Text>

            {/* Box 2: I MIEI DISPOSITIVI */}
            <Text style={styles.sectionHeader}>I MIEI DISPOSITIVI</Text>
            <View style={styles.modalGroupedCard}>
              {/* Card: Questo Dispositivo */}
              <View style={styles.deviceRow}>
                <View
                  style={[
                    styles.deviceIconCircle,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Ionicons
                    name="phone-portrait"
                    size={18}
                    color={theme.primary}
                  />
                </View>
                <View style={{ flex: 1, paddingRight: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={styles.deviceNameText} numberOfLines={1}>
                      {pairedDevices?.myDevice?.name || "Questo iPhone"}
                    </Text>
                    <View
                      style={[
                        styles.myDeviceBadge,
                        {
                          backgroundColor: theme.subtle,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.myDeviceBadgeText,
                          { color: theme.primary },
                        ]}
                      >
                        Questo
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.deviceMetaText}>
                    {pairedDevices?.myDevice?.platform || "iOS"} • Attivo adesso
                  </Text>
                </View>
              </View>

              {/* Lista Dispositivi Associati oppure Empty Notice */}
              {pairedDevices?.isPaired &&
              pairedDevices.otherDevices &&
              pairedDevices.otherDevices.length > 0 ? (
                pairedDevices.otherDevices.map((dev) => (
                  <Fragment key={dev.id}>
                    <View style={styles.separator} />
                    <View style={styles.deviceRow}>
                      <View
                        style={[
                          styles.deviceIconCircle,
                          {
                            backgroundColor: "rgba(52, 199, 89, 0.15)",
                            borderColor: "rgba(52, 199, 89, 0.3)",
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name="phone-portrait"
                          size={18}
                          color="#34c759"
                        />
                      </View>
                      <View style={{ flex: 1, paddingRight: 4 }}>
                        <View
                          style={{ flexDirection: "row", alignItems: "center" }}
                        >
                          <Text style={styles.deviceNameText} numberOfLines={1}>
                            {dev.name}
                          </Text>
                          <View style={styles.pairedDeviceBadge}>
                            <Text style={styles.pairedDeviceBadgeText}>
                              Associato
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.deviceMetaText}>
                          {dev.platform} • Sinc:{" "}
                          {formatSyncDate(dev.lastActive)}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.dissociateBtn}
                        activeOpacity={0.7}
                        onPress={() => handleDissociateDevice(dev.id, dev.name)}
                      >
                        <Ionicons
                          name="link-outline"
                          size={13}
                          color="#ef4444"
                          style={{ marginRight: 3 }}
                        />
                        <Text style={styles.dissociateBtnText}>Dissocia</Text>
                      </TouchableOpacity>
                    </View>
                  </Fragment>
                ))
              ) : (
                <>
                  <View style={styles.separator} />
                  <View style={styles.unpairedNoticeBox}>
                    <View style={styles.unpairedNoticeHeader}>
                      <Ionicons
                        name="alert-circle-outline"
                        size={16}
                        color="#f59e0b"
                        style={{ marginRight: 5 }}
                      />
                      <Text style={styles.unpairedNoticeTitle}>
                        Nessun altro dispositivo associato
                      </Text>
                    </View>
                    <Text style={styles.unpairedNoticeDesc}>
                      Copia il codice e inseriscilo sul secondo dispositivo per
                      avviare la sincronizzazione.
                    </Text>
                  </View>
                </>
              )}
            </View>

            {/* Box 3: COLLEGA DISPOSITIVO */}
            <Text style={[styles.sectionHeader, { marginTop: 24 }]}>
              COLLEGA DISPOSITIVO
            </Text>
            <View style={styles.modalGroupedCard}>
              {pairedDevices?.isSlave ? (
                <View style={styles.cloudSlaveNoticeBox}>
                  <View
                    style={[
                      styles.cloudRestoreIconBadge,
                      {
                        backgroundColor: theme.subtle,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name="link-outline"
                      size={17}
                      color={theme.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cloudSlaveNoticeTitle}>
                      Dispositivo associato a un gruppo
                    </Text>
                    <Text style={styles.cloudSlaveNoticeSub}>
                      Questo dispositivo è attualmente collegato come slave a un
                      master. Non puoi collegarti ad altri dispositivi finché
                      non ti dissoci dal master attuale nell&apos;elenco sopra.
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.cloudLinkCodeBarRow}>
                  <TextInput
                    style={styles.cloudRestoreInput}
                    placeholder="Codice dispositivo (es. ST1234A o NOME)"
                    placeholderTextColor="#71717a"
                    value={restoreCodeInput}
                    onChangeText={setRestoreCodeInput}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleRestoreFromCloud}
                  />
                  {restoreCodeInput.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setRestoreCodeInput("")}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={{ marginRight: 8 }}
                    >
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color="#71717a"
                      />
                    </TouchableOpacity>
                  )}
                  <NativeActionButton
                    label=""
                    onPress={handleRestoreFromCloud}
                    disabled={!restoreCodeInput.trim() || isSyncingCloud}
                    variant={
                      !restoreCodeInput.trim() || isSyncingCloud
                        ? "glass"
                        : "filled"
                    }
                    glow={Boolean(restoreCodeInput.trim() && !isSyncingCloud)}
                    glowColor={theme.accent}
                    accentColor={theme.primary}
                    icon={
                      <Ionicons
                        name="link"
                        size={18}
                        color={
                          restoreCodeInput.trim() && !isSyncingCloud
                            ? "#ffffff"
                            : "#8e8e93"
                        }
                      />
                    }
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      flexShrink: 0,
                    }}
                    pillStyle={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      paddingHorizontal: 0,
                      ...(!restoreCodeInput.trim() || isSyncingCloud
                        ? {
                            backgroundColor: "#2c2c2e",
                            borderColor: "rgba(255, 255, 255, 0.12)",
                          }
                        : {}),
                    }}
                  />
                </View>
              )}
            </View>
            {!pairedDevices?.isSlave && (
              <Text style={styles.sectionFooter}>
                Inserisci il codice di un altro dispositivo per sincronizzare
                corso, canale, presenze e impostazioni di viaggio.
              </Text>
            )}
          </ScrollView>
        </View>
      </NativeSheetModal>
      )}

      {/* Modal Gestione Calendario Apple */}
      {calendarModalVisible && (
      <NativeSheetModal
        visible={calendarModalVisible}
        onClose={() => {
          Keyboard.dismiss();
          calendarModalVisibleRef.current = false;
          setCalendarModalVisible(false);
        }}
        title="Calendario Apple"
        backgroundColor={UNIFORM_MODAL_BG}
      >
        <View collapsable={false} style={styles.modalContainer}>
          <KeyboardAvoidingView
            collapsable={false}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            keyboardVerticalOffset={Platform.OS === "ios" ? 14 : 0}
            style={{ flex: 1 }}
          >
            <ScrollView
              ref={calendarScrollRef}
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              automaticallyAdjustKeyboardInsets={true}
              contentContainerStyle={{ paddingBottom: 140 }}
            >
              {/* Box 1: Hero Card Calendari Apple */}
              <View style={styles.cloudHeroCard}>
                <View style={styles.cloudHeroTop}>
                  <View
                    style={[
                      styles.cloudHeroIconBadge,
                      {
                        backgroundColor: theme.primary,
                        shadowColor: theme.primary,
                        shadowOpacity: 0.4,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 2 },
                        elevation: 4,
                      },
                    ]}
                  >
                    <Ionicons name="calendar" size={26} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={styles.cloudHeroTitle}>Calendari Apple</Text>
                    <Text style={styles.cloudHeroSub}>
                      {`Lezioni: ${
                        lastLessonsSyncTime
                          ? formatSyncDate(lastLessonsSyncTime)
                          : "Non sincronizzato"
                      } • Treni: ${
                        lastTrainsSyncTime
                          ? formatSyncDate(lastTrainsSyncTime)
                          : "Non sincronizzato"
                      }`}
                    </Text>
                    {hasAnyCalendarEnabled && (
                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          alignItems: "center",
                          rowGap: 4,
                          columnGap: 10,
                          marginTop: 6,
                        }}
                      >
                        {lessonsEnabled && (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                              flexShrink: 0,
                              maxWidth: "100%",
                            }}
                          >
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: lessonsColor,
                                borderWidth: StyleSheet.hairlineWidth,
                                borderColor: "rgba(255, 255, 255, 0.35)",
                              }}
                            />
                            <Text
                              style={{
                                fontSize: 11.5,
                                color: "#d4d4d8",
                                flexShrink: 0,
                              }}
                            >
                              {lessonsTitle}
                            </Text>
                          </View>
                        )}
                        {trainsEnabled && (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                              flexShrink: 0,
                              maxWidth: "100%",
                            }}
                          >
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: trainsColor,
                                borderWidth: StyleSheet.hairlineWidth,
                                borderColor: "rgba(255, 255, 255, 0.35)",
                              }}
                            />
                            <Text
                              style={{
                                fontSize: 11.5,
                                color: "#d4d4d8",
                                flexShrink: 0,
                              }}
                            >
                              {trainsTitle}
                            </Text>
                          </View>
                        )}
                        {trainsEnabled && trainsSeparateReturn && (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                              flexShrink: 0,
                              maxWidth: "100%",
                            }}
                          >
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: trainsReturnColor,
                                borderWidth: StyleSheet.hairlineWidth,
                                borderColor: "rgba(255, 255, 255, 0.35)",
                              }}
                            />
                            <Text
                              style={{
                                fontSize: 11.5,
                                color: "#d4d4d8",
                                flexShrink: 0,
                              }}
                            >
                              {trainsReturnTitle}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                </View>

                {/* Separatore */}
                <View style={styles.separator} />

                {/* Azione Principale: Tasto Sincronizza Calendari */}
                <View style={styles.cloudHeroActionRow}>
                  <NativeActionButton
                    label={
                      isSyncingCalendar ? "In corso..." : "Sincronizza adesso"
                    }
                    onPress={handleSyncCalendar}
                    disabled={isCalendarSyncBtnDisabled}
                    variant={isCalendarSyncBtnDisabled ? "glass" : "filled"}
                    glow={!isCalendarSyncBtnDisabled}
                    glowColor={theme.accent}
                    accentColor={theme.primary}
                    icon={
                      <Ionicons
                        name={isSyncingCalendar ? "refresh" : "sync-outline"}
                        size={16}
                        color="#ffffff"
                      />
                    }
                    style={{
                      flex: 1,
                      width: "100%",
                      height: 44,
                      borderRadius: 22,
                      ...(!isCalendarSyncBtnDisabled
                        ? {
                            shadowColor: theme.accent,
                            shadowOpacity: 0.45,
                            shadowRadius: 8,
                          }
                        : {}),
                    }}
                    pillStyle={{
                      height: 44,
                      borderRadius: 22,
                      paddingHorizontal: 14,
                      ...(isCalendarSyncBtnDisabled
                        ? {
                            backgroundColor: "#2c2c2e",
                            borderColor: "rgba(255, 255, 255, 0.12)",
                          }
                        : {}),
                    }}
                    textStyle={styles.cloudPrimaryBtnPillText}
                  />
                </View>
              </View>

              {/* Segmented Control per dividere lezioni e treni (nel colore del tema) */}
              <View style={styles.modalSegmentedContainer}>
                {isNativeIos ? (
                  <SegmentedControl
                    key={`seg-calendar-${theme.primary}`}
                    values={["Lezioni", "Treni"]}
                    selectedIndex={activeCalendarTab === "lessons" ? 0 : 1}
                    onChange={(event) => {
                      const idx = event.nativeEvent.selectedSegmentIndex;
                      setActiveCalendarTab(idx === 0 ? "lessons" : "trains");
                    }}
                    appearance="dark"
                    tintColor={theme.primary}
                    fontStyle={{
                      fontSize: 13.5,
                      fontWeight: "600",
                      color: "#a1a1aa",
                    }}
                    activeFontStyle={{
                      fontSize: 13.5,
                      fontWeight: "700",
                      color: "#ffffff",
                    }}
                    style={styles.modalSegmentedControl}
                  />
                ) : (
                  <View style={styles.calendarTabContainer}>
                    <TouchableOpacity
                      style={[
                        styles.calendarTabBtn,
                        activeCalendarTab === "lessons" && [
                          styles.calendarTabBtnActive,
                          {
                            backgroundColor: theme.primary,
                            shadowColor: theme.primary,
                            shadowOpacity: 0.45,
                            shadowRadius: 6,
                          },
                        ],
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setActiveCalendarTab("lessons")}
                    >
                      <Text
                        style={[
                          styles.calendarTabText,
                          activeCalendarTab === "lessons" &&
                            styles.calendarTabTextActive,
                        ]}
                      >
                        Lezioni
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.calendarTabBtn,
                        activeCalendarTab === "trains" && [
                          styles.calendarTabBtnActive,
                          {
                            backgroundColor: theme.primary,
                            shadowColor: theme.primary,
                            shadowOpacity: 0.45,
                            shadowRadius: 6,
                          },
                        ],
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setActiveCalendarTab("trains")}
                    >
                      <Text
                        style={[
                          styles.calendarTabText,
                          activeCalendarTab === "trains" &&
                            styles.calendarTabTextActive,
                        ]}
                      >
                        Treni
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* SCHEDA 1: LEZIONI */}
              {activeCalendarTab === "lessons" && (
                <>
                  <Text style={styles.sectionHeader}>
                    SINCRONIZZAZIONE LEZIONI
                  </Text>
                  <View style={styles.modalGroupedCard}>
                    {/* Switch Abilita */}
                    <View style={styles.cloudAutoSyncRow}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.cloudAutoSyncTitle}>
                          Calendario lezioni
                        </Text>
                        <Text style={styles.cloudAutoSyncSub}>
                          Crea e sincronizza il calendario dedicato per tutte le
                          lezioni.
                        </Text>
                      </View>
                      <Switch
                        value={lessonsEnabled}
                        onValueChange={(val) =>
                          handleToggleCalendarEnabled("lessons", val)
                        }
                        disabled={isSyncingCalendar || isDeletingCalendar}
                        trackColor={{ false: "#39393d", true: "#34c759" }}
                        ios_backgroundColor="#39393d"
                      />
                    </View>

                    <View style={styles.separator} />

                    {/* Switch Auto-Sync */}
                    <View style={styles.cloudAutoSyncRow}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.cloudAutoSyncTitle}>
                          Sincronizzazione automatica
                        </Text>
                        <Text style={styles.cloudAutoSyncSub}>
                          Aggiorna le lezioni su Apple Calendar ad ogni avvio se
                          l&apos;orario, le aule o gli avvisi sono cambiati.
                        </Text>
                      </View>
                      <Switch
                        value={lessonsAutoSync}
                        onValueChange={handleToggleLessonsAutoSync}
                        disabled={!lessonsEnabled}
                        trackColor={{ false: "#39393d", true: "#34c759" }}
                        ios_backgroundColor="#39393d"
                      />
                    </View>
                  </View>

                  {/* Nome Calendario Lezioni */}
                  <Text style={styles.sectionHeader}>
                    NOME CALENDARIO LEZIONI
                  </Text>
                  <View style={styles.modalGroupedCard}>
                    <View style={{ padding: 16 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          color: "#8e8e93",
                          lineHeight: 18,
                          marginBottom: 12,
                        }}
                      >
                        Personalizza il titolo del calendario
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <View
                          style={{
                            flex: 1,
                            flexDirection: "row",
                            alignItems: "center",
                            backgroundColor: "#151516",
                            borderRadius: 12,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: "rgba(255, 255, 255, 0.15)",
                            paddingHorizontal: 12,
                            height: 44,
                          }}
                        >
                          <View
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: 5.5,
                              backgroundColor: lessonsColor,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: "rgba(255, 255, 255, 0.35)",
                              marginRight: 8,
                            }}
                          />
                          <TextInput
                            style={{
                              flex: 1,
                              height: 44,
                              color: "#ffffff",
                              fontSize: 14,
                              paddingVertical: 0,
                            }}
                            value={lessonsTitleInput}
                            onChangeText={setLessonsTitleInput}
                            placeholder={DEFAULT_LESSONS_CALENDAR_TITLE}
                            placeholderTextColor="#636366"
                            autoCapitalize="sentences"
                            autoCorrect={false}
                            returnKeyType="done"
                            onSubmitEditing={handleSaveLessonsTitle}
                            onFocus={() => {
                              setTimeout(() => {
                                calendarScrollRef.current?.scrollTo({
                                  y: 160,
                                  animated: true,
                                });
                              }, 120);
                            }}
                          />
                          {lessonsTitleInput.length > 0 && (
                            <TouchableOpacity
                              onPress={() => setLessonsTitleInput("")}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              style={{ padding: 4 }}
                            >
                              <Ionicons
                                name="close-circle"
                                size={16}
                                color="#71717a"
                              />
                            </TouchableOpacity>
                          )}
                        </View>

                        <NativeActionButton
                          label={isSavingLessonsTitle ? "..." : "Salva"}
                          onPress={handleSaveLessonsTitle}
                          disabled={
                            !lessonsTitleInput.trim() ||
                            lessonsTitleInput.trim() === lessonsTitle ||
                            isSavingLessonsTitle
                          }
                          variant={
                            !lessonsTitleInput.trim() ||
                            lessonsTitleInput.trim() === lessonsTitle ||
                            isSavingLessonsTitle
                              ? "glass"
                              : "filled"
                          }
                          glow={Boolean(
                            lessonsTitleInput.trim() &&
                            lessonsTitleInput.trim() !== lessonsTitle &&
                            !isSavingLessonsTitle,
                          )}
                          glowColor={theme.accent}
                          accentColor={theme.primary}
                          style={{
                            height: 44,
                            borderRadius: 22,
                            minWidth: 92,
                            flexShrink: 0,
                            ...(lessonsTitleInput.trim() &&
                            lessonsTitleInput.trim() !== lessonsTitle &&
                            !isSavingLessonsTitle
                              ? {
                                  shadowColor: theme.accent,
                                  shadowOpacity: 0.45,
                                  shadowRadius: 8,
                                }
                              : {}),
                          }}
                          pillStyle={{
                            height: 44,
                            borderRadius: 22,
                            paddingHorizontal: 16,
                            ...(!lessonsTitleInput.trim() ||
                            lessonsTitleInput.trim() === lessonsTitle ||
                            isSavingLessonsTitle
                              ? {
                                  backgroundColor: "#2c2c2e",
                                  borderColor: "rgba(255, 255, 255, 0.12)",
                                }
                              : {}),
                          }}
                          textStyle={{
                            color: "#ffffff",
                            fontSize: 14,
                            fontWeight: "600",
                            letterSpacing: -0.2,
                          }}
                        />
                      </View>
                      {(lessonsTitle !== DEFAULT_LESSONS_CALENDAR_TITLE ||
                        lessonsHasCustomColor) && (
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 16,
                            marginTop: 12,
                          }}
                        >
                          {lessonsTitle !== DEFAULT_LESSONS_CALENDAR_TITLE && (
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={handleResetLessonsTitle}
                            >
                              <Text
                                style={{
                                  fontSize: 12.5,
                                  color: theme.accent,
                                  fontWeight: "500",
                                }}
                              >
                                Ripristina nome predefinito
                              </Text>
                            </TouchableOpacity>
                          )}
                          {lessonsHasCustomColor && (
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() =>
                                handleResetCalendarColor("lessons")
                              }
                            >
                              <Text
                                style={{
                                  fontSize: 12.5,
                                  color: theme.accent,
                                  fontWeight: "500",
                                }}
                              >
                                Ripristina colore tema
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Avviso Notifica Lezioni */}
                  <CalendarAlertSection
                    sectionTitle="AVVISO LEZIONI"
                    footerText="Scegli quando ricevere l'avviso su Apple Calendar per ogni lezione sincronizzata."
                    options={CALENDAR_LESSONS_ALERT_OPTIONS}
                    config={lessonsAlertConfig}
                    theme={theme}
                    onSelectType={handleSelectLessonsAlert}
                    onChangeCustomMinutes={handleChangeLessonsCustomMinutes}
                  />
                </>
              )}

              {/* SCHEDA 2: TRENI */}
              {activeCalendarTab === "trains" && (
                <>
                  <Text style={styles.sectionHeader}>
                    SINCRONIZZAZIONE TRENI
                  </Text>
                  <View style={styles.modalGroupedCard}>
                    {/* Switch Abilita */}
                    <View style={styles.cloudAutoSyncRow}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.cloudAutoSyncTitle}>
                          Calendario treni
                        </Text>
                        <Text style={styles.cloudAutoSyncSub}>
                          Crea e sincronizza il calendario con i treni di andata
                          e ritorno.
                        </Text>
                      </View>
                      <Switch
                        value={trainsEnabled}
                        onValueChange={(val) =>
                          handleToggleCalendarEnabled("trains", val)
                        }
                        disabled={isSyncingCalendar || isDeletingCalendar}
                        trackColor={{ false: "#39393d", true: "#34c759" }}
                        ios_backgroundColor="#39393d"
                      />
                    </View>

                    <View style={styles.separator} />

                    {/* Switch Auto-Sync */}
                    <View style={styles.cloudAutoSyncRow}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.cloudAutoSyncTitle}>
                          Sincronizzazione automatica
                        </Text>
                        <Text style={styles.cloudAutoSyncSub}>
                          Ricalcola e aggiorna automaticamente i treni ad ogni
                          cambio di orario, tragitto o avvisi.
                        </Text>
                      </View>
                      <Switch
                        value={trainsAutoSync}
                        onValueChange={handleToggleTrainsAutoSync}
                        disabled={!trainsEnabled}
                        trackColor={{ false: "#39393d", true: "#34c759" }}
                        ios_backgroundColor="#39393d"
                      />
                    </View>

                    <View style={styles.separator} />

                    {/* Destinazione treni ritorno con Segmented UI */}
                    <View
                      style={{ paddingHorizontal: 16, paddingVertical: 14 }}
                    >
                      <Text style={styles.cloudAutoSyncTitle}>
                        Gestione calendario
                      </Text>
                      <Text
                        style={[styles.cloudAutoSyncSub, { marginBottom: 12 }]}
                      >
                        Scegli se raggruppare andata e ritorno nello stesso
                        calendario o creare due calendari distinti.
                      </Text>

                      {isNativeIos ? (
                        <SegmentedControl
                          key={`seg-return-dest-${theme.primary}-${trainsSeparateReturn ? "sep" : "uni"}`}
                          values={["Stesso calendario", "Calendario separato"]}
                          selectedIndex={trainsSeparateReturn ? 1 : 0}
                          onChange={(event) => {
                            const idx = event.nativeEvent.selectedSegmentIndex;
                            handleToggleTrainsSeparateReturn(idx === 1);
                          }}
                          appearance="dark"
                          tintColor={theme.primary}
                          fontStyle={{
                            fontSize: 13,
                            fontWeight: "600",
                            color: "#a1a1aa",
                          }}
                          activeFontStyle={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: "#ffffff",
                          }}
                          style={{ height: 38, borderRadius: 10 }}
                        />
                      ) : (
                        <View style={{ flexDirection: "row", gap: 10 }}>
                          <TouchableOpacity
                            style={[
                              styles.alertQuickChip,
                              !trainsSeparateReturn && [
                                styles.alertChipActive,
                                {
                                  backgroundColor: `${theme.primary}25`,
                                  borderColor: theme.primary,
                                  shadowColor: theme.primary,
                                },
                              ],
                              {
                                flex: 1,
                                height: 42,
                                justifyContent: "center",
                                borderRadius: 12,
                              },
                            ]}
                            activeOpacity={0.7}
                            onPress={() =>
                              handleToggleTrainsSeparateReturn(false)
                            }
                          >
                            <Ionicons
                              name={
                                !trainsSeparateReturn
                                  ? "checkmark-circle"
                                  : "git-merge-outline"
                              }
                              size={15}
                              color={
                                !trainsSeparateReturn ? theme.accent : "#8e8e93"
                              }
                              style={{ marginRight: 6 }}
                            />
                            <Text
                              style={[
                                styles.alertChipText,
                                !trainsSeparateReturn && [
                                  styles.alertChipTextActive,
                                  { color: theme.accent, fontWeight: "700" },
                                ],
                              ]}
                              numberOfLines={1}
                            >
                              Stesso calendario
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.alertQuickChip,
                              trainsSeparateReturn && [
                                styles.alertChipActive,
                                {
                                  backgroundColor: `${theme.primary}25`,
                                  borderColor: theme.primary,
                                  shadowColor: theme.primary,
                                },
                              ],
                              {
                                flex: 1,
                                height: 42,
                                justifyContent: "center",
                                borderRadius: 12,
                              },
                            ]}
                            activeOpacity={0.7}
                            onPress={() =>
                              handleToggleTrainsSeparateReturn(true)
                            }
                          >
                            <Ionicons
                              name={
                                trainsSeparateReturn
                                  ? "checkmark-circle"
                                  : "copy-outline"
                              }
                              size={15}
                              color={
                                trainsSeparateReturn ? theme.accent : "#8e8e93"
                              }
                              style={{ marginRight: 6 }}
                            />
                            <Text
                              style={[
                                styles.alertChipText,
                                trainsSeparateReturn && [
                                  styles.alertChipTextActive,
                                  { color: theme.accent, fontWeight: "700" },
                                ],
                              ]}
                              numberOfLines={1}
                            >
                              Calendario separato
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Nome Calendario Treni (Andata o Unificato) */}
                  <Text style={styles.sectionHeader}>
                    {trainsSeparateReturn
                      ? "NOME CALENDARIO TRENI ANDATA"
                      : "NOME CALENDARIO TRENI"}
                  </Text>
                  <View style={styles.modalGroupedCard}>
                    <View style={{ padding: 16 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          color: "#8e8e93",
                          lineHeight: 18,
                          marginBottom: 12,
                        }}
                      >
                        {trainsSeparateReturn
                          ? "Personalizza il titolo del calendario"
                          : "Personalizza il titolo del calendario"}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <View
                          style={{
                            flex: 1,
                            flexDirection: "row",
                            alignItems: "center",
                            backgroundColor: "#151516",
                            borderRadius: 12,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: "rgba(255, 255, 255, 0.15)",
                            paddingHorizontal: 12,
                            height: 44,
                          }}
                        >
                          <View
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: 5.5,
                              backgroundColor: trainsColor,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: "rgba(255, 255, 255, 0.35)",
                              marginRight: 8,
                            }}
                          />
                          <TextInput
                            style={{
                              flex: 1,
                              height: 44,
                              color: "#ffffff",
                              fontSize: 14,
                              paddingVertical: 0,
                            }}
                            value={trainsTitleInput}
                            onChangeText={setTrainsTitleInput}
                            placeholder={
                              trainsSeparateReturn
                                ? DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE
                                : DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE
                            }
                            placeholderTextColor="#636366"
                            autoCapitalize="sentences"
                            autoCorrect={false}
                            returnKeyType="done"
                            onSubmitEditing={handleSaveTrainsTitle}
                            onFocus={() => {
                              setTimeout(() => {
                                calendarScrollRef.current?.scrollTo({
                                  y: 160,
                                  animated: true,
                                });
                              }, 120);
                            }}
                          />
                          {trainsTitleInput.length > 0 && (
                            <TouchableOpacity
                              onPress={() => setTrainsTitleInput("")}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              style={{ padding: 4 }}
                            >
                              <Ionicons
                                name="close-circle"
                                size={16}
                                color="#71717a"
                              />
                            </TouchableOpacity>
                          )}
                        </View>

                        <NativeActionButton
                          label={isSavingTrainsTitle ? "..." : "Salva"}
                          onPress={handleSaveTrainsTitle}
                          disabled={
                            !trainsTitleInput.trim() ||
                            trainsTitleInput.trim() === trainsTitle ||
                            isSavingTrainsTitle
                          }
                          variant={
                            !trainsTitleInput.trim() ||
                            trainsTitleInput.trim() === trainsTitle ||
                            isSavingTrainsTitle
                              ? "glass"
                              : "filled"
                          }
                          glow={Boolean(
                            trainsTitleInput.trim() &&
                            trainsTitleInput.trim() !== trainsTitle &&
                            !isSavingTrainsTitle,
                          )}
                          glowColor={theme.accent}
                          accentColor={theme.primary}
                          style={{
                            height: 44,
                            borderRadius: 22,
                            minWidth: 92,
                            flexShrink: 0,
                            ...(trainsTitleInput.trim() &&
                            trainsTitleInput.trim() !== trainsTitle &&
                            !isSavingTrainsTitle
                              ? {
                                  shadowColor: theme.accent,
                                  shadowOpacity: 0.45,
                                  shadowRadius: 8,
                                }
                              : {}),
                          }}
                          pillStyle={{
                            height: 44,
                            borderRadius: 22,
                            paddingHorizontal: 16,
                            ...(!trainsTitleInput.trim() ||
                            trainsTitleInput.trim() === trainsTitle ||
                            isSavingTrainsTitle
                              ? {
                                  backgroundColor: "#2c2c2e",
                                  borderColor: "rgba(255, 255, 255, 0.12)",
                                }
                              : {}),
                          }}
                          textStyle={{
                            color: "#ffffff",
                            fontSize: 14,
                            fontWeight: "600",
                            letterSpacing: -0.2,
                          }}
                        />
                      </View>
                      {(trainsTitle !==
                        (trainsSeparateReturn
                          ? DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE
                          : DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE) ||
                        trainsHasCustomColor) && (
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 16,
                            marginTop: 12,
                          }}
                        >
                          {trainsTitle !==
                            (trainsSeparateReturn
                              ? DEFAULT_TRAIN_OUTBOUND_CALENDAR_TITLE
                              : DEFAULT_TRAIN_UNIFIED_CALENDAR_TITLE) && (
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={handleResetTrainsTitle}
                            >
                              <Text
                                style={{
                                  fontSize: 12.5,
                                  color: theme.accent,
                                  fontWeight: "500",
                                }}
                              >
                                Ripristina nome predefinito
                              </Text>
                            </TouchableOpacity>
                          )}
                          {trainsHasCustomColor && (
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => handleResetCalendarColor("trains")}
                            >
                              <Text
                                style={{
                                  fontSize: 12.5,
                                  color: theme.accent,
                                  fontWeight: "500",
                                }}
                              >
                                Ripristina colore tema
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Nome Calendario Treni Ritorno (se separato) */}
                  {trainsSeparateReturn && (
                    <>
                      <Text style={styles.sectionHeader}>
                        NOME CALENDARIO TRENI RITORNO
                      </Text>
                      <View style={styles.modalGroupedCard}>
                        <View style={{ padding: 16 }}>
                          <Text
                            style={{
                              fontSize: 13,
                              color: "#8e8e93",
                              lineHeight: 18,
                              marginBottom: 12,
                            }}
                          >
                            Personalizza il titolo visibile per il calendario
                            separato dei treni di ritorno.
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 10,
                            }}
                          >
                            <View
                              style={{
                                flex: 1,
                                flexDirection: "row",
                                alignItems: "center",
                                backgroundColor: "#151516",
                                borderRadius: 12,
                                borderWidth: StyleSheet.hairlineWidth,
                                borderColor: "rgba(255, 255, 255, 0.15)",
                                paddingHorizontal: 12,
                                height: 44,
                              }}
                            >
                              <View
                                style={{
                                  width: 11,
                                  height: 11,
                                  borderRadius: 5.5,
                                  backgroundColor: trainsReturnColor,
                                  borderWidth: StyleSheet.hairlineWidth,
                                  borderColor: "rgba(255, 255, 255, 0.35)",
                                  marginRight: 8,
                                }}
                              />
                              <TextInput
                                style={{
                                  flex: 1,
                                  height: 44,
                                  color: "#ffffff",
                                  fontSize: 14,
                                  paddingVertical: 0,
                                }}
                                value={trainsReturnTitleInput}
                                onChangeText={setTrainsReturnTitleInput}
                                placeholder={
                                  DEFAULT_TRAIN_RETURN_CALENDAR_TITLE
                                }
                                placeholderTextColor="#636366"
                                autoCapitalize="sentences"
                                autoCorrect={false}
                                returnKeyType="done"
                                onSubmitEditing={handleSaveTrainsReturnTitle}
                                onFocus={() => {
                                  setTimeout(() => {
                                    calendarScrollRef.current?.scrollTo({
                                      y: 220,
                                      animated: true,
                                    });
                                  }, 120);
                                }}
                              />
                              {trainsReturnTitleInput.length > 0 && (
                                <TouchableOpacity
                                  onPress={() => setTrainsReturnTitleInput("")}
                                  hitSlop={{
                                    top: 8,
                                    bottom: 8,
                                    left: 8,
                                    right: 8,
                                  }}
                                  style={{ padding: 4 }}
                                >
                                  <Ionicons
                                    name="close-circle"
                                    size={16}
                                    color="#71717a"
                                  />
                                </TouchableOpacity>
                              )}
                            </View>

                            <NativeActionButton
                              label={
                                isSavingTrainsReturnTitle ? "..." : "Salva"
                              }
                              onPress={handleSaveTrainsReturnTitle}
                              disabled={
                                !trainsReturnTitleInput.trim() ||
                                trainsReturnTitleInput.trim() ===
                                  trainsReturnTitle ||
                                isSavingTrainsReturnTitle
                              }
                              variant={
                                !trainsReturnTitleInput.trim() ||
                                trainsReturnTitleInput.trim() ===
                                  trainsReturnTitle ||
                                isSavingTrainsReturnTitle
                                  ? "glass"
                                  : "filled"
                              }
                              glow={Boolean(
                                trainsReturnTitleInput.trim() &&
                                trainsReturnTitleInput.trim() !==
                                  trainsReturnTitle &&
                                !isSavingTrainsReturnTitle,
                              )}
                              glowColor={theme.accent}
                              accentColor={theme.primary}
                              style={{
                                height: 44,
                                borderRadius: 22,
                                minWidth: 92,
                                flexShrink: 0,
                                ...(trainsReturnTitleInput.trim() &&
                                trainsReturnTitleInput.trim() !==
                                  trainsReturnTitle &&
                                !isSavingTrainsReturnTitle
                                  ? {
                                      shadowColor: theme.accent,
                                      shadowOpacity: 0.45,
                                      shadowRadius: 8,
                                    }
                                  : {}),
                              }}
                              pillStyle={{
                                height: 44,
                                borderRadius: 22,
                                paddingHorizontal: 16,
                                ...(!trainsReturnTitleInput.trim() ||
                                trainsReturnTitleInput.trim() ===
                                  trainsReturnTitle ||
                                isSavingTrainsReturnTitle
                                  ? {
                                      backgroundColor: "#2c2c2e",
                                      borderColor: "rgba(255, 255, 255, 0.12)",
                                    }
                                  : {}),
                              }}
                              textStyle={{
                                color: "#ffffff",
                                fontSize: 14,
                                fontWeight: "600",
                                letterSpacing: -0.2,
                              }}
                            />
                          </View>
                          {(trainsReturnTitle !==
                            DEFAULT_TRAIN_RETURN_CALENDAR_TITLE ||
                            trainsReturnHasCustomColor) && (
                            <View
                              style={{
                                flexDirection: "row",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: 16,
                                marginTop: 12,
                              }}
                            >
                              {trainsReturnTitle !==
                                DEFAULT_TRAIN_RETURN_CALENDAR_TITLE && (
                                <TouchableOpacity
                                  activeOpacity={0.7}
                                  onPress={handleResetTrainsReturnTitle}
                                >
                                  <Text
                                    style={{
                                      fontSize: 12.5,
                                      color: theme.accent,
                                      fontWeight: "500",
                                    }}
                                  >
                                    Ripristina nome predefinito
                                  </Text>
                                </TouchableOpacity>
                              )}
                              {trainsReturnHasCustomColor && (
                                <TouchableOpacity
                                  activeOpacity={0.7}
                                  onPress={() =>
                                    handleResetCalendarColor("trains_return")
                                  }
                                >
                                  <Text
                                    style={{
                                      fontSize: 12.5,
                                      color: theme.accent,
                                      fontWeight: "500",
                                    }}
                                  >
                                    Ripristina colore tema
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          )}
                        </View>
                      </View>
                    </>
                  )}

                  {/* Avviso Notifica Treni */}
                  <CalendarAlertSection
                    sectionTitle="AVVISO NATIVO TRENI"
                    footerText="Scegli quando ricevere l'avviso nativo su Apple Calendar per i treni sincronizzati."
                    options={CALENDAR_TRAINS_ALERT_OPTIONS}
                    config={trainsAlertConfig}
                    theme={theme}
                    onSelectType={handleSelectTrainsAlert}
                    onChangeCustomMinutes={handleChangeTrainsCustomMinutes}
                  />
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </NativeSheetModal>
      )}

      {tuitionModalVisible && (
        <TuitionFeesModal
          visible={tuitionModalVisible}
          onClose={() => setTuitionModalVisible(false)}
          data={tuitionData}
          userState={tuitionUserState}
          onDataUpdated={setTuitionData}
          onUserStateUpdated={setTuitionUserState}
        />
      )}

      {studentModalVisible && (
        <StudentInfoModal
          visible={studentModalVisible}
          onClose={() => setStudentModalVisible(false)}
          initialMatricola={tempMatricola}
          initialEmail={tempEmail}
          themePrimary={theme.primary}
          themeAccent={theme.accent}
          onSave={async ({ matricola, email }) => {
            await saveStudentInfo({ matricola, email });
            const fresh = await getStudentInfo();
            setStudentInfo(fresh);
          }}
        />
      )}

      {/* Modal 1: Lista Documenti e link salvati con Context Menu e Swipe-to-Delete */}
      {docsListModalVisible && (
      <NativeSheetModal
        visible={docsListModalVisible}
        onClose={() => setDocsListModalVisible(false)}
        title="Documenti e link"
        backgroundColor={UNIFORM_MODAL_BG}
        rightActions={[
          {
            label: "Aggiungi",
            sfSymbol: "plus",
            prominent: true,
            tintColor: theme.primary,
            onPress: handleOpenAddBatchModal,
          },
        ]}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width - 32;
            if (w > 0 && Math.abs(w - docContainerWidth) > 1) {
              setDocContainerWidth(w);
            }
          }}
        >
          {savedDocs.length === 0 ? (
            <View style={styles.modalEmptyStateContainer}>
              <View
                style={[
                  styles.modalEmptyStateIconCircle,
                  { backgroundColor: theme.subtle },
                ]}
              >
                <Ionicons
                  name="folder-open-outline"
                  size={36}
                  color={theme.accent}
                />
              </View>
              <Text style={styles.modalEmptyStateTitle}>
                Nessun documento salvato
              </Text>
              <Text style={styles.modalEmptyStateSub}>
                Tocca il pulsante &quot;+&quot; in alto a destra per aggiungere
                link, file o note.
              </Text>
            </View>
          ) : (
            <>
              {savedDocs.map((doc) => {
                let iconName: any = "link-outline";
                if (doc.type === "file") iconName = "document-text-outline";
                else if (doc.type === "note") iconName = "reader-outline";
                else if (
                  doc.url?.includes("drive.google") ||
                  doc.url?.includes("docs.google")
                ) {
                  iconName = "cloud-outline";
                }

                let subtitle = "";
                if (doc.type === "link") {
                  subtitle = doc.url
                    ? doc.url.replace(/^https?:\/\//i, "").split("/")[0]
                    : "Link web";
                  if (doc.note) subtitle += ` • ${doc.note}`;
                } else if (doc.type === "file") {
                  subtitle = [
                    doc.fileName || "File",
                    formatDocFileSize(doc.fileSize),
                    doc.note,
                  ]
                    .filter(Boolean)
                    .join(" • ");
                } else if (doc.type === "note") {
                  subtitle = doc.note || "Nota personale";
                }

                return (
                  <SwipeActionsRow
                    key={doc.id}
                    marginBottom={10}
                    borderRadius={CARD_RADIUS.card}
                    style={{ width: docCardWidth }}
                    resetSignal={docsListModalVisible ? 1 : 0}
                    autoCloseDelayMs={4000}
                    onPressEdit={() => handleOpenEditModal(doc)}
                    onPressDelete={() =>
                      handleDeleteDocDirectly(doc.id, doc.title)
                    }
                  >
                    <DocumentContextMenu
                      doc={doc}
                      isNativeAvailable={isNativeComponentAvailable}
                      cornerRadius={CARD_RADIUS.card}
                      onOpen={() => handleOpenItem(doc)}
                      onCopyLink={
                        doc.type === "link" || Boolean(doc.url)
                          ? () => handleCopyDocLink(doc)
                          : undefined
                      }
                      onEdit={() => handleOpenEditModal(doc)}
                      onDelete={() =>
                        handleDeleteDocDirectly(doc.id, doc.title)
                      }
                      style={{ width: docCardWidth }}
                    >
                      <TouchableOpacity
                        style={[styles.docItemCard, { width: docCardWidth }]}
                        activeOpacity={0.7}
                        onPress={() => handleOpenItem(doc)}
                      >
                        <View
                          style={[
                            styles.iconBox,
                            {
                              backgroundColor: theme.subtle,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name={iconName}
                            size={18}
                            color={theme.accent}
                          />
                        </View>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text
                            style={styles.docItemCardTitle}
                            numberOfLines={1}
                          >
                            {doc.title}
                          </Text>
                          <Text style={styles.docItemCardSub} numberOfLines={1}>
                            {subtitle}
                          </Text>
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={15}
                          color="#48484a"
                          style={{ marginLeft: 6 }}
                        />
                      </TouchableOpacity>
                    </DocumentContextMenu>
                  </SwipeActionsRow>
                );
              })}
            </>
          )}
        </ScrollView>
      </NativeSheetModal>
      )}

      {/* Modal 2: Aggiungi Elementi (Multi-item con tasto '+' e tick separati in alto a destra) */}
      {batchAddModalVisible && (
      <NativeSheetModal
        visible={batchAddModalVisible}
        onClose={() => {
          setBatchAddModalVisible(false);
          setBatchDrafts([]);
        }}
        title="Nuovi elementi"
        backgroundColor={UNIFORM_MODAL_BG}
        rightActions={[
          {
            label: "Altro",
            sfSymbol: "plus",
            tintColor: theme.primary,
            onPress: handleAddBatchSlot,
            accessibilityLabel: "Aggiungi un altro elemento",
          },
          {
            label: "Salva modifiche",
            sfSymbol: "checkmark",
            prominent: true,
            tintColor: theme.primary,
            onPress: handleSaveBatchDrafts,
            accessibilityLabel: "Salva elementi",
          },
        ]}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          {batchDrafts.map((draft, idx) => (
            <View key={draft.tempId} style={styles.batchCardContainer}>
              <View style={styles.batchCardHeader}>
                <Text style={styles.batchCardTitle}>Elemento {idx + 1}</Text>
                {batchDrafts.length > 1 && (
                  <TouchableOpacity
                    onPress={() => handleRemoveBatchSlot(draft.tempId)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={17} color="#ef4444" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Selettore Segmented UI: Link | File | Nota */}
              <View style={styles.modalSegmentedContainer}>
                {isNativeComponentAvailable ? (
                  <SegmentedControl
                    key={`seg-batch-doc-${draft.tempId}-${theme.primary}`}
                    values={["Link", "File", "Nota"]}
                    selectedIndex={
                      draft.type === "link" ? 0 : draft.type === "file" ? 1 : 2
                    }
                    onChange={(event) => {
                      const selected = event.nativeEvent.selectedSegmentIndex;
                      const nextType: SavedItemType =
                        selected === 0
                          ? "link"
                          : selected === 1
                            ? "file"
                            : "note";
                      handleUpdateDraft(draft.tempId, "type", nextType);
                    }}
                    appearance="dark"
                    tintColor={theme.primary}
                    fontStyle={{
                      fontSize: 13.5,
                      fontWeight: "600",
                      color: "#a1a1aa",
                    }}
                    activeFontStyle={{
                      fontSize: 13.5,
                      fontWeight: "700",
                      color: "#ffffff",
                    }}
                    style={styles.modalSegmentedControl}
                  />
                ) : (
                  <View style={styles.batchTypeSelector}>
                    {(["link", "file", "note"] as SavedItemType[]).map(
                      (tKey, i) => {
                        const labels = ["Link", "File", "Nota"];
                        const active = draft.type === tKey;
                        return (
                          <TouchableOpacity
                            key={tKey}
                            style={[
                              styles.batchTypeBtn,
                              active && [
                                styles.batchTypeBtnActive,
                                { backgroundColor: theme.primary },
                              ],
                            ]}
                            onPress={() =>
                              handleUpdateDraft(draft.tempId, "type", tKey)
                            }
                          >
                            <Text
                              style={[
                                styles.batchTypeBtnText,
                                active && styles.batchTypeBtnTextActive,
                              ]}
                            >
                              {labels[i]}
                            </Text>
                          </TouchableOpacity>
                        );
                      },
                    )}
                  </View>
                )}
              </View>

              <View style={styles.modalCardGroup}>
                <View style={styles.modalInputRow}>
                  <View style={styles.modalInputIconBox}>
                    <Ionicons
                      name="text-outline"
                      size={17}
                      color={theme.accent}
                    />
                  </View>
                  <TextInput
                    style={styles.modalTextInput}
                    placeholder="Titolo"
                    placeholderTextColor="#71717a"
                    value={draft.title}
                    onChangeText={(text) =>
                      handleUpdateDraft(draft.tempId, "title", text)
                    }
                    returnKeyType="next"
                  />
                  {draft.title.length > 0 && (
                    <TouchableOpacity
                      onPress={() =>
                        handleUpdateDraft(draft.tempId, "title", "")
                      }
                    >
                      <Ionicons name="close-circle" size={16} color="#71717a" />
                    </TouchableOpacity>
                  )}
                </View>

                {draft.type === "link" && (
                  <>
                    <View style={styles.separator} />
                    <View style={styles.modalInputRow}>
                      <View style={styles.modalInputIconBox}>
                        <Ionicons
                          name="globe-outline"
                          size={17}
                          color={theme.accent}
                        />
                      </View>
                      <TextInput
                        style={styles.modalTextInput}
                        placeholder="Link o URL"
                        placeholderTextColor="#71717a"
                        value={draft.url}
                        onChangeText={(text) =>
                          handleUpdateDraft(draft.tempId, "url", text)
                        }
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                      />
                      {draft.url.length > 0 && (
                        <TouchableOpacity
                          onPress={() =>
                            handleUpdateDraft(draft.tempId, "url", "")
                          }
                        >
                          <Ionicons
                            name="close-circle"
                            size={16}
                            color="#71717a"
                          />
                        </TouchableOpacity>
                      )}
                    </View>
                  </>
                )}

                {draft.type === "file" && (
                  <FileSourceSection
                    item={draft}
                    accent={theme.accent}
                    onPick={() => handlePickFileForDraft(draft.tempId)}
                  />
                )}

                {draft.type === "note" ? (
                  <>
                    <View style={styles.separator} />
                    <View
                      style={[
                        styles.modalInputRow,
                        { alignItems: "flex-start" },
                      ]}
                    >
                      <View
                        style={[styles.modalInputIconBox, { marginTop: 1 }]}
                      >
                        <Ionicons
                          name="create-outline"
                          size={17}
                          color={theme.accent}
                        />
                      </View>
                      <TextInput
                        style={[
                          styles.modalTextInput,
                          { minHeight: 56, textAlignVertical: "top" },
                        ]}
                        placeholder="Contenuto della nota..."
                        placeholderTextColor="#71717a"
                        value={draft.note}
                        onChangeText={(text) =>
                          handleUpdateDraft(draft.tempId, "note", text)
                        }
                        multiline
                      />
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.separator} />
                    <View style={styles.modalInputRow}>
                      <View style={styles.modalInputIconBox}>
                        <Ionicons
                          name="pencil-outline"
                          size={17}
                          color={theme.accent}
                        />
                      </View>
                      <TextInput
                        style={styles.modalTextInput}
                        placeholder="Nota o descrizione facoltativa"
                        placeholderTextColor="#71717a"
                        value={draft.note}
                        onChangeText={(text) =>
                          handleUpdateDraft(draft.tempId, "note", text)
                        }
                      />
                    </View>
                  </>
                )}
              </View>
            </View>
          ))}

          <Text style={styles.modalCardHelperText}>
            Per aggiungere altri elementi tocca &quot;+&quot; in alto a destra.
            Quando hai terminato, premi la spunta per salvare tutto.
          </Text>
        </ScrollView>
      </NativeSheetModal>
      )}

      {/* Visualizzatore nativo in-app per PDF / file salvati (nessun nuovo download) */}
      {Boolean(viewerDoc) && (
      <NativeSheetModal
        visible={Boolean(viewerDoc)}
        onClose={() => setViewerDoc(null)}
        title={viewerDoc?.title || "Documento"}
        backgroundColor="#000000"
        sheetAllowedDetents={[1]}
        rightActions={[
          {
            label: "Condividi",
            sfSymbol: "square.and.arrow.up",
            tintColor: theme.primary,
            onPress: async () => {
              if (!viewerDoc?.resolvedUri) return;
              try {
                if (await Sharing.isAvailableAsync()) {
                  await Sharing.shareAsync(viewerDoc.resolvedUri, {
                    mimeType: viewerDoc.mimeType,
                    dialogTitle: viewerDoc.title,
                  });
                }
              } catch {}
            },
            accessibilityLabel: "Condividi o apri con un'altra app",
          },
        ]}
      >
        {(() => {
          const LazyWebView = getSafeWebView();
          if (!viewerDoc || !LazyWebView) return null;
          if (!viewerDoc.resolvedUri) {
            return (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 12,
                }}
              >
                <ActivityIndicator color={theme.accent} />
                <Text style={{ color: "#8e8e93", fontSize: 13 }}>
                  Download dal cloud in corso...
                </Text>
              </View>
            );
          }
          const docDir = viewerDoc.resolvedUri.slice(
            0,
            viewerDoc.resolvedUri.lastIndexOf("/") + 1,
          );
          return (
            <LazyWebView
              style={{ flex: 1, backgroundColor: "#000000" }}
              source={{ uri: viewerDoc.resolvedUri }}
              originWhitelist={["*"]}
              allowFileAccess
              allowingReadAccessToURL={docDir}
              startInLoadingState
              renderLoading={() => (
                <View
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActivityIndicator color={theme.accent} />
                </View>
              )}
            />
          );
        })()}
      </NativeSheetModal>
      )}

      {/* Modal 3: Dettaglio / Modifica Singolo Elemento con Segmented UI */}
      {editModalVisible && (
      <NativeSheetModal
        visible={editModalVisible}
        onClose={handleCloseEditModal}
        dismissRef={editModalDismissRef}
        title="Dettagli"
        backgroundColor={UNIFORM_MODAL_BG}
        leftActions={[
          {
            label: "Annulla",
            sfSymbol: "xmark",
            dismissOnPress: true,
            onPress: handleCloseEditModal,
            accessibilityLabel: "Annulla modifiche",
          },
        ]}
        rightActions={[
          {
            label: "Salva modifiche",
            sfSymbol: "checkmark",
            prominent: true,
            tintColor: theme.primary,
            onPress: handleSaveEditDoc,
            accessibilityLabel: "Salva modifiche",
          },
        ]}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.batchCardContainer}>
            {/* Selettore Segmented UI: Link | File | Nota (nel colore del tema) */}
            <View style={styles.modalSegmentedContainer}>
              {isNativeComponentAvailable ? (
                <SegmentedControl
                  key={`seg-edit-doc-${theme.primary}`}
                  values={["Link", "File", "Nota"]}
                  selectedIndex={
                    editDraft.type === "link"
                      ? 0
                      : editDraft.type === "file"
                        ? 1
                        : 2
                  }
                  onChange={(event) => {
                    const selected = event.nativeEvent.selectedSegmentIndex;
                    const nextType: SavedItemType =
                      selected === 0
                        ? "link"
                        : selected === 1
                          ? "file"
                          : "note";
                    setEditDraft((prev) => ({ ...prev, type: nextType }));
                  }}
                  appearance="dark"
                  tintColor={theme.primary}
                  fontStyle={{
                    fontSize: 13.5,
                    fontWeight: "600",
                    color: "#a1a1aa",
                  }}
                  activeFontStyle={{
                    fontSize: 13.5,
                    fontWeight: "700",
                    color: "#ffffff",
                  }}
                  style={styles.modalSegmentedControl}
                />
              ) : (
                <View style={styles.batchTypeSelector}>
                  {(["link", "file", "note"] as SavedItemType[]).map(
                    (tKey, i) => {
                      const labels = ["Link", "File", "Nota"];
                      const active = editDraft.type === tKey;
                      return (
                        <TouchableOpacity
                          key={tKey}
                          style={[
                            styles.batchTypeBtn,
                            active && [
                              styles.batchTypeBtnActive,
                              { backgroundColor: theme.primary },
                            ],
                          ]}
                          onPress={() =>
                            setEditDraft((prev) => ({ ...prev, type: tKey }))
                          }
                        >
                          <Text
                            style={[
                              styles.batchTypeBtnText,
                              active && styles.batchTypeBtnTextActive,
                            ]}
                          >
                            {labels[i]}
                          </Text>
                        </TouchableOpacity>
                      );
                    },
                  )}
                </View>
              )}
            </View>

            <View style={styles.modalCardGroup}>
              <View style={styles.modalInputRow}>
                <View style={styles.modalInputIconBox}>
                  <Ionicons
                    name="text-outline"
                    size={17}
                    color={theme.accent}
                  />
                </View>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder="Titolo"
                  placeholderTextColor="#71717a"
                  value={editDraft.title}
                  onChangeText={(text) =>
                    setEditDraft((prev) => ({ ...prev, title: text }))
                  }
                  returnKeyType="next"
                />
                {editDraft.title.length > 0 && (
                  <TouchableOpacity
                    onPress={() =>
                      setEditDraft((prev) => ({ ...prev, title: "" }))
                    }
                  >
                    <Ionicons name="close-circle" size={16} color="#71717a" />
                  </TouchableOpacity>
                )}
              </View>

              {editDraft.type === "link" && (
                <>
                  <View style={styles.separator} />
                  <View style={styles.modalInputRow}>
                    <View style={styles.modalInputIconBox}>
                      <Ionicons
                        name="globe-outline"
                        size={17}
                        color={theme.accent}
                      />
                    </View>
                    <TextInput
                      style={styles.modalTextInput}
                      placeholder="Link o URL"
                      placeholderTextColor="#71717a"
                      value={editDraft.url}
                      onChangeText={(text) =>
                        setEditDraft((prev) => ({ ...prev, url: text }))
                      }
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
                    />
                    {editDraft.url.length > 0 && (
                      <TouchableOpacity
                        onPress={() =>
                          setEditDraft((prev) => ({ ...prev, url: "" }))
                        }
                      >
                        <Ionicons
                          name="close-circle"
                          size={16}
                          color="#71717a"
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}

              {editDraft.type === "file" && (
                <FileSourceSection
                  item={editDraft}
                  accent={theme.accent}
                  onPick={handlePickFileForEditDraft}
                />
              )}

              {editDraft.type === "note" ? (
                <>
                  <View style={styles.separator} />
                  <View
                    style={[styles.modalInputRow, { alignItems: "flex-start" }]}
                  >
                    <View style={[styles.modalInputIconBox, { marginTop: 1 }]}>
                      <Ionicons
                        name="create-outline"
                        size={17}
                        color={theme.accent}
                      />
                    </View>
                    <TextInput
                      style={[
                        styles.modalTextInput,
                        { minHeight: 56, textAlignVertical: "top" },
                      ]}
                      placeholder="Contenuto della nota..."
                      placeholderTextColor="#71717a"
                      value={editDraft.note}
                      onChangeText={(text) =>
                        setEditDraft((prev) => ({ ...prev, note: text }))
                      }
                      multiline
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.separator} />
                  <View style={styles.modalInputRow}>
                    <View style={styles.modalInputIconBox}>
                      <Ionicons
                        name="pencil-outline"
                        size={17}
                        color={theme.accent}
                      />
                    </View>
                    <TextInput
                      style={styles.modalTextInput}
                      placeholder="Nota o descrizione facoltativa"
                      placeholderTextColor="#71717a"
                      value={editDraft.note}
                      onChangeText={(text) =>
                        setEditDraft((prev) => ({ ...prev, note: text }))
                      }
                    />
                  </View>
                </>
              )}
            </View>

            {/* Azione di eliminazione a fondo scheda in Callstack Liquid Glass rosso arrotondato */}
            <View style={{ marginTop: 18, width: "100%" }}>
              <NativeActionButton
                label="Elimina elemento"
                accentColor="#ef4444"
                glow={true}
                onPress={handleDeleteEditingDoc}
                icon={
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color="#ffffff"
                    style={{ marginRight: 6 }}
                  />
                }
                style={{ width: "100%", height: 50, borderRadius: 25 }}
                pillStyle={{ height: 50, borderRadius: 25 }}
                textStyle={{ fontSize: 15, fontWeight: "700", color: "#ffffff" }}
              />
            </View>
          </View>
        </ScrollView>
      </NativeSheetModal>
      )}
      <Modal
        visible={Boolean(downloadingCourse)}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        {downloadingCourse && (
          <CourseDownloadView
            courseName={downloadingCourse.name}
            progressText={downloadProgressText}
            title="Configurazione in corso"
          />
        )}
      </Modal>

      {/* Modal Impostazioni Pendolare */}
      {commuterModalVisible && commuterConfig && (
        <CommuterConfigModal
          visible={commuterModalVisible}
          config={commuterConfig}
          onClose={() => setCommuterModalVisible(false)}
          onSave={(newCfg) => {
            const optimistic: CommuterConfig = { ...newCfg, enabled: true };
            setCommuterConfig(optimistic);
            saveCommuterConfig(optimistic)
              .then((saved) => setCommuterConfig(saved))
              .catch(() => {});
            refreshAppleCalendarIfConfigured().catch(() => {});
          }}
        />
      )}

      {/* Modal Amici di viaggio (Profilo & Richieste) */}
      {friendsModalVisible && (
        <FriendsProfileModal
          visible={friendsModalVisible}
          onClose={() => setFriendsModalVisible(false)}
          snapshot={friendsSnap}
          themeColor={theme.primary}
          config={commuterConfig}
        />
      )}

      {/* Modal Sveglie Automatiche */}
      {ENABLE_COMMUTER_ALARMS && (
        <AlarmsConfigModal
          visible={alarmsModalVisible}
          initialSettings={alarmSettings}
          onClose={() => setAlarmsModalVisible(false)}
          onSaved={(updatedSettings) => {
            setAlarmSettings(updatedSettings);
          }}
        />
      )}

      {/* Modal Registro Note & Promemoria */}
      <NotesRegistryModal
        visible={notesRegistryModalVisible}
        onClose={() => setNotesRegistryModalVisible(false)}
        theme={theme}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: UNIFORM_SCREEN_BG,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  largeTitle: {
    fontSize: 34,
    lineHeight: 41,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.35,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  /* Card stile profilo Apple ID */
  profileHeaderCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    padding: 16,
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 8,
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  profileAvatarBox: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: SAPIENZA_RED,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
    marginTop: 2,
    shadowColor: SAPIENZA_RED,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  profileHeaderInfo: {
    flex: 1,
  },
  profileDegreeTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  profileFacultySubtitle: {
    color: "#8e8e93",
    fontSize: 13,
    marginTop: 3,
  },
  profileBadgesRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  profileStudentInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  profileStudentPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 6,
    elevation: 4,
    maxWidth: "100%",
  },
  profileStudentPillText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  studentCredentialsCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  studentCredentialsLeft: {
    flex: 1,
    marginRight: 8,
  },
  studentInfoBadgesContainer: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  studentInfoHiddenRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 2,
  },
  studentInfoHiddenText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#8e8e93",
    letterSpacing: 0.1,
  },
  studentInfoEyeBtn: {
    padding: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  profileStudentPillGrey: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderColor: "rgba(255, 255, 255, 0.28)",
    shadowColor: "#d4d4d8",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 5,
    elevation: 3,
    maxWidth: "100%",
  },
  profileStudentPillTextGrey: {
    fontSize: 11,
    fontWeight: "700",
    color: "#f4f4f5",
    letterSpacing: 0.1,
  },
  profileBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  profileBadgeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 4,
  },
  profileBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  /* Sezioni e Gruppi Inset Grouped iOS */
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: 16,
    marginTop: 22,
    marginBottom: 6,
  },
  sectionHeaderNoMargin: {
    fontSize: 13,
    fontWeight: "500",
    color: "#8e8e93",
    textTransform: "uppercase",
    letterSpacing: -0.08,
    marginLeft: 16,
  },
  sectionHeaderAction: {
    fontSize: 13,
    fontWeight: "600",
  },
  docRowSubtitle: {
    fontSize: 12,
    color: "#8e8e93",
    marginTop: 2,
  },
  docEditIconBtn: {
    padding: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  batchCardContainer: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    padding: 12,
    marginBottom: 16,
  },
  batchCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  batchCardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#e4e4e7",
    letterSpacing: -0.2,
  },
  batchTypeSelector: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#18181b",
    borderRadius: 10,
    padding: 3,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  batchTypeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    borderRadius: 8,
  },
  batchTypeBtnActive: {
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  batchTypeBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#a1a1aa",
  },
  batchTypeBtnTextActive: {
    color: "#ffffff",
    fontWeight: "700",
  },
  batchFilePickerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  batchFilePlaceholder: {
    fontSize: 14,
    color: "#71717a",
  },
  batchPickedFileName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#ffffff",
  },
  batchPickedFileSize: {
    fontSize: 12,
    color: "#8e8e93",
    marginTop: 2,
  },
  batchAddAnotherBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    paddingVertical: 12,
    marginBottom: 16,
  },
  batchAddAnotherText: {
    fontSize: 15,
    fontWeight: "600",
  },
  docItemCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  docItemCardTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#ffffff",
  },
  docItemCardSub: {
    fontSize: 12,
    color: "#8e8e93",
    marginTop: 2,
  },
  modalEmptyStateContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  modalEmptyStateIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  modalEmptyStateTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#ffffff",
    marginBottom: 6,
    textAlign: "center",
  },
  modalEmptyStateSub: {
    fontSize: 13,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 280,
  },
  modalSegmentedContainer: {
    marginBottom: 12,
  },
  modalSegmentedControl: {
    height: 36,
    width: "100%",
  },
  modalCardGroup: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: "hidden",
    marginBottom: 10,
  },
  modalInputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modalInputIconBox: {
    width: 28,
    alignItems: "center",
    marginRight: 10,
  },
  modalTextInput: {
    flex: 1,
    fontSize: 16,
    color: "#ffffff",
    paddingVertical: 0,
  },
  modalCardHelperText: {
    fontSize: 13,
    color: "#8e8e93",
    lineHeight: 18,
    marginHorizontal: 4,
    marginTop: 4,
  },
  modalDeleteButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
    paddingVertical: 12,
    marginTop: 16,
    marginBottom: 10,
  },
  modalDeleteButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#ef4444",
  },
  /* Sezioni e Gruppi Inset Grouped iOS */
  sectionHeader: {
    fontSize: 13,
    fontWeight: "500",
    color: "#8e8e93",
    textTransform: "uppercase",
    letterSpacing: -0.08,
    marginLeft: 16,
    marginBottom: 6,
    marginTop: 22,
  },
  sectionFooter: {
    fontSize: 13,
    color: "#636366",
    marginLeft: 16,
    marginRight: 16,
    marginTop: 6,
    lineHeight: 18,
  },
  groupedCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  modalGroupedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 16,
    minHeight: 48,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  rowTitle: {
    fontSize: 16,
    color: "#ffffff",
    flex: 1,
    letterSpacing: -0.2,
  },
  rowDetail: {
    fontSize: 15,
    color: "#8e8e93",
    marginRight: 6,
    maxWidth: "48%",
    textAlign: "right",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginHorizontal: 16,
  },
  /* Footer */
  footer: {
    alignItems: "center",
    marginTop: 26,
    marginBottom: 8,
  },
  githubCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  footerText: {
    color: "#636366",
    fontSize: 13,
    fontWeight: "500",
  },
  footerSubText: {
    color: "#48484a",
    fontSize: 12,
    marginTop: 3,
  },
  /* Modal styling */
  modalContainer: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#27272a",
  },
  modalTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "700",
  },
  modalSubtitle: {
    color: "#8e8e93",
    fontSize: 12.5,
    marginTop: 2,
  },
  modalCloseCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    justifyContent: "center",
    alignItems: "center",
  },
  searchBarContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#2c2c2e",
  },
  searchInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14.5,
  },
  modalScroll: {
    flex: 1,
    padding: 16,
  },
  modalItem: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    padding: 14,
    borderRadius: CARD_RADIUS.card,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  modalItemSelected: {
    borderColor: SAPIENZA_RED,
    backgroundColor: "rgba(130, 36, 51, 0.35)",
    borderWidth: 1.5,
    shadowColor: SAPIENZA_RED,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
    elevation: 6,
  },
  courseIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#2c2c2e",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  modalItemTitle: {
    color: "#f4f4f5",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 6,
  },
  courseBadgesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    overflow: "visible",
    paddingVertical: 2,
  },
  typeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 6,
    elevation: 4,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  classBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 6,
    elevation: 4,
  },
  classBadgeText: {
    color: "#fde68a",
    fontSize: 11,
    fontWeight: "700",
  },
  /* ── Registro presenze Styles (iOS Dashboard Card & Metric Tiles) ── */
  attendanceDashboardCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.cardLarge,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  attendanceCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  attendanceCardHeaderIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  attendanceCardTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  attendanceCardBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginRight: 6,
  },
  attendanceCardBadgeText: {
    fontSize: 12,
    color: "#8e8e93",
    fontWeight: "500",
  },
  kpiTilesRow: {
    flexDirection: "row",
    gap: 8,
  },
  kpiTile: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: CARD_RADIUS.cardInner,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  kpiTileHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
    gap: 4,
  },
  kpiTileLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  kpiTileValue: {
    fontSize: 22,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: -0.4,
  },
  kpiTileUnit: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8e8e93",
  },
  kpiTileSub: {
    fontSize: 11,
    fontWeight: "500",
    color: "#8e8e93",
    marginTop: 2,
  },
  attendanceBreakdownContainer: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  breakdownBar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    flexDirection: "row",
    overflow: "hidden",
  },
  legendListContainer: {
    marginTop: 10,
  },
  legendRowItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 8,
  },
  legendSubjectTitle: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "#e4e4e7",
    flex: 1,
    marginRight: 10,
    letterSpacing: -0.1,
  },
  legendHoursValue: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#a1a1aa",
    letterSpacing: -0.1,
  },
  legendHoursUnit: {
    fontSize: 11,
    fontWeight: "500",
    color: "#71717a",
  },
  legendDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    marginLeft: 15,
  },
  legendMoreRow: {
    paddingTop: 8,
    paddingBottom: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  legendMoreText: {
    fontSize: 11,
    color: "#71717a",
    fontWeight: "500",
  },
  attendanceEmptyBox: {
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  attendanceEmptyTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 4,
  },
  attendanceEmptySub: {
    color: "#8e8e93",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  subjectStatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  subjectStatIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#27272a",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  subjectStatTitle: {
    color: "#ffffff",
    fontSize: 13.5,
    fontWeight: "700",
  },
  subjectStatSubtitle: {
    color: "#71717a",
    fontSize: 11,
    marginTop: 2,
  },
  subjectStatBadge: {
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
  },
  subjectStatBadgeText: {
    color: "#10b981",
    fontSize: 11,
    fontWeight: "700",
  },
  /* Full Modal Attendance History */
  addPastAttendanceBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    padding: 12,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginBottom: 14,
  },
  addPastIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginRight: 12,
  },
  addPastTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#ffffff",
  },
  addPastSub: {
    fontSize: 11.5,
    color: "#94a3b8",
    marginTop: 2,
    lineHeight: 15,
  },
  attendanceHistoryItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  attendanceDateSquircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  attendanceAccentBar: {
    width: 3.5,
    height: 38,
    borderRadius: 2,
    marginLeft: 6,
  },
  attendanceDayName: {
    color: "#10b981",
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  attendanceDateNum: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 1,
  },
  attendanceHistorySubject: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  manualAttendanceBadge: {
    backgroundColor: "rgba(249, 115, 22, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(249, 115, 22, 0.35)",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 6,
  },
  manualAttendanceBadgeText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#f97316",
  },
  attendanceTimeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  attendanceHistoryTime: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "500",
  },
  attendanceRoomRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  attendanceHistoryRoom: {
    color: "#ef4444",
    fontSize: 11.5,
    fontWeight: "600",
  },
  attendanceDeleteButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    justifyContent: "center",
    alignItems: "center",
  },
  clearAttendanceBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 46,
    borderRadius: 14,
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.25)",
    marginTop: 16,
    marginBottom: 32,
  },
  clearAttendanceText: {
    color: "#ef4444",
    fontSize: 13.5,
    fontWeight: "700",
  },
  /* Swipeable Slide to Delete & Day Groups */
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
    marginTop: 2,
  },
  dayGroupContainer: {
    marginBottom: 16,
  },
  dayGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  dayGroupTitle: {
    color: "#a1a1aa",
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.6,
    flex: 1,
  },
  dayGroupBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dayGroupBadgeText: {
    color: "#a1a1aa",
    fontSize: 10,
    fontWeight: "600",
  },
  rowSubTitle: {
    color: "#71717a",
    fontSize: 12,
    marginTop: 2,
  },
  inlineActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
    borderWidth: 1,
    marginLeft: 8,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 3,
  },
  inlineActionBtnText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  inlineActionBtnCallstack: {
    height: 32,
    minWidth: 96,
    borderRadius: 16,
    marginLeft: 8,
  },
  modalExportHeaderBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  cloudStatusCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    padding: 20,
    alignItems: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  cloudIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(2, 132, 199, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  cloudStatusTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 4,
  },
  cloudStatusSub: {
    color: "#a1a1aa",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 10,
  },
  cloudIdBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    borderWidth: 1,
    marginTop: 4,
  },
  cloudIdText: {
    color: "#38bdf8",
    fontSize: 11.5,
    fontWeight: "600",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  devicesSection: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  devicesHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  devicesSectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#a1a1aa",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  pairingStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  pairingStatusPillActive: {
    backgroundColor: "rgba(52, 199, 89, 0.15)",
  },
  pairingStatusPillWaiting: {
    backgroundColor: "rgba(245, 158, 11, 0.15)",
  },
  pairingStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  pairingStatusDotActive: {
    backgroundColor: "#34c759",
  },
  pairingStatusDotWaiting: {
    backgroundColor: "#f59e0b",
  },
  pairingStatusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  pairingStatusTextActive: {
    color: "#34c759",
  },
  pairingStatusTextWaiting: {
    color: "#f59e0b",
  },
  deviceCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2c2c2e",
    borderRadius: CARD_RADIUS.cardInner,
    padding: 12,
  },
  deviceIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  deviceNameText: {
    color: "#ffffff",
    fontSize: 14.5,
    fontWeight: "600",
    flexShrink: 1,
  },
  deviceMetaText: {
    color: "#8e8e93",
    fontSize: 11.5,
    marginTop: 2,
  },
  myDeviceBadge: {
    backgroundColor: "rgba(56, 189, 248, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  myDeviceBadgeText: {
    color: "#38bdf8",
    fontSize: 10,
    fontWeight: "700",
  },
  pairedDeviceBadge: {
    backgroundColor: "rgba(52, 199, 89, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  pairedDeviceBadgeText: {
    color: "#34c759",
    fontSize: 10,
    fontWeight: "700",
  },
  dissociateBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 8,
    borderWidth: 0.5,
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  dissociateBtnText: {
    color: "#ef4444",
    fontSize: 12,
    fontWeight: "600",
  },
  unpairedNoticeBox: {
    backgroundColor: "rgba(245, 158, 11, 0.08)",
    borderRadius: CARD_RADIUS.cardInner,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.25)",
    borderStyle: "dashed",
    marginTop: 8,
  },
  unpairedNoticeHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  unpairedNoticeTitle: {
    color: "#f59e0b",
    fontSize: 13,
    fontWeight: "600",
  },
  unpairedNoticeDesc: {
    color: "#d4d4d8",
    fontSize: 12,
    lineHeight: 16,
  },
  cloudHeroCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: "hidden",
    marginBottom: 8,
  },
  cloudHeroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 16,
  },
  cloudHeroIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  cloudHeroTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.3,
    marginBottom: 3,
  },
  cloudHeroSub: {
    color: "#8e8e93",
    fontSize: 12.5,
    lineHeight: 16,
    marginBottom: 8,
  },
  cloudAutoSyncRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  cloudAutoSyncTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  cloudAutoSyncSub: {
    color: "#8e8e93",
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  cloudHeroActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
  },
  cloudPrimaryBtnPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 42,
    borderRadius: 9999,
    paddingHorizontal: 14,
  },
  cloudPrimaryBtnPillText: {
    color: "#ffffff",
    fontSize: 13.5,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  cloudSecondaryBtnPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 42,
    borderRadius: 9999,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  cloudSecondaryBtnPillText: {
    fontSize: 13.5,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  cloudBoxFootnote: {
    fontSize: 12,
    color: "#8e8e93",
    lineHeight: 16,
    paddingHorizontal: 16,
    marginTop: 6,
    marginBottom: 20,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  cloudRestoreBox: {
    padding: 16,
  },
  cloudRestoreHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  cloudRestoreIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    borderWidth: 1,
  },
  cloudSlaveNoticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 16,
  },
  cloudSlaveNoticeTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 4,
  },
  cloudSlaveNoticeSub: {
    color: "#8e8e93",
    fontSize: 12.5,
    lineHeight: 17,
  },
  cloudRestoreTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 3,
  },
  cloudRestoreSub: {
    color: "#8e8e93",
    fontSize: 12,
    lineHeight: 16,
  },
  cloudRestoreInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cloudRestoreInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#141416",
    borderRadius: 9999,
    paddingHorizontal: 14,
    height: 44,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  cloudLinkCodeBarRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 7,
    minHeight: 52,
  },
  cloudRestoreInput: {
    flex: 1,
    ...INPUT_TEXT_STYLE,
    paddingVertical: 4,
    marginRight: 6,
  },
  cloudRestoreBtn: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 9999,
    justifyContent: "center",
    alignItems: "center",
  },
  cloudRestoreBtnDisabled: {
    opacity: 0.4,
  },
  cloudRestoreBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  themeRowPreview: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    maxWidth: "46%",
    flexShrink: 1,
  },
  aspectRowDetail: {
    maxWidth: undefined,
    flexShrink: 1,
  },
  themeRowDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 6,
  },
  themeDropdownContainer: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  themeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  themeCardItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: CARD_RADIUS.cardInner,
    paddingVertical: 9,
    paddingHorizontal: 10,
    minWidth: "48%",
    flexGrow: 1,
    gap: 8,
  },
  themeColorDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  themeCardName: {
    fontSize: 13,
    color: "#cbd5e1",
    fontWeight: "500",
    flex: 1,
  },
  updatePill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  updatePillText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  calendarTabContainer: {
    flexDirection: "row",
    backgroundColor: "#151516",
    borderRadius: CARD_RADIUS.card,
    padding: 3,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  calendarTabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: CARD_RADIUS.cardInner,
    gap: 7,
  },
  calendarTabBtnActive: {
    backgroundColor: "#2c2c2e",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  calendarTabText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "#8e8e93",
  },
  calendarTabTextActive: {
    color: "#ffffff",
    fontWeight: "700",
  },
  alertHeaderSummary: {
    fontSize: 12.5,
    fontWeight: "600",
    marginLeft: 10,
    flexShrink: 1,
    textAlign: "right",
  },
  alertGroupedRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 54,
  },
  alertIconBoxMuted: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  alertRowTextWrap: {
    flex: 1,
    paddingRight: 8,
  },
  alertRowTitle: {
    fontSize: 15.5,
    color: "#e5e5ea",
    fontWeight: "500",
    letterSpacing: -0.2,
  },
  alertRowTitleSelected: {
    color: "#ffffff",
    fontWeight: "600",
  },
  alertRowSubtitle: {
    fontSize: 12.5,
    color: "#8e8e93",
    marginTop: 2,
    lineHeight: 16,
  },
  alertInsetSeparator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginLeft: 62,
  },
  alertCustomDrawer: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "rgba(255, 255, 255, 0.02)",
  },
  alertCustomHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  alertCustomHeading: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#ffffff",
    letterSpacing: -0.15,
  },
  alertCustomSubheading: {
    fontSize: 12,
    color: "#8e8e93",
    marginTop: 2,
  },
  alertQuickRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    gap: 6,
    marginBottom: 6,
  },
  alertQuickChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 4,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
  },
  alertCustomChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141416",
    paddingHorizontal: 4,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  alertChipActive: {
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  alertChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#8e8e93",
  },
  alertChipTextActive: {
    fontWeight: "700",
  },
  alertCustomStepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 8,
    width: "100%",
  },
  alertCustomStepperBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#27272a",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  alertCustomValuePill: {
    paddingHorizontal: 16,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
    minWidth: 136,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 4,
  },
  alertCustomValueText: {
    fontSize: 13,
    fontWeight: "700",
  },
});
