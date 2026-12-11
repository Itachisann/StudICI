import React, { Fragment, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  LayoutAnimation,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { CARD_RADIUS, UNIFORM_MODAL_BG, UNIFORM_MODAL_CARD_BG, UNIFORM_MODAL_CARD_BORDER } from '../constants/theme';
import { NativeSheetModal } from './NativeSheetModal';
import { NativeActionButton } from './NativeActionButton';
import { useTheme } from '../context/ThemeContext';
import {
  AppNote,
  deleteNote,
  getAppleReminderStatus,
  getNoteCalendarEventStatus,
  NoteTargetType,
  saveNote,
} from '../utils/notesStorage';
import { getDateForDayIndex } from '../utils/attendance';
import { getManualSubjectColor, getSubjectColor } from '../utils/subjectColors';
import { StudICIAlarms } from '../../modules/studici-alarms';
import {
  ClassEvent,
  getWarmCourseStartupSnapshot,
} from '../utils/scraper';
import {
  getCachedManualEvents,
  getManualEvents,
  isManualEventActiveOnDate,
  ManualClassEvent,
  manualEventToClassEvent,
} from '../utils/manualEvents';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// 8 preset uniformati: 4 per riga
const LESSON_REMINDER_PRESETS = [
  { id: '15m', label: '-15 min' },
  { id: '30m', label: '-30 min' },
  { id: '1h', label: '-1 ora' },
  { id: '2h', label: '-2 ore' },
  { id: '4h', label: '-4 ore' },
  { id: '12h', label: '-12 ore' },
  { id: '1d', label: '-1 giorno' },
  { id: 'custom', label: 'Orario' },
];

// 4 preset nativi Apple Calendario per eventi "Tutto il giorno" (ore 09:00)
const DAY_REMINDER_PRESETS = [
  { id: '0d', label: 'Giorno stesso' },
  { id: '1d', label: '1 giorno prima' },
  { id: '2d', label: '2 giorni prima' },
  { id: '7d', label: '1 settimana prima' },
];

export interface NoteEditModalProps {
  visible: boolean;
  onClose: () => void;
  noteToEdit?: AppNote | null;
  initialLesson?: {
    subject: string;
    room?: string;
    time?: string;
    teacher?: string;
    dayIndex?: number;
    dateStr?: string;
    dayName?: string;
  } | null;
  initialDay?: {
    dayIndex: number;
    dateStr: string;
    dayName?: string;
  } | null;
  onSaved?: (note: AppNote) => void;
  onDeleted?: (noteId: string) => void;
  theme?: {
    primary: string;
    accent: string;
    cardTint: string;
    border: string;
    subtle: string;
    bg?: string;
  };
}

const WEEKDAYS_SLIDER = [
  { dayIdx: 0, label: 'LUN', isWeekend: false },
  { dayIdx: 1, label: 'MAR', isWeekend: false },
  { dayIdx: 2, label: 'MER', isWeekend: false },
  { dayIdx: 3, label: 'GIO', isWeekend: false },
  { dayIdx: 4, label: 'VEN', isWeekend: false },
  { dayIdx: 5, label: 'SAB', isWeekend: true },
  { dayIdx: 6, label: 'DOM', isWeekend: true },
];
const DAYS_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

const parseIsoToLocalDate = (iso?: string): Date => {
  if (iso) {
    const [y, m, d] = iso.split('-').map(Number);
    if (y && m && d) return new Date(y, m - 1, d, 12, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
};

const SHORT_MONTHS_IT = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
];

const formatCompactDatePill = (d: Date): string =>
  `${d.getDate()} ${SHORT_MONTHS_IT[d.getMonth()]} ${d.getFullYear()}`;

const formatLocalDateIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MONTH_NAMES = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const formatReminderTargetPretty = (d: Date): string => {
  try {
    const today = new Date();
    const isToday =
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();
    if (isToday) return 'Oggi';

    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const isTomorrow =
      d.getDate() === tomorrow.getDate() &&
      d.getMonth() === tomorrow.getMonth() &&
      d.getFullYear() === tomorrow.getFullYear();
    if (isTomorrow) return 'Domani';

    const dayName = DAYS_NAMES[(d.getDay() + 6) % 7];
    return `${dayName} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
  } catch {
    return '';
  }
};

const NoteEditForm: React.FC<NoteEditModalProps> = ({
  visible,
  onClose,
  noteToEdit,
  initialLesson,
  initialDay,
  onSaved,
  onDeleted,
  theme,
}) => {
  const { theme: ctxTheme } = useTheme();
  const activeTheme = theme || ctxTheme;

  const isFreeCreation = !noteToEdit && !initialLesson && !initialDay;
  // Carica sempre l'orario del corso + lezioni manuali (serve sia per il picker in creazione libera
  // sia per limitare la scelta della data ai soli giorni in cui esiste effettivamente la materia).
  const [courseSnapshot] = useState(() => getWarmCourseStartupSnapshot());
  const [manualEventsForPicker, setManualEventsForPicker] = useState<ManualClassEvent[]>(() =>
    getCachedManualEvents(courseSnapshot?.degreeUrl) ?? []
  );

  useEffect(() => {
    let active = true;
    getManualEvents(courseSnapshot?.degreeUrl)
      .then((list) => {
        if (active) setManualEventsForPicker(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [courseSnapshot?.degreeUrl]);

  const lessonsByDay = useMemo(() => {
    const map: Record<number, ClassEvent[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    const schedDays = courseSnapshot?.selectedSchedule?.days;
    const selectedTabUrl = courseSnapshot?.selectedTab?.url;
    for (let d = 0; d < 7; d++) {
      const scraped: ClassEvent[] =
        schedDays && Array.isArray(schedDays[d]) ? [...schedDays[d]] : [];
      const { dateStr: dayDateStr } = getDateForDayIndex(d);
      const manuals: ClassEvent[] = manualEventsForPicker
        .filter(
          (e) =>
            e.dayIndex === d &&
            (!e.tabUrl || !selectedTabUrl || e.tabUrl === selectedTabUrl) &&
            isManualEventActiveOnDate(e, dayDateStr)
        )
        .map(manualEventToClassEvent);
      const combined = [...scraped, ...manuals];
      combined.sort((a, b) => {
        const toMins = (t?: string) => {
          if (!t) return 9999;
          const [h, m] = t.split(':').map(Number);
          return (isNaN(h) ? 99 : h) * 60 + (isNaN(m) ? 0 : m);
        };
        return toMins(a.startTime) - toMins(b.startTime);
      });
      map[d] = combined;
    }
    return map;
  }, [courseSnapshot, manualEventsForPicker]);

  const [nowTs] = useState(() => Date.now());
  const [targetType, setTargetType] = useState<NoteTargetType>(() => {
    if (noteToEdit) return noteToEdit.targetType;
    if (initialDay) return 'day';
    return 'lesson';
  });

  const [pickedDayIdx, setPickedDayIdx] = useState<number>(() => {
    const todayIdx = (new Date().getDay() + 6) % 7;
    if (!noteToEdit && !initialDay && !initialLesson) {
      // Di default in creazione libera parte su Lezione (solo Lun-Ven)
      return todayIdx <= 4 ? todayIdx : 0;
    }
    return todayIdx;
  });

  const [selectedNoteDate, setSelectedNoteDate] = useState<Date>(() => {
    const todayIdx = (new Date().getDay() + 6) % 7;
    const defaultFreeDay = todayIdx <= 4 ? todayIdx : 0;
    const rawIso =
      noteToEdit?.dateStr ||
      initialLesson?.dateStr ||
      initialDay?.dateStr ||
      getDateForDayIndex(defaultFreeDay).dateStr;
    return parseIsoToLocalDate(rawIso);
  });

  const [pickedLesson, setPickedLesson] = useState<{
    subject: string;
    time: string;
    room: string;
  } | null>(() => {
    if (!isFreeCreation) return null;
    const todayIdx = (new Date().getDay() + 6) % 7;
    const initialDayIdx = todayIdx <= 4 ? todayIdx : 0;
    const snap = getWarmCourseStartupSnapshot();
    const first = snap?.selectedSchedule?.days?.[initialDayIdx]?.[0];
    if (!first) return null;
    return {
      subject: first.subject || '',
      time:
        first.startTime && first.endTime
          ? `${first.startTime} - ${first.endTime}`
          : first.startTime || '',
      room: first.room || '',
    };
  });

  // Override opzionale di orario/aula se l'utente seleziona una data futura in cui la stessa materia ha altro orario/aula
  const [overrideLessonSlot, setOverrideLessonSlot] = useState<{
    time?: string;
    room?: string;
  } | null>(null);
  const [datePickerKey, setDatePickerKey] = useState(0);
  const [isCalendarPopoverOpen, setIsCalendarPopoverOpen] = useState(false);
  const datePillAnchorRef = useRef<View>(null);

  const visibleSliderDays = useMemo(
    () => (targetType === 'lesson' ? WEEKDAYS_SLIDER.slice(0, 5) : WEEKDAYS_SLIDER),
    [targetType]
  );

  // Animazione fluida a scorrimento dello slider dei giorni IDENTICA a Orari (index.tsx):
  // un solo activeIndexAnim pilota scala testo (1 -> 1.15), colore testo e transizione weekend continua.
  const segmentLayouts = useRef<{ [key: number]: { x: number; width: number } }>({});
  const [sliderPillAnim] = useState(() => new Animated.Value(0));
  const [sliderWidthAnim] = useState(() => new Animated.Value(44));
  const [activeIndexAnim] = useState(() => new Animated.Value(pickedDayIdx));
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

      if (idx === pickedDayIdx) {
        sliderPillAnim.setValue(x);
        sliderWidthAnim.setValue(width);
        if (!initialSliderPositioned.current) {
          activeIndexAnim.setValue(idx);
          initialSliderPositioned.current = true;
          setSliderReady(true);
        }
      }
    },
    [pickedDayIdx, sliderPillAnim, sliderWidthAnim, activeIndexAnim]
  );

  const animateSliderToDay = useCallback(
    (nextIdx: number) => {
      const target = segmentLayouts.current[nextIdx];
      const anims: Animated.CompositeAnimation[] = [
        Animated.spring(activeIndexAnim, {
          toValue: nextIdx,
          useNativeDriver: false,
          tension: 68,
          friction: 10,
        }),
      ];
      if (target) {
        anims.push(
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
          })
        );
      }
      Animated.parallel(anims).start();
    },
    [activeIndexAnim, sliderPillAnim, sliderWidthAnim]
  );

  useEffect(() => {
    if (sliderReady) {
      animateSliderToDay(pickedDayIdx);
    }
  }, [pickedDayIdx, sliderReady, animateSliderToDay]);

  const [title, setTitle] = useState(() => noteToEdit?.title || '');
  const [content, setContent] = useState(() => noteToEdit?.content || '');
  const lessonSubject = isFreeCreation
    ? pickedLesson?.subject || ''
    : noteToEdit?.lessonSubject || initialLesson?.subject || '';
  const lessonTime = isFreeCreation
    ? pickedLesson?.time || ''
    : overrideLessonSlot?.time ?? (noteToEdit?.lessonTime || initialLesson?.time || '');
  const lessonRoom = isFreeCreation
    ? pickedLesson?.room || ''
    : overrideLessonSlot?.room ?? (noteToEdit?.lessonRoom || initialLesson?.room || '');
  const dateStr = formatLocalDateIso(selectedNoteDate);

  const dayIndex = useMemo(() => {
    if (isFreeCreation) return pickedDayIdx;
    return (selectedNoteDate.getDay() + 6) % 7;
  }, [isFreeCreation, pickedDayIdx, selectedNoteDate]);

  // Mappa dei giorni della settimana in cui si svolge realmente la materia selezionata
  const subjectClassesByWeekday = useMemo(() => {
    const map = new Map<number, ClassEvent>();
    if (targetType !== 'lesson') return map;
    const normSubj = lessonSubject.trim().toLowerCase();
    if (!normSubj) return map;
    for (let d = 0; d < 7; d++) {
      const found = (lessonsByDay[d] || []).find(
        (c) => (c.subject || '').trim().toLowerCase() === normSubj
      );
      if (found) map.set(d, found);
    }
    return map;
  }, [targetType, lessonSubject, lessonsByDay]);

  const allowedSubjectWeekdays = useMemo(() => {
    if (targetType !== 'lesson') return [0, 1, 2, 3, 4, 5, 6];
    if (subjectClassesByWeekday.size > 0) {
      return Array.from(subjectClassesByWeekday.keys()).sort((a, b) => a - b);
    }
    return [dayIndex];
  }, [targetType, subjectClassesByWeekday, dayIndex]);

  const formattedDayDate = useMemo(() => {
    if (!dateStr) return '';
    try {
      const [, m, d] = dateStr.split('-').map(Number);
      return `${DAYS_NAMES[dayIndex]} ${d} ${MONTH_NAMES[m - 1]}`;
    } catch {
      return dateStr;
    }
  }, [dateStr, dayIndex]);

  const dayRelativeBadge = useMemo(() => {
    if (!dateStr) return null;
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      if (!y || !m || !d) return null;
      const target = new Date(y, m - 1, d);
      const now = new Date();
      if (
        target.getDate() === now.getDate() &&
        target.getMonth() === now.getMonth() &&
        target.getFullYear() === now.getFullYear()
      ) {
        return 'Oggi';
      }
      const tomorrow = new Date(now);
      tomorrow.setDate(now.getDate() + 1);
      if (
        target.getDate() === tomorrow.getDate() &&
        target.getMonth() === tomorrow.getMonth() &&
        target.getFullYear() === tomorrow.getFullYear()
      ) {
        return 'Domani';
      }
      return null;
    } catch {
      return null;
    }
  }, [dateStr]);

  // Data di riferimento per il promemoria: permette di impostare promemoria anche per settimane future
  const [reminderTargetDate, setReminderTargetDate] = useState<Date>(() => {
    if (noteToEdit?.reminderTargetDateStr) {
      try {
        const [y, m, d] = noteToEdit.reminderTargetDateStr.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (!isNaN(dt.getTime())) return dt;
      } catch {}
    }
    if (noteToEdit?.reminderDate) {
      try {
        const d = new Date(noteToEdit.reminderDate);
        if (!isNaN(d.getTime())) return d;
      } catch {}
    }
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (dateStr && dateStr >= todayStr) {
      try {
        const [y, m, d] = dateStr.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (!isNaN(dt.getTime())) return dt;
      } catch {}
    }
    // Prossima occorrenza del giorno della settimana
    const currentWeekday = (now.getDay() + 6) % 7;
    let diffDays = (dayIndex - currentWeekday + 7) % 7;
    if (diffDays === 0) {
      const startH = parseInt((lessonTime.split('-')[0] || '8').split(':')[0] || '8', 10);
      if (now.getHours() >= startH) {
        diffDays = 7;
      }
    }
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffDays);
  });

  // Avvisi (supporto multi-avviso)
  const [reminderEnabled, setReminderEnabled] = useState(() => Boolean(noteToEdit?.reminderEnabled));
  const [reminderPresets, setReminderPresets] = useState<string[]>(() => {
    const initialType: NoteTargetType = noteToEdit
      ? noteToEdit.targetType
      : initialDay
      ? 'day'
      : 'lesson';
    const validIds = (
      initialType === 'lesson' ? LESSON_REMINDER_PRESETS : DAY_REMINDER_PRESETS
    ).map((p) => p.id);
    if (Array.isArray(noteToEdit?.reminderPresets) && noteToEdit.reminderPresets.length > 0) {
      const filtered = noteToEdit.reminderPresets.filter((id) => validIds.includes(id));
      if (filtered.length > 0) return filtered;
    }
    if (noteToEdit?.reminderPreset && validIds.includes(noteToEdit.reminderPreset)) {
      return [noteToEdit.reminderPreset];
    }
    if (initialType === 'day') return ['0d'];
    if (noteToEdit?.reminderDate) return ['custom'];
    return ['15m'];
  });
  const [customTimeDate, setCustomTimeDate] = useState<Date>(() => {
    if (noteToEdit?.reminderDate) {
      try {
        const d = new Date(noteToEdit.reminderDate);
        if (!isNaN(d.getTime())) return d;
      } catch {}
    }
    const d = new Date();
    d.setHours(8, 0, 0, 0);
    return d;
  });

  const toggleReminder = (val: boolean) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setReminderEnabled(val);
  };

  const togglePreset = (presetId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setReminderPresets((prev) => {
      if (prev.includes(presetId)) {
        if (prev.length <= 1) return prev; // mantiene almeno un avviso selezionato
        return prev.filter((id) => id !== presetId);
      }
      return [...prev, presetId];
    });
  };

  const selectTargetType = (type: NoteTargetType) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    segmentLayouts.current = {};
    setTargetType(type);
    setReminderPresets(type === 'day' ? ['0d'] : ['15m']);
    if (type === 'lesson' && pickedDayIdx > 4) {
      handleSelectPickerDay(0);
    }
  };

  const handleSelectPickerDay = (dIdx: number) => {
    // Avvia subito l'animazione fluida dello slider prima degli aggiornamenti di stato pesanti (es. UIDatePicker)
    animateSliderToDay(dIdx);
    const { dateStr: nextDateStr } = getDateForDayIndex(dIdx);
    const nextDateObj = parseIsoToLocalDate(nextDateStr);
    const dayClasses = lessonsByDay[dIdx] || [];
    const nextLesson =
      dayClasses.length > 0
        ? {
            subject: dayClasses[0].subject || '',
            time:
              dayClasses[0].startTime && dayClasses[0].endTime
                ? `${dayClasses[0].startTime} - ${dayClasses[0].endTime}`
                : dayClasses[0].startTime || '',
            room: dayClasses[0].room || '',
          }
        : null;

    startTransition(() => {
      setPickedDayIdx(dIdx);
      setSelectedNoteDate(nextDateObj);
      setReminderTargetDate(nextDateObj);
      setPickedLesson(nextLesson);
    });
  };

  const canUseNativeRestrictedCalendar =
    Platform.OS === 'ios' &&
    targetType === 'lesson' &&
    typeof StudICIAlarms?.presentCalendarDatePicker === 'function';

  const applyValidNoteDate = (normalized: Date) => {
    const newDayIdx = (normalized.getDay() + 6) % 7;
    setSelectedNoteDate(normalized);
    setReminderTargetDate(normalized);

    if (targetType === 'lesson') {
      const matchedCls = subjectClassesByWeekday.get(newDayIdx);
      const matchedTime =
        matchedCls?.startTime && matchedCls?.endTime
          ? `${matchedCls.startTime} - ${matchedCls.endTime}`
          : matchedCls?.startTime || undefined;
      if (isFreeCreation) {
        setPickedDayIdx(newDayIdx);
        if (matchedCls) {
          setPickedLesson({
            subject: matchedCls.subject || lessonSubject,
            time: matchedTime || '',
            room: matchedCls.room || '',
          });
        }
      } else if (matchedCls) {
        setOverrideLessonSlot({
          time: matchedTime,
          room: matchedCls.room || undefined,
        });
      }
    } else if (isFreeCreation) {
      setPickedDayIdx(newDayIdx);
    }
  };

  const handleOpenNativeRestrictedCalendar = async () => {
    if (!StudICIAlarms?.presentCalendarDatePicker) return;
    setIsCalendarPopoverOpen(true);
    try {
      const rect = await new Promise<{ x: number; y: number; width: number; height: number } | null>(
        (resolve) => {
          if (datePillAnchorRef.current) {
            datePillAnchorRef.current.measureInWindow((x, y, width, height) => {
              resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
            });
          } else {
            resolve(null);
          }
        }
      );
      const selectedIso = await StudICIAlarms.presentCalendarDatePicker(
        selectedNoteDate.getTime(),
        allowedSubjectWeekdays,
        activeTheme.primary,
        lessonSubject ? lessonSubject : 'Seleziona data lezione',
        rect?.x ?? null,
        rect?.y ?? null,
        rect?.width ?? null,
        rect?.height ?? null
      );
      if (selectedIso) {
        applyValidNoteDate(parseIsoToLocalDate(selectedIso));
      }
    } catch {
      // Fallback silenzioso
    } finally {
      setIsCalendarPopoverOpen(false);
    }
  };

  const handleNoteDateChange = (event: DateTimePickerChangeEvent, picked?: Date) => {
    let nextDate = picked;
    if (!nextDate) {
      const ts = (event as any)?.nativeEvent?.timestamp;
      if (ts) {
        const d = new Date(ts);
        if (!isNaN(d.getTime())) nextDate = d;
      }
    }
    if (!nextDate || isNaN(nextDate.getTime())) return;
    const normalized = new Date(
      nextDate.getFullYear(),
      nextDate.getMonth(),
      nextDate.getDate(),
      12,
      0,
      0
    );
    const newDayIdx = (normalized.getDay() + 6) % 7;

    // Se la nota è associata a una lezione, consenti solo i giorni in cui si svolge quella materia
    if (targetType === 'lesson' && !allowedSubjectWeekdays.includes(newDayIdx)) {
      const validDayNames = allowedSubjectWeekdays
        .map((wd) => DAYS_NAMES[wd])
        .filter(Boolean)
        .join(', ');
      setDatePickerKey((k) => k + 1);
      Alert.alert(
        'Giorno non valido per questa materia',
        `${lessonSubject || 'Questa lezione'} si svolge di ${validDayNames}. Seleziona uno di questi giorni.`
      );
      return;
    }

    applyValidNoteDate(normalized);
  };

  const handleSelectPickerLesson = (cls: ClassEvent) => {
    setPickedLesson({
      subject: cls.subject || '',
      time:
        cls.startTime && cls.endTime
          ? `${cls.startTime} - ${cls.endTime}`
          : cls.startTime || '',
      room: cls.room || '',
    });
  };

  const handleReminderDateChange = (event: DateTimePickerChangeEvent, selectedDate?: Date) => {
    if (selectedDate) {
      setReminderTargetDate(selectedDate);
    } else {
      const ts = (event as any)?.nativeEvent?.timestamp;
      if (ts) {
        const d = new Date(ts);
        if (!isNaN(d.getTime())) setReminderTargetDate(d);
      }
    }
  };

  const handleCustomTimeChange = (event: DateTimePickerChangeEvent, selectedDate?: Date) => {
    if (selectedDate) {
      setCustomTimeDate(selectedDate);
    } else {
      const ts = (event as any)?.nativeEvent?.timestamp;
      if (ts) {
        const d = new Date(ts);
        if (!isNaN(d.getTime())) setCustomTimeDate(d);
      }
    }
  };

  // Se l'evento calendario o il vecchio promemoria Apple è stato eliminato esternamente, disattiva il toggle
  useEffect(() => {
    if (!visible) return;
    if (noteToEdit?.calendarEventId) {
      getNoteCalendarEventStatus(noteToEdit.calendarEventId).then((status) => {
        if (!status.exists) {
          setReminderEnabled(false);
        }
      });
    } else if (noteToEdit?.appleReminderId) {
      getAppleReminderStatus(noteToEdit.appleReminderId).then((status) => {
        if (!status.exists) {
          setReminderEnabled(false);
        }
      });
    }
  }, [visible, noteToEdit?.calendarEventId, noteToEdit?.appleReminderId]);

  // Calcola tutte le date/ore degli avvisi selezionati (multi-avviso)
  const computeReminderDatesIso = useCallback((): string[] => {
    if (!reminderEnabled || reminderPresets.length === 0) return [];

    const year = reminderTargetDate.getFullYear();
    const month = reminderTargetDate.getMonth();
    const day = reminderTargetDate.getDate();

    const computeSingle = (presetId: string): string => {
      if (targetType === 'lesson') {
        const startTimeStr = (lessonTime.split('-')[0] || '').trim();
        let lessonH = 8;
        let lessonM = 30;
        if (startTimeStr.includes(':')) {
          const [h, m] = startTimeStr.split(':').map(Number);
          if (!isNaN(h)) lessonH = h;
          if (!isNaN(m)) lessonM = m;
        }
        const targetD = new Date(year, month, day, lessonH, lessonM, 0, 0);
        switch (presetId) {
          case '15m':
            return new Date(targetD.getTime() - 15 * 60 * 1000).toISOString();
          case '30m':
            return new Date(targetD.getTime() - 30 * 60 * 1000).toISOString();
          case '1h':
            return new Date(targetD.getTime() - 60 * 60 * 1000).toISOString();
          case '2h':
            return new Date(targetD.getTime() - 2 * 60 * 60 * 1000).toISOString();
          case '4h':
            return new Date(targetD.getTime() - 4 * 60 * 60 * 1000).toISOString();
          case '12h':
            return new Date(targetD.getTime() - 12 * 60 * 60 * 1000).toISOString();
          case '1d':
            return new Date(targetD.getTime() - 24 * 60 * 60 * 1000).toISOString();
          case 'custom':
          default: {
            const cH = customTimeDate.getHours();
            const cM = customTimeDate.getMinutes();
            return new Date(year, month, day, cH, cM, 0, 0).toISOString();
          }
        }
      } else {
        const baseDayD = new Date(year, month, day, 9, 0, 0, 0);
        switch (presetId) {
          case '1d':
            return new Date(baseDayD.getTime() - 24 * 60 * 60 * 1000).toISOString();
          case '2d':
            return new Date(baseDayD.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
          case '7d':
            return new Date(baseDayD.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
          case '0d':
          default:
            return baseDayD.toISOString();
        }
      }
    };

    const unique = Array.from(new Set(reminderPresets.map(computeSingle)));
    return unique.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  }, [reminderEnabled, reminderTargetDate, targetType, lessonTime, reminderPresets, customTimeDate]);

  const handleSave = async () => {
    if (!content.trim()) {
      Alert.alert('Nota vuota', 'Inserisci il testo della nota prima di salvare.');
      return;
    }

    try {
      const reminderDates = computeReminderDatesIso();
      const reminderDate = reminderDates[0];
      const targetDateStr = `${reminderTargetDate.getFullYear()}-${String(
        reminderTargetDate.getMonth() + 1
      ).padStart(2, '0')}-${String(reminderTargetDate.getDate()).padStart(2, '0')}`;

      const saved = await saveNote({
        id: noteToEdit ? noteToEdit.id : undefined,
        targetType,
        title: title.trim() || undefined,
        content: content.trim(),
        lessonSubject: targetType === 'lesson' ? (lessonSubject.trim() || 'Lezione') : undefined,
        lessonTime: targetType === 'lesson' ? lessonTime.trim() : undefined,
        lessonRoom: targetType === 'lesson' ? lessonRoom.trim() : undefined,
        dayIndex,
        dayName: DAYS_NAMES[dayIndex] || undefined,
        dateStr: dateStr || new Date().toISOString().split('T')[0],
        reminderEnabled,
        reminderDate,
        reminderDates: reminderEnabled ? reminderDates : undefined,
        reminderTargetDateStr: reminderEnabled ? targetDateStr : undefined,
        reminderPreset: reminderEnabled ? reminderPresets[0] : undefined,
        reminderPresets: reminderEnabled ? reminderPresets : undefined,
        isCompleted: noteToEdit?.isCompleted ?? false,
      });

      if (onSaved) onSaved(saved);
      onClose();
    } catch {
      Alert.alert('Errore', 'Impossibile salvare la nota. Riprova.');
    }
  };

  const handleDelete = () => {
    if (!noteToEdit) return;
    Alert.alert(
      'Elimina nota',
      'Vuoi davvero eliminare questa nota e l\'eventuale promemoria associato?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: async () => {
            await deleteNote(noteToEdit.id);
            if (onDeleted) onDeleted(noteToEdit.id);
            onClose();
          },
        },
      ]
    );
  };

  if (!visible) return null;

  const reminderDisplayIsos = computeReminderDatesIso();
  let reminderPreviewText = '';
  if (reminderEnabled && reminderDisplayIsos.length > 0) {
    try {
      const dates = reminderDisplayIsos
        .map((iso) => new Date(iso))
        .filter((d) => !isNaN(d.getTime()));
      if (dates.length > 0) {
        if (targetType === 'day') {
          const allPast = dates.every((d) => d.getTime() <= nowTs);
          const listStr = dates
            .map((d) => `${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`)
            .join(', ');
          reminderPreviewText = `${listStr}${allPast ? ' (Data già trascorsa)' : ''}`;
        } else {
          const allPast = dates.every((d) => d.getTime() <= nowTs);
          const listStr = dates
            .map((d) => {
              const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
              return dates.length === 1
                ? `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} alle ore ${timeStr}`
                : `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${timeStr}`;
            })
            .join(', ');
          reminderPreviewText = `${listStr}${allPast ? ' (Orario già trascorso)' : ''}`;
        }
      }
    } catch {}
  }

  return (
    <NativeSheetModal
      visible={visible}
      onClose={onClose}
      title={noteToEdit ? 'Modifica nota' : 'Nuova nota'}
      backgroundColor={UNIFORM_MODAL_BG}
      rightActions={[
        {
          label: '',
          sfSymbol: 'checkmark',
          prominent: true,
          tintColor: activeTheme.primary,
          accessibilityLabel: 'Salva',
          onPress: handleSave,
        },
      ]}
    >
      <View style={styles.modalRoot}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.contentContainer}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Controllo Segmented UI nativo senza sfondino (Lezione / Giorno intero) */}
            {isFreeCreation && (
              <View style={styles.segmentedWrap}>
                <SegmentedControl
                  key={`seg-note-${activeTheme.primary}`}
                  values={['Lezione', 'Giorno intero']}
                  selectedIndex={targetType === 'lesson' ? 0 : 1}
                  onChange={(e) => {
                    const idx = e.nativeEvent.selectedSegmentIndex;
                    selectTargetType(idx === 0 ? 'lesson' : 'day');
                  }}
                  appearance="dark"
                  tintColor={activeTheme.primary}
                  fontStyle={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: '#a1a1aa',
                  }}
                  activeFontStyle={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: '#ffffff',
                  }}
                  style={styles.nativeSegmented}
                />
              </View>
            )}

            {/* Slider Giorno della Settimana identico a ManualEventModal (Lun-Ven per Lezione, Lun-Dom per Giorno intero) */}
            {isFreeCreation && (
              <View style={styles.lessonPickerSection}>
                <Text style={styles.sectionHeader}>
                  {targetType === 'lesson' ? 'GIORNO E LEZIONE' : 'GIORNO DELLA SETTIMANA'}
                </Text>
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
                              outputRange: [
                                activeTheme.bg || activeTheme.subtle,
                                'rgba(245, 158, 11, 0.22)',
                              ],
                            }),
                            borderColor: weekendPillAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [activeTheme.primary, '#f59e0b'],
                            }),
                            shadowColor: weekendPillAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [activeTheme.primary, '#f59e0b'],
                            }),
                          },
                        ]}
                      />
                    )}

                    {visibleSliderDays.map((w, idx) => {
                      const isItemWeekend = Boolean(w.isWeekend);
                      const inactiveColor = isItemWeekend ? '#d4d4d8' : '#a1a1aa';
                      const textScale = activeIndexAnim.interpolate({
                        inputRange: [w.dayIdx - 1, w.dayIdx, w.dayIdx + 1],
                        outputRange: [1, 1.15, 1],
                        extrapolate: 'clamp',
                      });
                      const textColor = activeIndexAnim.interpolate({
                        inputRange: [w.dayIdx - 1, w.dayIdx, w.dayIdx + 1],
                        outputRange: [inactiveColor, '#ffffff', inactiveColor],
                        extrapolate: 'clamp',
                      });

                      return (
                        <Fragment key={`${targetType}_${w.dayIdx}`}>
                          {targetType === 'day' && idx === 5 && (
                            <View style={styles.dayWeekendDivider} />
                          )}
                          <TouchableOpacity
                            onLayout={(e) => handleSegmentLayout(w.dayIdx, e)}
                            onPress={() => handleSelectPickerDay(w.dayIdx)}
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

                {/* Elenco lezioni stile selezione percorsi auto (CommuterConfigModal) + stile presenze */}
                {targetType === 'lesson' && (
                  (lessonsByDay[pickedDayIdx] || []).length > 0 ? (
                    <View style={styles.pickerLessonsList}>
                      {(lessonsByDay[pickedDayIdx] || []).map((cls, idx) => {
                        const clsTime =
                          cls.startTime && cls.endTime
                            ? `${cls.startTime} - ${cls.endTime}`
                            : cls.startTime || '';
                        const isSel =
                          pickedLesson?.subject === cls.subject &&
                          pickedLesson?.time === clsTime;
                        const subjectColor = cls.isManual
                          ? getManualSubjectColor(cls.subject)
                          : getSubjectColor(cls.subject);
                        return (
                          <Pressable
                            key={`${pickedDayIdx}_${cls.subject}_${clsTime}_${idx}`}
                            style={({ pressed }) => [
                              styles.pickerLessonCard,
                              isSel && {
                                borderColor: `${activeTheme.primary}88`,
                                backgroundColor: `${activeTheme.primary}18`,
                              },
                              pressed && { opacity: 0.82 },
                            ]}
                            onPress={() => handleSelectPickerLesson(cls)}
                          >
                            {/* Barra di accento verticale colore materia (identica alle presenze) */}
                            <View
                              style={[
                                styles.pickerLessonAccentBar,
                                { backgroundColor: subjectColor },
                              ]}
                            />
                            <View style={{ flex: 1, marginHorizontal: 10 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Text
                                  style={styles.pickerLessonSubject}
                                  numberOfLines={1}
                                >
                                  {(cls.subject || '').toUpperCase()}
                                </Text>
                                {cls.isManual && (
                                  <View style={styles.pickerManualBadge}>
                                    <Text style={styles.pickerManualBadgeText}>MANUALE</Text>
                                  </View>
                                )}
                              </View>
                              {Boolean(clsTime) && (
                                <View style={styles.pickerLessonTimeRow}>
                                  <Ionicons
                                    name="time-outline"
                                    size={13}
                                    color="#94a3b8"
                                    style={{ marginRight: 4 }}
                                  />
                                  <Text style={styles.pickerLessonTimeText} numberOfLines={1}>
                                    {clsTime}
                                    {cls.duration ? ` (${cls.duration}h)` : ''}
                                  </Text>
                                </View>
                              )}
                              {cls.room ? (
                                <View style={styles.pickerLessonRoomRow}>
                                  <Ionicons
                                    name="location-outline"
                                    size={12}
                                    color={activeTheme.accent}
                                    style={{ marginRight: 3 }}
                                  />
                                  <Text
                                    style={[
                                      styles.pickerLessonRoomText,
                                      { color: activeTheme.accent },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {cls.room}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            {/* Radio/Check circle identico alla selezione percorsi auto */}
                            <View
                              style={[
                                styles.pickerLessonCheckCircle,
                                isSel && {
                                  borderColor: activeTheme.primary,
                                  backgroundColor: activeTheme.primary,
                                },
                              ]}
                            >
                              {isSel && (
                                <Ionicons name="checkmark" size={14} color="#ffffff" />
                              )}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.pickerEmptyBox}>
                      <Text style={styles.pickerEmptyText}>
                        Nessuna lezione in programma di {DAYS_NAMES[pickedDayIdx]}.
                      </Text>
                    </View>
                  )
                )}
              </View>
            )}

            {/* Header / Badge Contesto Associazione + Selettore Data (anche oltre questa settimana) */}
            <View>
              <Text style={styles.sectionHeader}>ASSOCIAZIONE</Text>
              <View style={styles.contextCardOuter}>
                <View style={styles.contextCardTop}>
                  <View
                    style={[
                      styles.contextIconSquircle,
                      {
                        backgroundColor: activeTheme.subtle,
                        borderColor: activeTheme.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={targetType === 'lesson' ? 'book' : 'calendar'}
                      size={18}
                      color={activeTheme.accent}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.contextTitle} numberOfLines={1}>
                      {targetType === 'lesson'
                        ? lessonSubject || 'Lezione'
                        : formattedDayDate || DAYS_NAMES[dayIndex] || 'Giorno'}
                    </Text>

                    {targetType === 'lesson' ? (
                      <View style={styles.contextMetaRow}>
                        <View style={styles.contextMetaPill}>
                          <Ionicons
                            name="calendar-outline"
                            size={11}
                            color="#94a3b8"
                            style={{ marginRight: 4 }}
                          />
                          <Text style={styles.contextMetaPillText}>
                            {DAYS_NAMES[dayIndex] || 'Giorno'}
                          </Text>
                        </View>
                        {Boolean(lessonTime) && (
                          <View style={styles.contextMetaPill}>
                            <Ionicons
                              name="time-outline"
                              size={11}
                              color="#94a3b8"
                              style={{ marginRight: 4 }}
                            />
                            <Text style={styles.contextMetaPillText}>{lessonTime}</Text>
                          </View>
                        )}
                        {Boolean(lessonRoom) && (
                          <View style={styles.contextMetaPill}>
                            <Ionicons
                              name="location-outline"
                              size={11}
                              color="#94a3b8"
                              style={{ marginRight: 4 }}
                            />
                            <Text style={styles.contextMetaPillText}>
                              {lessonRoom.toLowerCase().startsWith('aula')
                                ? lessonRoom
                                : `Aula ${lessonRoom}`}
                            </Text>
                          </View>
                        )}
                      </View>
                    ) : (
                      <View style={styles.contextMetaRow}>
                        <View style={styles.contextMetaPill}>
                          <Ionicons
                            name="time-outline"
                            size={11}
                            color="#94a3b8"
                            style={{ marginRight: 4 }}
                          />
                          <Text style={styles.contextMetaPillText}>Intera giornata</Text>
                        </View>
                        {dayRelativeBadge && (
                          <View style={styles.contextMetaPill}>
                            <Ionicons
                              name="sparkles-outline"
                              size={11}
                              color={activeTheme.accent}
                              style={{ marginRight: 4 }}
                            />
                            <Text
                              style={[
                                styles.contextMetaPillText,
                                { color: activeTheme.accent, fontWeight: '600' },
                              ]}
                            >
                              {dayRelativeBadge}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                </View>

                {/* Selettore Data nativo: su iOS per "Lezione" apre UICalendarView con giorni non validi opacizzati e disabilitati */}
                <View style={styles.contextDateRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.contextDateLabel}>Data</Text>
                    <Text style={styles.contextDateSub} numberOfLines={1}>
                      {formattedDayDate || formatReminderTargetPretty(selectedNoteDate)}
                    </Text>
                  </View>
                  {canUseNativeRestrictedCalendar ? (
                    <View ref={datePillAnchorRef} collapsable={false}>
                      <TouchableOpacity
                        style={styles.nativeCalendarDatePill}
                        onPress={handleOpenNativeRestrictedCalendar}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Seleziona data della lezione"
                      >
                        <Text
                          style={[
                            styles.nativeCalendarDatePillText,
                            isCalendarPopoverOpen && { color: activeTheme.primary },
                          ]}
                        >
                          {formatCompactDatePill(selectedNoteDate)}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.contextDatePickerWrap}>
                      <DateTimePicker
                        key={`note_date_${datePickerKey}`}
                        value={selectedNoteDate}
                        mode="date"
                        display={Platform.OS === 'ios' ? 'compact' : 'default'}
                        locale="it_IT"
                        themeVariant="dark"
                        accentColor={activeTheme.primary}
                        onValueChange={handleNoteDateChange}
                        style={styles.contextDatePickerControl}
                      />
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* Sezione Contenuto Nota (Stile Inset Apple Notes) */}
            <View>
              <Text style={styles.sectionHeader}>CONTENUTO NOTA</Text>
              <View style={styles.cardSection}>
                <TextInput
                  style={styles.titleInput}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Titolo (opzionale)"
                  placeholderTextColor="#71717a"
                  maxLength={60}
                  returnKeyType="next"
                />

                <View style={styles.hairlineDivider} />

                <TextInput
                  style={styles.contentInput}
                  value={content}
                  onChangeText={setContent}
                  placeholder="Scrivi qui i tuoi appunti, compiti o cose da ricordare..."
                  placeholderTextColor="#71717a"
                  multiline
                  numberOfLines={5}
                  textAlignVertical="top"
                />
              </View>
            </View>

            {/* Sezione Avvisi */}
            <View>
              <Text style={styles.sectionHeader}>AVVISO</Text>
              <View style={styles.cardSection}>
                <View style={styles.switchRow}>
                  <View
                    style={[
                      styles.switchIconSquircle,
                      {
                        backgroundColor: activeTheme.subtle,
                        borderColor: activeTheme.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name="notifications"
                      size={17}
                      color={activeTheme.accent}
                    />
                  </View>
                  <View style={{ marginLeft: 12, flex: 1 }}>
                    <Text style={styles.switchTitle}>Attiva avviso</Text>
                    <Text style={styles.switchSubtitle}>
                      Notifica automatica in calendario
                    </Text>
                  </View>
                  <Switch
                    value={reminderEnabled}
                    onValueChange={toggleReminder}
                    trackColor={{ false: '#39393d', true: activeTheme.primary }}
                    thumbColor="#ffffff"
                    ios_backgroundColor="#39393d"
                  />
                </View>

                {reminderEnabled && (
                  <View style={styles.reminderExpandedContent}>
                    <View style={styles.hairlineDivider} />

                    {/* Selettore Giorno/Data Promemoria (con Apple native compact DatePicker) */}
                    <View style={styles.datePickerRow}>
                      <View
                        style={[
                          styles.rowIconSquircle,
                          {
                            backgroundColor: activeTheme.subtle,
                            borderColor: activeTheme.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="calendar-outline"
                          size={16}
                          color={activeTheme.accent}
                        />
                      </View>
                      <View style={styles.pickerTextColumn}>
                        <Text style={styles.pickerRowTitle} numberOfLines={1}>
                          Data avviso
                        </Text>
                        <Text style={styles.pickerRowSubtitle} numberOfLines={1}>
                          {formatReminderTargetPretty(reminderTargetDate)}
                        </Text>
                      </View>
                      <View style={styles.datePickerWrapper}>
                        <DateTimePicker
                          value={reminderTargetDate}
                          mode="date"
                          display={Platform.OS === 'ios' ? 'compact' : 'default'}
                          locale="it_IT"
                          themeVariant="dark"
                          accentColor={activeTheme.primary}
                          onValueChange={handleReminderDateChange}
                          style={styles.datePickerControl}
                        />
                      </View>
                    </View>

                    <Text style={styles.cardSubHeader}>QUANDO AVVISARE</Text>
                    <View style={styles.presetsGrid}>
                      {(targetType === 'lesson'
                        ? LESSON_REMINDER_PRESETS
                        : DAY_REMINDER_PRESETS
                      ).map((preset) => {
                        const isSelected = reminderPresets.includes(preset.id);
                        return (
                          <TouchableOpacity
                            key={preset.id}
                            style={[
                              styles.presetPill,
                              targetType === 'day' && styles.presetPillWide,
                              isSelected && [
                                styles.presetPillActive,
                                {
                                  backgroundColor: `${activeTheme.primary}25`,
                                  borderColor: activeTheme.primary,
                                  shadowColor: activeTheme.primary,
                                },
                              ],
                            ]}
                            onPress={() => togglePreset(preset.id)}
                            activeOpacity={0.7}
                          >
                            <Text
                              style={[
                                styles.presetPillText,
                                isSelected && {
                                  color: activeTheme.accent,
                                  fontWeight: '700',
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {preset.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {targetType === 'lesson' && reminderPresets.includes('custom') && (
                      <View style={styles.timePickerRow}>
                        <View
                          style={[
                            styles.rowIconSquircle,
                            {
                              backgroundColor: activeTheme.subtle,
                              borderColor: activeTheme.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name="time-outline"
                            size={16}
                            color={activeTheme.accent}
                          />
                        </View>
                        <View style={styles.pickerTextColumn}>
                          <Text style={styles.pickerRowTitle} numberOfLines={1}>
                            Orario personalizzato
                          </Text>
                          <Text style={styles.pickerRowSubtitle} numberOfLines={1}>
                            Ora esatta notifica
                          </Text>
                        </View>
                        <View style={styles.timePickerWrapper}>
                          <DateTimePicker
                            value={customTimeDate}
                            mode="time"
                            display={Platform.OS === 'ios' ? 'compact' : 'default'}
                            locale="it_IT"
                            themeVariant="dark"
                            accentColor={activeTheme.primary}
                            onValueChange={handleCustomTimeChange}
                            style={styles.timePickerControl}
                          />
                        </View>
                      </View>
                    )}

                    {reminderPreviewText ? (
                      <View
                        style={[
                          styles.previewNoticeCard,
                          {
                            backgroundColor: activeTheme.subtle,
                            borderColor: activeTheme.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="notifications-outline"
                          size={14}
                          color={activeTheme.accent}
                          style={{ marginRight: 8 }}
                        />
                        <Text
                          style={[
                            styles.previewNoticeText,
                            { color: activeTheme.accent },
                          ]}
                        >
                          {reminderDisplayIsos.length > 1 ? 'Avvisi: ' : 'Avviso: '}
                          {reminderPreviewText}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                )}
              </View>
            </View>

            {/* Pulsante Elimina Callstack Liquid Glass in basso se in modifica */}
            {noteToEdit && (
              <View style={styles.deleteSection}>
                <NativeActionButton
                  label="Elimina nota"
                  accentColor="#ef4444"
                  glow={true}
                  glowColor="rgba(239, 68, 68, 0.4)"
                  onPress={handleDelete}
                  icon={
                    <Ionicons
                      name="trash-outline"
                      size={17}
                      color="#ffffff"
                      style={{ marginRight: 6 }}
                    />
                  }
                  style={{ width: '100%', height: 48, borderRadius: 24 }}
                  pillStyle={{ height: 48, borderRadius: 24 }}
                  textStyle={{ fontSize: 15, fontWeight: '700', color: '#ffffff' }}
                />
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </NativeSheetModal>
  );
};

export const NoteEditModal: React.FC<NoteEditModalProps> = (props) => {
  if (!props.visible) return null;
  const formKey =
    props.noteToEdit?.id ||
    (props.initialLesson
      ? `l-${props.initialLesson.subject}-${props.initialLesson.dateStr || ''}`
      : props.initialDay
      ? `d-${props.initialDay.dayIndex}-${props.initialDay.dateStr || ''}`
      : 'new');
  return <NoteEditForm key={formKey} {...props} />;
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  container: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 48,
    gap: 14,
  },

  /* Segmented Bar Tipologia */
  segmentedWrap: {
    marginBottom: 14,
  },
  nativeSegmented: {
    height: 36,
    width: '100%',
  },
  lessonPickerSection: {
    marginBottom: 14,
  },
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
  pickerLessonsList: {
    marginTop: 10,
    gap: 8,
  },
  pickerLessonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1c1c1e',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pickerLessonCheckCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerLessonAccentBar: {
    width: 3.5,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  pickerLessonSubject: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  pickerManualBadge: {
    backgroundColor: 'rgba(249, 115, 22, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.35)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 6,
  },
  pickerManualBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#f97316',
  },
  pickerLessonTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  pickerLessonTimeText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '500',
  },
  pickerLessonRoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  pickerLessonRoomText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  pickerEmptyBox: {
    marginTop: 10,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  pickerEmptyText: {
    color: '#8e8e93',
    fontSize: 12.5,
    textAlign: 'center',
  },
  contextCardOuter: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginBottom: 18,
    overflow: 'hidden',
  },
  contextCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
  },
  contextDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  contextDateLabel: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '600',
  },
  contextDateSub: {
    color: '#94a3b8',
    fontSize: 11.5,
    marginTop: 1,
  },
  contextDatePickerWrap: {
    width: 136,
    height: 36,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  contextDatePickerControl: {
    width: 136,
    height: 36,
  },
  nativeCalendarDatePill: {
    backgroundColor: 'rgba(118, 118, 128, 0.24)',
    paddingHorizontal: 13,
    paddingVertical: 6,
    minHeight: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeCalendarDatePillText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  typeSelectorRow: {
    flexDirection: 'row',
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    padding: 3,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginBottom: 2,
  },
  typeSelectorBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: CARD_RADIUS.cardInner,
  },
  typeSelectorBtnActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 5,
    elevation: 3,
  },
  typeSelectorText: {
    color: '#94a3b8',
    fontSize: 12.5,
    fontWeight: '600',
  },
  typeSelectorTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },

  /* Sezione Titoli iOS */
  sectionHeader: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#8e8e93',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    marginLeft: 6,
  },

  /* Card Contesto Associazione */
  contextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    padding: 13,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  contextIconSquircle: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginRight: 12,
  },
  contextTitle: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  contextMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  contextMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  contextMetaPillText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '500',
  },

  /* Sezione Card Base (Stile Inset iOS) */
  cardSection: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: 'hidden',
  },

  /* Input Note Stile Apple Notes */
  titleInput: {
    color: '#ffffff',
    fontSize: 16.5,
    fontWeight: '600',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  contentInput: {
    color: '#e4e4e7',
    fontSize: 15,
    lineHeight: 22,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    minHeight: 110,
  },
  hairlineDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginHorizontal: 16,
  },

  /* Riga Switch Promemoria */
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  switchIconSquircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  switchTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  switchSubtitle: {
    color: '#8e8e93',
    fontSize: 12,
    marginTop: 2,
  },

  /* Contenuto Espanso Promemoria */
  reminderExpandedContent: {
    paddingBottom: 14,
    gap: 10,
  },
  cardSubHeader: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#71717a',
    letterSpacing: 0.6,
    marginTop: 4,
    marginLeft: 16,
    textTransform: 'uppercase',
  },

  /* Griglia Preset Orari: 4 elementi per riga */
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 14,
  },
  presetPill: {
    flexBasis: '23%',
    flexGrow: 1,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  presetPillWide: {
    flexBasis: '47%',
  },
  presetPillActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 3,
  },
  presetPillText: {
    fontSize: 11.5,
    color: '#94a3b8',
    fontWeight: '600',
  },

  /* Righe Tabellari Inset iOS per Selettori (DatePicker & TimePicker) */
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  timePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  rowIconSquircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  pickerTextColumn: {
    marginLeft: 12,
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    marginRight: 8,
    justifyContent: 'center',
  },
  pickerRowTitle: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '600',
  },
  pickerRowSubtitle: {
    color: '#8e8e93',
    fontSize: 12,
    marginTop: 2,
  },
  datePickerWrapper: {
    width: Platform.OS === 'ios' ? 120 : 130,
    height: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
  },
  datePickerControl: {
    width: Platform.OS === 'ios' ? 120 : 130,
    height: 36,
  },
  timePickerWrapper: {
    width: Platform.OS === 'ios' ? 90 : 100,
    height: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
  },
  timePickerControl: {
    width: Platform.OS === 'ios' ? 90 : 100,
    height: 36,
  },

  /* Avviso Data/Ora Calcolata */
  previewNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: CARD_RADIUS.cardInner,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginHorizontal: 14,
    borderWidth: 1,
  },
  previewNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },

  /* Sezione Elimina */
  deleteSection: {
    marginTop: 6,
    paddingBottom: 6,
  },
});
