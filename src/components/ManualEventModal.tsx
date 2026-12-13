import React, { useState, useMemo, useRef, useCallback, useEffect, Fragment } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  KeyboardAvoidingView,
  LayoutAnimation,
  UIManager,
  Animated,
  LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { NativeSheetModal } from './NativeSheetModal';
import { NativeActionButton } from './NativeActionButton';
import { useTheme } from '@/context/ThemeContext';
import { CARD_RADIUS, UNIFORM_MODAL_BG, UNIFORM_MODAL_CARD_BG, UNIFORM_MODAL_CARD_BORDER } from '@/constants/theme';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { CardContextMenu } from './CardContextMenu';
import {
  ManualClassEvent,
  ManualEventRepetition,
  getDefaultSemesterEndDate,
  formatDisplayDate,
  isManualEventActiveOnDate,
} from '@/utils/manualEvents';
import {
  AcademicCalendarData,
  fetchAcademicCalendar,
  getAcademicSemesterEndDate,
  getCachedAcademicCalendarSync,
} from '@/utils/academicCalendar';
import { getDateForDayIndex, calculateLessonDuration } from '@/utils/attendance';
import { getManualSubjectColor } from '@/utils/subjectColors';
import {
  areSameClassroom,
  getCanonicalRoomKey,
  ResolvedClassroom,
} from '@/utils/classroomLocations';
import {
  fetchEngineeringClassroomsCatalog,
  getCachedEngineeringClassroomsSync,
} from '@/utils/sapienzaRoomsCatalog';

interface ManualEventModalProps {
  visible: boolean;
  editingEvent?: ManualClassEvent | null;
  initialDayIndex?: number;
  tabUrl?: string;
  channelName?: string;
  existingEvents?: ManualClassEvent[];
  suggestedClassrooms?: ResolvedClassroom[];
  onClose: () => void;
  onSave: (eventData: Omit<ManualClassEvent, 'id' | 'createdAt' | 'courseUrl'>, id?: string) => void;
  onDelete?: (id: string) => void;
}

const DAYS_SHORT = ['LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB', 'DOM'];
const DAYS_FULL = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const WEEKDAYS = [
  { dayIdx: 0, label: 'LUN', isWeekend: false },
  { dayIdx: 1, label: 'MAR', isWeekend: false },
  { dayIdx: 2, label: 'MER', isWeekend: false },
  { dayIdx: 3, label: 'GIO', isWeekend: false },
  { dayIdx: 4, label: 'VEN', isWeekend: false },
  { dayIdx: 5, label: 'SAB', isWeekend: true },
  { dayIdx: 6, label: 'DOM', isWeekend: true },
];
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const isNativeComponentAvailable = Platform.OS === 'ios' && !isExpoGo;

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const parseDateFromISO = (isoStr: string): Date => {
  const [y, m, d] = (isoStr || '').split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0);
};

const formatDateToISO = (date: Date): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const formatDisplayDateShort = (dateStr: string): string => {
  try {
    const [, m, d] = (dateStr || '').split('-').map(Number);
    if (!m || !d) return dateStr;
    const months = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
    return `${d} ${months[m - 1]}`;
  } catch {
    return dateStr;
  }
};


// Preset orari richiesti dall'utente
const TIME_PRESETS = [
  { start: '08:00', end: '10:00', label: '08:00 - 10:00' },
  { start: '10:00', end: '12:00', label: '10:00 - 12:00' },
  { start: '13:00', end: '15:00', label: '13:00 - 15:00' },
  { start: '15:00', end: '17:00', label: '15:00 - 17:00' },
  { start: '17:00', end: '19:00', label: '17:00 - 19:00' },
];

const parseTimeToDate = (timeStr: string): Date => {
  const d = new Date();
  const [h, m] = (timeStr || '08:00').split(':').map(Number);
  d.setHours(isNaN(h) ? 8 : h, isNaN(m) ? 0 : m, 0, 0);
  return d;
};

const formatTimeFromDate = (date: Date): string => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

function ManualEventForm({
  editingEvent,
  initialDayIndex = 0,
  tabUrl,
  channelName,
  existingEvents = [],
  suggestedClassrooms = [],
  onClose,
  onSave,
  onDelete,
}: Omit<ManualEventModalProps, 'visible'>) {
  const { theme } = useTheme();
  const [academicCalendar, setAcademicCalendar] = useState<AcademicCalendarData | null>(
    () => getCachedAcademicCalendarSync()
  );

  useEffect(() => {
    let active = true;
    // Differisce il refresh di background di 320ms per non contendere il thread durante l'apertura del modale
    const t = setTimeout(() => {
      fetchAcademicCalendar()
        .then((cal) => {
          if (active) setAcademicCalendar(cal);
        })
        .catch(() => {});
    }, 320);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, []);

  // Fine semestre determinata esclusivamente dai cicli di lezioni del calendario didattico
  const dynamicSemesterEnd = useMemo(() => {
    return getAcademicSemesterEndDate(academicCalendar) || getDefaultSemesterEndDate();
  }, [academicCalendar]);

  const safeInitialDay = Math.min(Math.max(0, initialDayIndex), 6);

  const [activeEditing, setActiveEditing] = useState<ManualClassEvent | null>(editingEvent || null);
  const scrollRef = useRef<ScrollView>(null);

  const [subject, setSubject] = useState(editingEvent?.subject || '');
  const [teacher, setTeacher] = useState(editingEvent?.teacher || '');
  const [room, setRoom] = useState(editingEvent?.room || '');
  const [selectedBuilding, setSelectedBuilding] = useState<string | undefined>(
    editingEvent?.building
  );
  const [selectedAddress, setSelectedAddress] = useState<string | undefined>(
    editingEvent?.address
  );
  const [roomFocused, setRoomFocused] = useState(false);

  const [sapienzaCatalog, setSapienzaCatalog] = useState<ResolvedClassroom[]>(
    () => getCachedEngineeringClassroomsSync()
  );

  useEffect(() => {
    let active = true;
    // I dati in memoria sono già pronti da getCachedEngineeringClassroomsSync(); differisce eventuale fetch/AsyncStorage
    const t = setTimeout(() => {
      fetchEngineeringClassroomsCatalog()
        .then((rooms) => {
          if (active && rooms.length > 0) {
            setSapienzaCatalog(rooms);
          }
        })
        .catch(() => {});
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, []);

  const roomSuggestions = useMemo(() => {
    const rawQuery = room.trim();
    if (!roomFocused || !rawQuery) return [];
    const qLower = rawQuery.toLowerCase();
    const qCanon = getCanonicalRoomKey(rawQuery);
    const tokens = qLower.split(/\s+/).filter(Boolean);

    // Arricchisce le aule del corso attivo con la via/edificio ufficiali del catalogo Sapienza
    // quando rappresentano la stessa aula (anche con nomi abbreviati vs estesi), mantenendo il nome del corso.
    const enrichedCourseRooms: { item: ResolvedClassroom; aliases: string[] }[] =
      suggestedClassrooms.map((courseRoom) => {
        const catalogMatch = sapienzaCatalog.find((cat) =>
          areSameClassroom(courseRoom, cat)
        );
        if (!catalogMatch) {
          return { item: courseRoom, aliases: [] };
        }
        return {
          item: {
            ...courseRoom,
            buildingCode: catalogMatch.buildingCode || courseRoom.buildingCode,
            buildingName: catalogMatch.buildingCode
              ? `Edificio ${catalogMatch.buildingCode}`
              : courseRoom.buildingName,
            // La via ufficiale del foglio aule ha sempre priorità rispetto a quella del foglio singolo del corso
            address: catalogMatch.address || courseRoom.address,
            campus: catalogMatch.campus || courseRoom.campus,
            latitude: catalogMatch.latitude ?? courseRoom.latitude,
            longitude: catalogMatch.longitude ?? courseRoom.longitude,
          },
          aliases:
            catalogMatch.displayName.toLowerCase() !== courseRoom.displayName.toLowerCase()
              ? [catalogMatch.displayName]
              : [],
        };
      });

    const scoreItem = (item: ResolvedClassroom, aliases: string[] = []): number => {
      const dispLower = item.displayName.toLowerCase();
      const canon = getCanonicalRoomKey(item.displayName);
      const bCodeLower = (item.buildingCode || '').toLowerCase();
      const bNameLower = (item.buildingName || '').toLowerCase();
      const campusLower = (item.campus || '').toLowerCase();
      const aliasLower = aliases.map((a) => a.toLowerCase()).join(' ');
      const aliasCanon = aliases.map((a) => getCanonicalRoomKey(a)).join(' ');
      const haystack = `${dispLower} ${canon} ${aliasLower} ${aliasCanon} ${bCodeLower} ${bNameLower} ${campusLower}`;

      if (
        selectedBuilding &&
        dispLower === qLower &&
        item.buildingName === selectedBuilding
      ) {
        return -1;
      }

      if (qCanon && (canon === qCanon || aliases.some((a) => getCanonicalRoomKey(a) === qCanon))) return 0;
      if (qCanon && (canon.startsWith(qCanon) || aliases.some((a) => getCanonicalRoomKey(a).startsWith(qCanon)))) return 1;
      if (
        dispLower.includes(qLower) ||
        aliasLower.includes(qLower) ||
        (qCanon && (canon.includes(qCanon) || aliasCanon.includes(qCanon)))
      ) {
        return 2;
      }
      if (
        bCodeLower.includes(qLower) ||
        bNameLower.includes(qLower) ||
        campusLower.includes(qLower)
      ) {
        return 3;
      }
      if (tokens.length > 1 && tokens.every((t) => haystack.includes(t))) {
        return 4;
      }
      return -1;
    };

    const courseMatches: { item: ResolvedClassroom; score: number; isUserCourse: boolean }[] = [];
    for (const { item, aliases } of enrichedCourseRooms) {
      const s = scoreItem(item, aliases);
      if (s < 0) continue;
      if (courseMatches.some((m) => areSameClassroom(m.item, item))) continue;
      courseMatches.push({ item, score: s, isUserCourse: true });
    }
    courseMatches.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.item.displayName.localeCompare(b.item.displayName, 'it', {
        numeric: true,
        sensitivity: 'base',
      });
    });

    const sapienzaMatches: { item: ResolvedClassroom; score: number; isUserCourse: boolean }[] = [];
    for (const item of sapienzaCatalog) {
      // Esclude duplicati già coperti da un'aula del corso (anche se con nome esteso vs abbreviato)
      if (enrichedCourseRooms.some((c) => areSameClassroom(c.item, item))) continue;
      const s = scoreItem(item);
      if (s < 0) continue;
      if (sapienzaMatches.some((m) => areSameClassroom(m.item, item))) continue;
      sapienzaMatches.push({ item, score: s, isUserCourse: false });
    }
    sapienzaMatches.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.item.displayName.localeCompare(b.item.displayName, 'it', {
        numeric: true,
        sensitivity: 'base',
      });
    });

    // Prima sempre le aule del tuo corso, poi le altre aule di Ingegneria (fino a 10 risultati scorrevoli)
    return [...courseMatches.slice(0, 5), ...sapienzaMatches.slice(0, 8)].slice(0, 10);
  }, [room, roomFocused, suggestedClassrooms, sapienzaCatalog, selectedBuilding]);
  const [dayIndex, setDayIndex] = useState(
    typeof editingEvent?.dayIndex === 'number' ? editingEvent.dayIndex : safeInitialDay
  );
  const [startTime, setStartTime] = useState(editingEvent?.startTime || '08:00');
  const [endTime, setEndTime] = useState(editingEvent?.endTime || '10:00');
  const [repetitionType, setRepetitionType] = useState<ManualEventRepetition>(
    editingEvent?.repetitionType || 'semester'
  );
  const [customRepeatUntilDate, setCustomRepeatUntilDate] = useState<string | null>(
    editingEvent?.repeatUntilDate || null
  );
  const repeatUntilDate = customRepeatUntilDate || dynamicSemesterEnd;

  const [singleDate, setSingleDate] = useState<string>(
    editingEvent?.startDate || getDateForDayIndex(safeInitialDay).dateStr
  );
  const singleDateObj = useMemo(() => parseDateFromISO(singleDate), [singleDate]);

  // Animazione fluida a scorrimento dello slider dei giorni della settimana (Identica a Orari)
  const segmentLayouts = useRef<{ [key: number]: { x: number; width: number } }>({});
  const [sliderPillAnim] = useState(() => new Animated.Value(0));
  const [sliderWidthAnim] = useState(() => new Animated.Value(44));
  const [activeIndexAnim] = useState(() => new Animated.Value(dayIndex));
  const [sliderReady, setSliderReady] = useState(false);
  const initialSliderPositioned = useRef(false);

  const weekendPillAnim = useMemo(
    () =>
      activeIndexAnim.interpolate({
        inputRange: [4.2, 4.8],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [activeIndexAnim]
  );

  const handleSegmentLayout = useCallback(
    (idx: number, e: LayoutChangeEvent) => {
      const { x, width } = e.nativeEvent.layout;
      segmentLayouts.current[idx] = { x, width };

      if (idx === dayIndex) {
        sliderPillAnim.setValue(x);
        sliderWidthAnim.setValue(width);
        if (!initialSliderPositioned.current) {
          activeIndexAnim.setValue(idx);
          initialSliderPositioned.current = true;
          setSliderReady(true);
        }
      }
    },
    [dayIndex, sliderPillAnim, sliderWidthAnim, activeIndexAnim],
  );

  const handleDaySelect = useCallback(
    (idx: number) => {
      setDayIndex(idx);
      if (repetitionType === 'single') {
        const { dateStr } = getDateForDayIndex(idx);
        setSingleDate(dateStr);
      }
    },
    [repetitionType],
  );

  useEffect(() => {
    const target = segmentLayouts.current[dayIndex];
    if (target && sliderReady) {
      Animated.parallel([
        Animated.spring(activeIndexAnim, {
          toValue: dayIndex,
          useNativeDriver: false,
          tension: 68,
          friction: 10,
        }),
        Animated.spring(sliderPillAnim, {
          toValue: target.x,
          useNativeDriver: false,
          tension: 68,
          friction: 10,
        }),
        Animated.spring(sliderWidthAnim, {
          toValue: target.width,
          useNativeDriver: false,
          tension: 68,
          friction: 10,
        }),
      ]).start();
    }
  }, [dayIndex, sliderReady, activeIndexAnim, sliderPillAnim, sliderWidthAnim]);

  const conflictingEvents = useMemo(() => {
    if (repetitionType !== 'single' || !existingEvents) return [];
    return existingEvents.filter(
      (e) =>
        e.id !== activeEditing?.id &&
        (e.repetitionType === 'single' ? e.startDate === singleDate : isManualEventActiveOnDate(e, singleDate))
    );
  }, [repetitionType, existingEvents, activeEditing?.id, singleDate]);

  const allProgrammedEvents = useMemo(() => {
    if (!existingEvents || existingEvents.length === 0) return [];
    return [...existingEvents].sort((a, b) => {
      if (a.dayIndex !== b.dayIndex) {
        return a.dayIndex - b.dayIndex;
      }
      return a.startTime.localeCompare(b.startTime);
    });
  }, [existingEvents]);

  const getRepetitionText = (ev: ManualClassEvent): string => {
    if (ev.repetitionType === 'semester') {
      return 'Tutto il semestre';
    }
    if (ev.repetitionType === 'custom_date') {
      return `Fino al ${formatDisplayDateShort(ev.repeatUntilDate || '')}`;
    }
    return `Solo il ${formatDisplayDateShort(ev.startDate || '')}`;
  };


  const startTimeDate = useMemo(() => parseTimeToDate(startTime), [startTime]);
  const endTimeDate = useMemo(() => parseTimeToDate(endTime), [endTime]);

  const handleStartTimeChange = (_event: DateTimePickerChangeEvent, selectedDate: Date) => {
    if (selectedDate) {
      const newStartStr = formatTimeFromDate(selectedDate);
      setStartTime(newStartStr);

      const startMins = selectedDate.getHours() * 60 + selectedDate.getMinutes();
      const endD = parseTimeToDate(endTime);
      const endMins = endD.getHours() * 60 + endD.getMinutes();
      if (endMins <= startMins) {
        const newEndD = new Date(selectedDate.getTime() + 2 * 60 * 60 * 1000);
        setEndTime(formatTimeFromDate(newEndD));
      }
    }
  };

  const handleEndTimeChange = (_event: DateTimePickerChangeEvent, selectedDate: Date) => {
    if (selectedDate) {
      setEndTime(formatTimeFromDate(selectedDate));
    }
  };

  const { dateStr: currentDayDateStr } = useMemo(() => {
    return getDateForDayIndex(dayIndex);
  }, [dayIndex]);

  const handleSave = () => {
    const trimmedSubject = subject.trim();
    if (!trimmedSubject) {
      Alert.alert('Materia Mancante', 'Inserisci il nome della materia o insegnamento.', [
        { text: 'OK' },
      ]);
      return;
    }

    if (!startTime || !endTime) {
      Alert.alert('Orario Invalido', "Specifica l'orario di inizio e fine.", [{ text: 'OK' }]);
      return;
    }

    const duration = calculateLessonDuration(startTime.trim(), endTime.trim());
    let finalDayIndex = dayIndex;
    if (repetitionType === 'single') {
      const [y, m, d] = singleDate.split('-').map(Number);
      if (y && m && d) {
        const parsedDate = new Date(y, m - 1, d, 12, 0, 0);
        const rawDay = parsedDate.getDay();
        finalDayIndex = rawDay === 0 ? 6 : rawDay - 1;
      }
    }
    const trimmedRoom = room.trim() || undefined;
    let finalBuilding = trimmedRoom ? selectedBuilding : undefined;
    let finalAddress = trimmedRoom ? selectedAddress : undefined;
    if (trimmedRoom && !finalBuilding && !finalAddress) {
      const tempTarget = { displayName: trimmedRoom, buildingCode: '' };
      const exactCourse = suggestedClassrooms.find((c) => areSameClassroom(c, tempTarget));
      const exactCatalog = sapienzaCatalog.find((c) =>
        areSameClassroom(exactCourse || tempTarget, c)
      );
      if (exactCatalog) {
        finalBuilding = exactCatalog.buildingCode
          ? `Edificio ${exactCatalog.buildingCode}`
          : exactCatalog.buildingName || undefined;
        finalAddress = exactCatalog.address || undefined;
      } else if (exactCourse) {
        finalBuilding = exactCourse.buildingCode
          ? `Edificio ${exactCourse.buildingCode}`
          : exactCourse.buildingName || undefined;
        finalAddress = exactCourse.address || undefined;
      }
    }
    const payload: Omit<ManualClassEvent, 'id' | 'createdAt' | 'courseUrl'> = {
      subject: trimmedSubject,
      teacher: teacher.trim() || undefined,
      room: trimmedRoom,
      building: finalBuilding,
      address: finalAddress,
      dayIndex: finalDayIndex,
      startTime: startTime.trim(),
      endTime: endTime.trim(),
      duration: duration > 0 ? duration : undefined,
      tabUrl: activeEditing?.tabUrl || tabUrl,
      channelName: activeEditing?.channelName || channelName,
      repetitionType,
      startDate: repetitionType === 'single' ? singleDate : (activeEditing?.startDate || currentDayDateStr),
      repeatUntilDate: repetitionType === 'semester'
        ? dynamicSemesterEnd
        : repetitionType === 'custom_date'
        ? (repeatUntilDate.trim() || dynamicSemesterEnd)
        : undefined,
    };

    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onSave(payload, activeEditing?.id);
    onClose();
  };

  const handleDelete = () => {
    if (!activeEditing || !onDelete) return;
    Alert.alert(
      'Elimina lezione',
      'Sei sicuro di voler eliminare questa lezione manuale?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            onDelete(activeEditing.id);
            onClose();
          },
        },
      ]
    );
  };

  const setCustomDateRelative = (monthsToAdd: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() + monthsToAdd);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setCustomRepeatUntilDate(`${yyyy}-${mm}-${dd}`);
  };

  const plus1Date = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const plus2Date = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const DATE_PRESETS = [
    { label: '+1 mese', date: plus1Date, onPress: () => setCustomDateRelative(1) },
    { label: '+2 mesi', date: plus2Date, onPress: () => setCustomDateRelative(2) },
    { label: 'Fine semestre', date: dynamicSemesterEnd, onPress: () => setCustomRepeatUntilDate(dynamicSemesterEnd) },
  ];

  // Converti stringa repeatUntilDate in oggetto Date per il DateTimePicker nativo
  const customDateObj = useMemo(() => {
    try {
      if (repeatUntilDate) {
        const [y, m, d] = repeatUntilDate.split('-').map(Number);
        if (y && m && d) return new Date(y, m - 1, d);
      }
    } catch {}
    return new Date();
  }, [repeatUntilDate]);

  return (
    <NativeSheetModal
      visible={true}
      onClose={onClose}
      title={activeEditing ? 'Modifica lezione' : 'Nuova lezione'}
      backgroundColor={UNIFORM_MODAL_BG}
      rightActions={[
        {
          label: '',
          sfSymbol: 'checkmark',
          prominent: true,
          tintColor: theme.primary,
          accessibilityLabel: 'Salva',
          onPress: handleSave,
        },
      ]}
    >
      <View collapsable={false} style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}>
        <KeyboardAvoidingView
          collapsable={false}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.container}
            contentContainerStyle={styles.contentContainer}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
          {/* Sezione Dati Principali */}
          <View style={styles.sectionCard}>
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Materia</Text>
              <TextInput
                style={styles.textInput}
                value={subject}
                onChangeText={setSubject}
                placeholder="Es. Fisica Sperimentale"
                placeholderTextColor="#64748b"
                autoCapitalize="words"
                clearButtonMode="while-editing"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Docente</Text>
              <TextInput
                style={styles.textInput}
                value={teacher}
                onChangeText={setTeacher}
                placeholder="Opzionale (es. Prof. Rossi)"
                placeholderTextColor="#64748b"
                autoCapitalize="words"
                clearButtonMode="while-editing"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Aula</Text>
              <TextInput
                style={styles.textInput}
                value={room}
                onChangeText={(txt) => {
                  setRoom(txt);
                  setSelectedBuilding(undefined);
                  setSelectedAddress(undefined);
                }}
                onFocus={() => setRoomFocused(true)}
                onBlur={() => setTimeout(() => setRoomFocused(false), 150)}
                placeholder="Opzionale (es. Aula 6)"
                placeholderTextColor="#64748b"
                clearButtonMode="while-editing"
              />
            </View>

            {roomSuggestions.length > 0 && (
              <ScrollView
                style={styles.roomSuggestionsContainer}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                {roomSuggestions.map(({ item: sugg, isUserCourse }, idx) => {
                  const bCode =
                    sugg.buildingCode ||
                    sugg.buildingName?.match(/(?:RM|CU|PL|LT)\d{3}/i)?.[0]?.toUpperCase() ||
                    '';
                  const buildingLabel = bCode ? `Edificio: ${bCode}` : sugg.buildingName || '';
                  const metaLine = [buildingLabel, sugg.address]
                    .filter(Boolean)
                    .join(' • ');
                  return (
                    <TouchableOpacity
                      key={`${sugg.displayName}_${bCode}_${idx}`}
                      style={[
                        styles.roomSuggestionRow,
                        idx > 0 && styles.roomSuggestionRowBorder,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => {
                        setRoom(sugg.displayName);
                        setSelectedBuilding(bCode ? `Edificio ${bCode}` : sugg.buildingName || undefined);
                        setSelectedAddress(sugg.address || undefined);
                        setRoomFocused(false);
                      }}
                    >
                      <View
                        style={[
                          styles.roomSuggestionIcon,
                          {
                            backgroundColor: isUserCourse
                              ? `${theme.primary}26`
                              : 'rgba(255, 255, 255, 0.06)',
                          },
                        ]}
                      >
                        <Ionicons
                          name={isUserCourse ? 'school-outline' : 'location-outline'}
                          size={14}
                          color={isUserCourse ? theme.accent : '#94a3b8'}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[styles.roomSuggestionTitle, { flexShrink: 1 }]} numberOfLines={1}>
                            {sugg.displayName}
                          </Text>
                          {isUserCourse && (
                            <View
                              style={[
                                styles.courseRoomTag,
                                { backgroundColor: `${theme.primary}22`, borderColor: `${theme.accent}45` },
                              ]}
                            >
                              <Text style={[styles.courseRoomTagText, { color: theme.accent }]}>
                                Tuo corso
                              </Text>
                            </View>
                          )}
                        </View>
                        {metaLine ? (
                          <Text style={styles.roomSuggestionSubtitle} numberOfLines={1}>
                            {metaLine}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons
                        name="arrow-up-outline"
                        size={14}
                        color="#64748b"
                        style={{ transform: [{ rotate: '-45deg' }] }}
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Giorno della settimana (Liquid Glass Week Bar con pillola animata identica a Orari, senza pallini) */}
          <Text style={styles.sectionTitle}>GIORNO DELLA SETTIMANA</Text>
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
                        outputRange: [theme.bg, 'rgba(245, 158, 11, 0.22)'],
                      }),
                      borderColor: weekendPillAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [theme.primary, '#f59e0b'],
                      }),
                      shadowColor: weekendPillAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [theme.primary, '#f59e0b'],
                      }),
                    },
                  ]}
                />
              )}

              {WEEKDAYS.map((w, idx) => {
                const isItemWeekend = Boolean(w.isWeekend);
                const inactiveColor = isItemWeekend ? '#d4d4d8' : '#a1a1aa';
                const textScale = activeIndexAnim.interpolate({
                  inputRange: [idx - 1, idx, idx + 1],
                  outputRange: [1, 1.15, 1],
                  extrapolate: 'clamp',
                });
                const textColor = activeIndexAnim.interpolate({
                  inputRange: [idx - 1, idx, idx + 1],
                  outputRange: [inactiveColor, '#ffffff', inactiveColor],
                  extrapolate: 'clamp',
                });

                return (
                  <Fragment key={w.dayIdx}>
                    {idx === 5 && <View style={styles.dayWeekendDivider} />}
                    <TouchableOpacity
                      onLayout={(e) => handleSegmentLayout(idx, e)}
                      onPress={() => handleDaySelect(w.dayIdx)}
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
                    </TouchableOpacity>
                  </Fragment>
                );
              })}
            </View>
          </View>

          {/* Card Orario Lezione unificata: Inizio -> Fine sopra + Preset orari scorrevoli integrati sotto */}
          <Text style={styles.sectionTitle}>ORARIO LEZIONE</Text>
          <View style={styles.timeUnifiedCard}>
            <View style={styles.timePickersRow}>
              {/* Colonna Orario Inizio */}
              <View style={styles.timeColumn}>
                <Text style={styles.timeColumnLabel}>Inizio</Text>
                <View style={styles.timePickerWrapper}>
                  <DateTimePicker
                    value={startTimeDate}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'compact' : 'default'}
                    locale="it_IT"
                    themeVariant="dark"
                    accentColor={theme.primary}
                    onValueChange={handleStartTimeChange}
                    style={styles.timePickerControl}
                  />
                </View>
              </View>

              {/* Freccia + Durata compatta al centro */}
              <View style={styles.timeArrowBox}>
                <View style={styles.timeDurationPill}>
                  <Text style={styles.timeDurationPillText}>
                    {calculateLessonDuration(startTime, endTime)}h
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color="#64748b" />
              </View>

              {/* Colonna Orario Fine */}
              <View style={styles.timeColumn}>
                <Text style={styles.timeColumnLabel}>Fine</Text>
                <View style={styles.timePickerWrapper}>
                  <DateTimePicker
                    value={endTimeDate}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'compact' : 'default'}
                    locale="it_IT"
                    themeVariant="dark"
                    accentColor={theme.primary}
                    onValueChange={handleEndTimeChange}
                    style={styles.timePickerControl}
                  />
                </View>
              </View>
            </View>

            {/* Preset rapidi integrati sotto gli orari in un'unica riga scorrevole */}
            <View style={styles.timePresetsEmbeddedSection}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.timeQuickScrollContent}
              >
                {TIME_PRESETS.map((preset) => {
                  const isSelected = startTime === preset.start && endTime === preset.end;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[
                        styles.timeQuickChip,
                        isSelected && [
                          styles.chipActive,
                          {
                            backgroundColor: `${theme.primary}30`,
                            borderColor: theme.primary,
                            shadowColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() => {
                        setStartTime(preset.start);
                        setEndTime(preset.end);
                      }}
                    >
                      <Ionicons
                        name={isSelected ? 'checkmark-circle' : 'time-outline'}
                        size={12}
                        color={isSelected ? theme.accent : '#8e8e93'}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.timeQuickChipText,
                          isSelected && { color: theme.accent, fontWeight: '700' },
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>

          {/* Opzioni di Ripetizione (stile moderno iOS con check circle a destra) */}
          <Text style={styles.sectionTitle}>RIPETIZIONE</Text>
          <View style={styles.sectionCard}>
            {/* Opzione 1: Tutto il semestre (dinamico da calendario didattico Sapienza) */}
            <TouchableOpacity
              style={[
                styles.optionRow,
                repetitionType === 'semester' && { backgroundColor: `${theme.primary}12` },
              ]}
              onPress={() => setRepetitionType('semester')}
              activeOpacity={0.75}
            >
              <View style={styles.optionLeft}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.optionTitle}>Tutto il semestre</Text>
                  <Text style={styles.optionSubtitle}>
                    Si ripete ogni settimana fino alla fine del semestre (fino al{' '}
                    <Text style={{ color: theme.accent, fontWeight: '600' }}>
                      {formatDisplayDate(dynamicSemesterEnd)}
                    </Text>
                    )
                  </Text>
                </View>
                <View
                  style={[
                    styles.modernCheckCircle,
                    repetitionType === 'semester' && {
                      borderColor: theme.primary,
                      backgroundColor: theme.primary,
                    },
                  ]}
                >
                  {repetitionType === 'semester' && (
                    <Ionicons name="checkmark" size={14} color="#ffffff" />
                  )}
                </View>
              </View>
            </TouchableOpacity>

            <View style={styles.divider} />

            {/* Opzione 2: Fino a data personalizzata con DatePicker nativo */}
            <TouchableOpacity
              style={[
                styles.optionRow,
                repetitionType === 'custom_date' && { backgroundColor: `${theme.primary}12` },
              ]}
              onPress={() => setRepetitionType('custom_date')}
              activeOpacity={0.75}
            >
              <View style={styles.optionLeft}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.optionTitle}>Fino a data specifica</Text>
                  <Text style={styles.optionSubtitle}>
                    Si ripete ogni settimana fino alla data scelta
                  </Text>
                </View>
                <View
                  style={[
                    styles.modernCheckCircle,
                    repetitionType === 'custom_date' && {
                      borderColor: theme.primary,
                      backgroundColor: theme.primary,
                    },
                  ]}
                >
                  {repetitionType === 'custom_date' && (
                    <Ionicons name="checkmark" size={14} color="#ffffff" />
                  )}
                </View>
              </View>
            </TouchableOpacity>

            {repetitionType === 'custom_date' && (
              <View style={styles.customDateContainer}>
                {/* Expo native DateTimePicker con vincoli e larghezza idonea */}
                <View style={styles.datePickerRow}>
                  <Text style={styles.datePickerLabel}>Termina il:</Text>
                  <View style={styles.datePickerWrapper}>
                    <DateTimePicker
                      value={customDateObj}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'compact' : 'default'}
                      locale="it_IT"
                      themeVariant="dark"
                      accentColor={theme.primary}
                      minimumDate={new Date()}
                      style={styles.datePickerControl}
                      onValueChange={(_event, selectedDate) => {
                        if (selectedDate) {
                          const yyyy = selectedDate.getFullYear();
                          const mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
                          const dd = String(selectedDate.getDate()).padStart(2, '0');
                          setCustomRepeatUntilDate(`${yyyy}-${mm}-${dd}`);
                        }
                      }}
                    />
                  </View>
                </View>

                {/* Pulsanti rapidi arrotondati identici graficamente ai preset orari */}
                <View style={styles.dateQuickChips}>
                  {DATE_PRESETS.map((preset) => {
                    const isSelected = repeatUntilDate === preset.date;
                    return (
                      <TouchableOpacity
                        key={preset.label}
                        style={[
                          styles.dateQuickPill,
                          isSelected && [
                            styles.chipActive,
                            {
                              backgroundColor: `${theme.primary}25`,
                              borderColor: theme.primary,
                              shadowColor: theme.primary,
                            },
                          ],
                        ]}
                        activeOpacity={0.7}
                        onPress={preset.onPress}
                      >
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'calendar-outline'}
                          size={12}
                          color={isSelected ? theme.accent : '#8e8e93'}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={[
                            styles.dateQuickPillText,
                            isSelected
                              ? { color: theme.accent, fontWeight: '700' }
                              : { color: '#94a3b8' },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit={true}
                          minimumFontScale={0.8}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.divider} />

            {/* Opzione 3: Solo questa data */}
            <TouchableOpacity
              style={[
                styles.optionRow,
                repetitionType === 'single' && { backgroundColor: `${theme.primary}12` },
              ]}
              onPress={() => setRepetitionType('single')}
              activeOpacity={0.75}
            >
              <View style={styles.optionLeft}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.optionTitle}>Solo questa data</Text>
                  <Text style={styles.optionSubtitle}>
                    {repetitionType === 'single'
                      ? `Valida per ${DAYS_FULL[dayIndex]} ${formatDisplayDate(singleDate)}`
                      : 'Lezione una tantum in una data specifica'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.modernCheckCircle,
                    repetitionType === 'single' && {
                      borderColor: theme.primary,
                      backgroundColor: theme.primary,
                    },
                  ]}
                >
                  {repetitionType === 'single' && (
                    <Ionicons name="checkmark" size={14} color="#ffffff" />
                  )}
                </View>
              </View>
            </TouchableOpacity>

            {repetitionType === 'single' && (
              <View style={styles.customDateContainer}>
                <View style={styles.datePickerRow}>
                  <Text style={styles.datePickerLabel}>Data della lezione:</Text>
                  <View style={styles.datePickerWrapper}>
                    <DateTimePicker
                      value={singleDateObj}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'compact' : 'default'}
                      locale="it_IT"
                      themeVariant="dark"
                      accentColor={theme.primary}
                      style={styles.datePickerControl}
                      onValueChange={(_event, selectedDate) => {
                        if (selectedDate) {
                          const iso = formatDateToISO(selectedDate);
                          setSingleDate(iso);
                          const rawDay = selectedDate.getDay();
                          const newDayIndex = rawDay === 0 ? 6 : rawDay - 1;
                          setDayIndex(newDayIndex);
                        }
                      }}
                    />
                  </View>
                </View>

                {conflictingEvents.length > 0 && (
                  <View style={styles.conflictWarningPill}>
                    <Ionicons name="alert-circle" size={16} color="#f59e0b" style={{ marginRight: 8, marginTop: 2 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.conflictWarningTitle}>
                        {conflictingEvents.length === 1
                          ? 'Attenzione: hai già una lezione per questa data'
                          : `Attenzione: hai già ${conflictingEvents.length} lezioni per questa data`}
                      </Text>
                      {conflictingEvents.map((c) => (
                        <Text key={c.id} style={styles.conflictWarningDesc} numberOfLines={1}>
                          • {c.subject} ({c.startTime} - {c.endTime}){c.room ? ` · ${c.room}` : ''}
                        </Text>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Sezione dedicata: Lezioni programmate (fuori dalla card Ripetizione, senza overflow bordi) */}
          {allProgrammedEvents.length > 0 && (
            <View style={styles.futureSectionContainer}>
              <Text style={styles.sectionTitle}>
                LEZIONI PROGRAMMATE ({allProgrammedEvents.length})
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.futureEventsScroll}
              >
                {allProgrammedEvents.map((ev) => {
                  const isCurrentEditing = activeEditing?.id === ev.id;
                  const evColor = getManualSubjectColor(ev.subject);
                  return (
                    <CardContextMenu
                      key={ev.id}
                      title={`${ev.subject} • ${DAYS_SHORT[ev.dayIndex]}`}
                      isManual={true}
                      isNativeAvailable={isNativeComponentAvailable}
                      cornerRadius={18}
                      onEditManual={() => {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setActiveEditing(ev);
                        setSubject(ev.subject);
                        setTeacher(ev.teacher || '');
                        setRoom(ev.room || '');
                        setSelectedBuilding(ev.building);
                        setSelectedAddress(ev.address);
                        setRoomFocused(false);
                        setDayIndex(ev.dayIndex);
                        setStartTime(ev.startTime);
                        setEndTime(ev.endTime);
                        setRepetitionType(ev.repetitionType || 'semester');
                        setSingleDate(ev.startDate || getDateForDayIndex(ev.dayIndex).dateStr);
                        setCustomRepeatUntilDate(ev.repeatUntilDate || null);
                        scrollRef.current?.scrollTo({ y: 0, animated: true });
                      }}
                      onDeleteManual={() => {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        if (activeEditing?.id === ev.id) {
                          setActiveEditing(null);
                          setSubject('');
                          setTeacher('');
                          setRoom('');
                          setSelectedBuilding(undefined);
                          setSelectedAddress(undefined);
                          setRoomFocused(false);
                        }
                        onDelete?.(ev.id);
                      }}
                    >
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => {
                          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                          setActiveEditing(ev);
                          setSubject(ev.subject);
                          setTeacher(ev.teacher || '');
                          setRoom(ev.room || '');
                          setSelectedBuilding(ev.building);
                          setSelectedAddress(ev.address);
                          setRoomFocused(false);
                          setDayIndex(ev.dayIndex);
                          setStartTime(ev.startTime);
                          setEndTime(ev.endTime);
                          setRepetitionType(ev.repetitionType || 'semester');
                          setSingleDate(ev.startDate || getDateForDayIndex(ev.dayIndex).dateStr);
                          setCustomRepeatUntilDate(ev.repeatUntilDate || null);
                          scrollRef.current?.scrollTo({ y: 0, animated: true });
                        }}
                        style={[
                          styles.futureEventChip,
                          isCurrentEditing && {
                            borderColor: `${theme.primary}88`,
                            backgroundColor: `${theme.primary}18`,
                          },
                        ]}
                      >
                        <View style={[styles.futureEventAccentBar, { backgroundColor: evColor }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.futureEventDate, { color: theme.accent }]} numberOfLines={1}>
                            {DAYS_SHORT[ev.dayIndex]} · {getRepetitionText(ev)}
                          </Text>
                          <Text style={styles.futureEventSubject} numberOfLines={1}>
                            {ev.subject.toUpperCase()}
                          </Text>
                          <View style={styles.futureEventMetaRow}>
                            <Ionicons name="time-outline" size={11.5} color="#94a3b8" style={{ marginRight: 3 }} />
                            <Text style={styles.futureEventTime} numberOfLines={1}>
                              {ev.startTime} - {ev.endTime}{ev.room ? ` · ${ev.room}` : ''}
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    </CardContextMenu>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Pulsante Elimina in basso solo in modalità modifica, nel colore del tema con Callstack Liquid Glass */}
          {activeEditing && onDelete && (
            <View style={styles.bottomActionContainer}>
              <NativeActionButton
                label="Elimina questa lezione"
                accentColor={theme.primary}
                glow={true}
                onPress={handleDelete}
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
          )}

          <View style={{ height: 40 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </NativeSheetModal>
  );
}

export function ManualEventModal(props: ManualEventModalProps) {
  if (!props.visible) return null;
  const formKey = props.editingEvent
    ? `edit_${props.editingEvent.id}`
    : `new_${props.initialDayIndex ?? 0}`;
  return <ManualEventForm key={formKey} {...props} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  contentContainer: {
    paddingTop: 12,
    paddingBottom: 64,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8e8e93',
    letterSpacing: 0.8,
    marginTop: 20,
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionSubTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71717a',
    letterSpacing: 0.6,
    marginTop: 14,
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: 'hidden',
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fieldLabel: {
    width: 80,
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#ffffff',
    paddingVertical: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginLeft: 14,
  },
  roomSuggestionsContainer: {
    maxHeight: 240,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(255, 255, 255, 0.025)',
  },
  courseRoomTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  courseRoomTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  roomSuggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  roomSuggestionRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  roomSuggestionIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomSuggestionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  roomSuggestionSubtitle: {
    fontSize: 11.5,
    color: '#94a3b8',
    marginTop: 1,
  },

  /* Selezione giorni - Liquid Glass Week Bar (Uniforme a Orari) */
  daySegmentedBar: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: CARD_RADIUS.card,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  daySegmentInnerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 38,
    position: 'relative',
  },
  slidingActivePill: {
    position: 'absolute',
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
    zIndex: 2,
    position: 'relative',
  },
  dayWeekendDivider: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignSelf: 'center',
    marginHorizontal: 1,
  },
  daySegmentLabel: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '800',
    color: '#a1a1aa',
    textAlign: 'center',
    includeFontPadding: false,
  },
  daySegmentLabelWeekend: {
    color: '#d4d4d8',
  },
  daySegmentLabelActive: {
    color: '#ffffff',
    fontWeight: '800',
  },

  /* Selezione Orari Grafica Unificata: Inizio -> Fine sopra + Preset scorrevoli integrati sotto */
  timeUnifiedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: 'hidden',
  },
  timePickersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  timeColumn: {
    alignItems: 'center',
    flex: 1,
  },
  timeColumnLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#8e8e93',
    marginBottom: 8,
    textAlign: 'center',
  },
  timePickerWrapper: {
    width: 110,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timePickerControl: {
    width: 100,
    height: 38,
  },
  timeArrowBox: {
    paddingHorizontal: 8,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  timeDurationPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  timeDurationPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#cbd5e1',
  },
  timePresetsEmbeddedSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    paddingVertical: 4,
  },
  timeQuickScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  timeQuickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#222226',
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#323236',
  },
  chipActive: {
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 4,
  },
  timeQuickChipText: {
    fontSize: 11.5,
    color: '#a1a1aa',
    fontWeight: '600',
  },

  /* Ripetizione */
  optionRow: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modernCheckCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  optionSubtitle: {
    fontSize: 12,
    color: '#8e8e93',
    marginTop: 2,
  },

  /* DatePicker nativo */
  customDateContainer: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    marginTop: 6,
    marginBottom: 8,
  },
  datePickerLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  datePickerWrapper: {
    width: 140,
    height: 36,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  datePickerControl: {
    width: 140,
    height: 36,
  },
  dateQuickChips: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  dateQuickPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 6,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  dateQuickPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#94a3b8',
  },

  conflictWarningPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  conflictWarningTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f59e0b',
    marginBottom: 2,
  },
  conflictWarningDesc: {
    fontSize: 11.5,
    color: '#fbbf24',
    marginTop: 1,
  },
  futureSectionContainer: {
    marginTop: 4,
    marginBottom: 4,
  },
  futureEventsScroll: {
    gap: 10,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  futureEventChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1c1c1e',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingVertical: 11,
    paddingHorizontal: 12,
    minWidth: 185,
    maxWidth: 235,
  },
  futureEventAccentBar: {
    width: 3.5,
    alignSelf: 'stretch',
    borderRadius: 2,
    marginRight: 10,
  },
  futureEventDate: {
    fontSize: 11,
    fontWeight: '700',
  },
  futureEventSubject: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
    marginTop: 2,
  },
  futureEventMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  futureEventTime: {
    fontSize: 11.5,
    color: '#94a3b8',
    flexShrink: 1,
  },
  bottomActionContainer: {
    marginTop: 24,
    marginBottom: 8,
    width: '100%',
  },
});
