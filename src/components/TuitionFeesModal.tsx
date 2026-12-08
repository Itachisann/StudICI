import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Reanimated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NativeSheetModal } from './NativeSheetModal';
import { useTheme } from '../context/ThemeContext';
import {
  CARD_RADIUS,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
} from '../constants/theme';
import {
  computeReminderDateFromDaysBefore,
  DEFAULT_INSTALLMENT_DAYS_BEFORE,
  diffDaysFromTodayIso,
  ensureDefaultInstallmentAlerts,
  fetchTuitionFees,
  getTuitionSummary,
  SAPIENZA_TUITION_URL,
  setTuitionItemReminders,
  toggleTuitionItemPaid,
  TuitionFeesData,
  TuitionGuideSection,
  TuitionPaymentItem,
  TuitionUserItemState,
  TuitionUserStateMap,
} from '../utils/tuitionFees';

interface TuitionFeesModalProps {
  visible: boolean;
  onClose: () => void;
  data: TuitionFeesData | null;
  userState: TuitionUserStateMap;
  onDataUpdated?: (data: TuitionFeesData) => void;
  onUserStateUpdated?: (state: TuitionUserStateMap) => void;
}

// Preset nativi di Apple Calendario per eventi "Tutto il giorno" (ore 09:00)
const REMINDER_PRESETS: { daysBefore: number; label: string }[] = [
  { daysBefore: 0, label: 'Giorno stesso' },
  { daysBefore: 1, label: '1 giorno prima' },
  { daysBefore: 2, label: '2 giorni prima' },
  { daysBefore: 7, label: '1 settimana prima' },
];

const FULL_MONTH_NAMES_CAP = [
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

const LAYOUT_SPRING = LinearTransition.duration(220).easing(
  Easing.out(Easing.cubic)
);

function formatAlertDatesCompact(state?: TuitionUserItemState): string {
  if (!state) return '';
  const isos =
    state.reminderDatesIso && state.reminderDatesIso.length > 0
      ? state.reminderDatesIso
      : state.reminderDateIso
      ? [state.reminderDateIso]
      : [];
  const dates = isos
    .map((iso) => new Date(iso))
    .filter((d) => !isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  if (dates.length === 0) return '';
  if (dates.length === 1) {
    const d = dates[0];
    return `${d.getDate()} ${FULL_MONTH_NAMES_CAP[d.getMonth()]}`;
  }
  const sameMonth = dates.every((d) => d.getMonth() === dates[0].getMonth());
  if (sameMonth) {
    return `${dates.map((d) => d.getDate()).join(', ')} ${FULL_MONTH_NAMES_CAP[dates[0].getMonth()]}`;
  }
  return dates
    .map((d) => `${d.getDate()} ${FULL_MONTH_NAMES_CAP[d.getMonth()].slice(0, 3)}`)
    .join(', ');
}

function formatAlertDatesPreview(dueDateIso: string, daysBeforeList: number[]): string {
  const sorted = [...daysBeforeList].sort((a, b) => b - a);
  const dates = sorted
    .map((days) => computeReminderDateFromDaysBefore(dueDateIso, days, 9, 0))
    .filter((d) => !isNaN(d.getTime()));
  if (dates.length === 0) return '';
  return dates
    .map((d) => `${d.getDate()} ${FULL_MONTH_NAMES_CAP[d.getMonth()]}`)
    .join(', ');
}

function getGuideIcon(
  category: TuitionGuideSection['category']
): keyof typeof Ionicons.glyphMap {
  switch (category) {
    case 'notice':
      return 'megaphone-outline';
    case 'exemptions':
      return 'ribbon-outline';
    case 'isee':
      return 'calculator-outline';
    case 'payment':
      return 'card-outline';
    case 'amounts':
      return 'cash-outline';
    default:
      return 'document-text-outline';
  }
}

const AnimatedCheckCircle: React.FC<{
  checked: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}> = ({ checked, onPress, accessibilityLabel }) => {
  const isFirstRender = useRef(true);
  const scale = useSharedValue(1);
  const checkScale = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    checkScale.value = withTiming(checked ? 1 : 0, {
      duration: 160,
      easing: Easing.out(Easing.cubic),
    });
    scale.value = withSequence(
      withTiming(0.88, { duration: 65, easing: Easing.out(Easing.quad) }),
      withTiming(1.04, { duration: 95, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 95, easing: Easing.out(Easing.quad) })
    );
  }, [checked, checkScale, scale]);

  const outerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    opacity: checkScale.value,
    transform: [{ scale: checkScale.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <Reanimated.View
        style={[
          styles.checkButton,
          checked ? styles.checkButtonChecked : styles.checkButtonUnchecked,
          outerStyle,
        ]}
      >
        <Reanimated.View style={iconStyle}>
          <Ionicons name="checkmark" size={16} color="#ffffff" />
        </Reanimated.View>
      </Reanimated.View>
    </Pressable>
  );
};

const AnimatedProgressBar: React.FC<{
  ratio: number;
  fillColor: string;
}> = ({ ratio, fillColor }) => {
  const progress = useSharedValue(Math.max(0, Math.min(1, ratio)));

  useEffect(() => {
    progress.value = withTiming(Math.max(0, Math.min(1, ratio)), {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
  }, [progress, ratio]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progress.value * 1000) / 10}%`,
  }));

  return (
    <View style={styles.progressTrack}>
      <Reanimated.View
        style={[
          styles.progressFill,
          {
            backgroundColor: fillColor,
            shadowColor: fillColor,
          },
          fillStyle,
        ]}
      />
    </View>
  );
};

export const TuitionFeesModal: React.FC<TuitionFeesModalProps> = ({
  visible,
  onClose,
  data,
  userState,
  onDataUpdated,
  onUserStateUpdated,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [expandedGuides, setExpandedGuides] = useState<Record<string, boolean>>({});
  const [guidesSectionOpen, setGuidesSectionOpen] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [draftDaysBeforeList, setDraftDaysBeforeList] = useState<number[]>([]);
  const [savingReminderId, setSavingReminderId] = useState<string | null>(null);

  // Attiva di default gli avvisi 1 e 2 giorni prima sulle rate future non ancora configurate/pagate
  useEffect(() => {
    if (!visible || !data) return;
    let active = true;
    ensureDefaultInstallmentAlerts(data)
      .then((next) => {
        if (active) onUserStateUpdated?.(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible, data, onUserStateUpdated]);

  const summary = useMemo(
    () => getTuitionSummary(data, userState),
    [data, userState]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchTuitionFees(true);
      if (fresh && onDataUpdated) {
        onDataUpdated(fresh);
      }
    } finally {
      setRefreshing(false);
    }
  }, [onDataUpdated]);

  const handleTogglePaid = useCallback(
    async (item: TuitionPaymentItem) => {
      if (!data) return;
      const next = await toggleTuitionItemPaid(item, data.academicYear);
      if (editingReminderId === item.id && next[item.id]?.paid) {
        setEditingReminderId(null);
      }
      onUserStateUpdated?.(next);
    },
    [data, editingReminderId, onUserStateUpdated]
  );

  const toggleDetails = useCallback((id: string) => {
    setExpandedDetails((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const toggleGuide = useCallback((id: string) => {
    setExpandedGuides((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const toggleGuidesSection = useCallback(() => {
    setGuidesSectionOpen((prev) => !prev);
  }, []);

  const openReminderEditor = useCallback(
    (item: TuitionPaymentItem) => {
      if (editingReminderId === item.id) {
        setEditingReminderId(null);
        return;
      }
      const existing = userState[item.id];
      const existingList =
        existing?.reminderEnabled &&
        existing.reminderDaysBeforeList &&
        existing.reminderDaysBeforeList.length > 0
          ? existing.reminderDaysBeforeList.filter((d) =>
              REMINDER_PRESETS.some((p) => p.daysBefore === d)
            )
          : existing?.reminderEnabled &&
            typeof existing.reminderDaysBefore === 'number' &&
            REMINDER_PRESETS.some((p) => p.daysBefore === existing.reminderDaysBefore)
          ? [existing.reminderDaysBefore]
          : [];

      if (existingList.length > 0) {
        setDraftDaysBeforeList(existingList);
        setEditingReminderId(item.id);
        return;
      }

      // Default: 1 e 2 giorni prima (filtrando eventuali date già trascorse)
      const futureDefaults = DEFAULT_INSTALLMENT_DAYS_BEFORE.filter(
        (d) =>
          computeReminderDateFromDaysBefore(item.dueDate, d, 9, 0).getTime() >
          Date.now() + 60_000
      );
      if (futureDefaults.length > 0) {
        setDraftDaysBeforeList(futureDefaults);
      } else {
        const firstValid =
          [0, 1, 2, 7].find(
            (d) =>
              computeReminderDateFromDaysBefore(item.dueDate, d, 9, 0).getTime() >
              Date.now() + 60_000
          ) ?? 0;
        setDraftDaysBeforeList([firstValid]);
      }
      setEditingReminderId(item.id);
    },
    [editingReminderId, userState]
  );

  const toggleReminderPreset = useCallback(
    (item: TuitionPaymentItem, daysBefore: number) => {
      const dt = computeReminderDateFromDaysBefore(item.dueDate, daysBefore, 9, 0);
      if (dt.getTime() <= Date.now()) {
        Alert.alert(
          'Data già trascorsa',
          'Questo anticipo cade nel passato. Scegli un altro preset.'
        );
        return;
      }
      setDraftDaysBeforeList((prev) => {
        if (prev.includes(daysBefore)) {
          if (prev.length <= 1) return prev; // mantiene almeno un avviso selezionato
          return prev.filter((d) => d !== daysBefore);
        }
        return [...prev, daysBefore].sort((a, b) => b - a);
      });
    },
    []
  );

  const saveReminder = useCallback(
    async (item: TuitionPaymentItem) => {
      if (!data) return;
      if (draftDaysBeforeList.length === 0) {
        Alert.alert('Seleziona almeno un avviso', 'Scegli almeno un preset prima di confermare.');
        return;
      }
      setSavingReminderId(item.id);
      try {
        const res = await setTuitionItemReminders(
          item,
          data.academicYear,
          true,
          draftDaysBeforeList
        );
        onUserStateUpdated?.(res.state);
        if (!res.ok) {
          Alert.alert('Avviso non attivato', res.reason || 'Riprova più tardi.');
        } else {
          setEditingReminderId(null);
        }
      } finally {
        setSavingReminderId(null);
      }
    },
    [data, draftDaysBeforeList, onUserStateUpdated]
  );

  const removeReminder = useCallback(
    async (item: TuitionPaymentItem) => {
      if (!data) return;
      setSavingReminderId(item.id);
      try {
        const res = await setTuitionItemReminders(item, data.academicYear, false);
        onUserStateUpdated?.(res.state);
        setEditingReminderId(null);
      } finally {
        setSavingReminderId(null);
      }
    },
    [data, onUserStateUpdated]
  );

  const progressRatio =
    summary.totalInstallments > 0
      ? summary.paidInstallments / summary.totalInstallments
      : 0;

  const heroAccent =
    summary.badgeTone === 'success'
      ? '#10b981'
      : summary.badgeTone === 'danger'
      ? '#ef4444'
      : summary.badgeTone === 'warning'
      ? '#f59e0b'
      : theme.accent;

  const getItemBadge = (item: TuitionPaymentItem, paid: boolean) => {
    if (paid) {
      return {
        text: item.category === 'isee' ? 'Verificato' : 'Pagata',
        color: '#34d399',
        bg: 'rgba(16, 185, 129, 0.16)',
        border: 'rgba(16, 185, 129, 0.4)',
        glow: '#10b981',
      };
    }
    const diff = diffDaysFromTodayIso(item.dueDate);
    if (diff < 0) {
      return {
        text: 'Scaduta',
        color: '#f87171',
        bg: 'rgba(239, 68, 68, 0.16)',
        border: 'rgba(239, 68, 68, 0.42)',
        glow: '#ef4444',
      };
    }
    if (diff === 0) {
      return {
        text: 'Oggi',
        color: '#f87171',
        bg: 'rgba(239, 68, 68, 0.16)',
        border: 'rgba(239, 68, 68, 0.42)',
        glow: '#ef4444',
      };
    }
    if (diff <= 10) {
      return {
        text: `Tra ${diff}g`,
        color: '#fbbf24',
        bg: 'rgba(245, 158, 11, 0.16)',
        border: 'rgba(245, 158, 11, 0.42)',
        glow: '#f59e0b',
      };
    }
    return {
      text: `Tra ${diff}g`,
      color: theme.accent,
      bg: `${theme.primary}22`,
      border: `${theme.primary}66`,
      glow: theme.primary,
    };
  };

  return (
    <NativeSheetModal
      visible={visible}
      onClose={onClose}
      title="Rate e contributi"
      backgroundColor={UNIFORM_MODAL_BG}
    >
      <View collapsable={false} style={styles.container}>
        {!data ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.loadingText}>
              Carico le scadenze ufficiali Sapienza...
            </Text>
          </View>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 56, 84) },
            ]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }
          >
            {/* Hero Riepilogo */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View
                  style={[
                    styles.heroIconBox,
                    {
                      backgroundColor: `${heroAccent}22`,
                      borderColor: `${heroAccent}44`,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      summary.badgeTone === 'success'
                        ? 'checkmark-circle-outline'
                        : 'card-outline'
                    }
                    size={22}
                    color={heroAccent}
                  />
                </View>
                <View style={styles.heroTextCol}>
                  <View style={styles.heroBadgeRow}>
                    <Text style={[styles.heroEyebrow, { color: heroAccent }]}>
                      CONTRIBUTI SAPIENZA
                    </Text>
                    <View style={styles.ayPill}>
                      <Text style={styles.ayPillText}>A.A. {data.academicYear}</Text>
                    </View>
                  </View>
                  <Text style={styles.heroTitle}>
                    {summary.totalInstallments > 0
                      ? summary.paidInstallments === summary.totalInstallments
                        ? 'Tutte le rate pagate'
                        : `${summary.paidInstallments} su ${summary.totalInstallments} rate pagate`
                      : 'Scadenze contributi'}
                  </Text>
                  <Text style={styles.heroSub} numberOfLines={2}>
                    {summary.nextUnpaidItem
                      ? `Prossima: ${summary.nextUnpaidItem.item.title} · ${summary.nextUnpaidItem.item.dueDisplay}`
                      : 'Nessuna scadenza pendente'}
                  </Text>
                </View>
              </View>

              {summary.totalInstallments > 0 && (
                <AnimatedProgressBar
                  ratio={progressRatio}
                  fillColor={progressRatio >= 1 ? '#10b981' : theme.primary}
                />
              )}

              <View style={styles.heroFooterRow}>
                <Ionicons
                  name={
                    summary.activeRemindersCount > 0
                      ? 'notifications-outline'
                      : 'checkmark-done-outline'
                  }
                  size={14}
                  color="#8e8e93"
                />
                <Text style={styles.heroFooterText}>
                  {summary.activeRemindersCount > 0
                    ? `${summary.activeRemindersCount} ${
                        summary.activeRemindersCount === 1
                          ? 'avviso attivo'
                          : 'avvisi attivi'
                      } · Tocca il check per aggiornare lo stato`
                    : 'Tocca il check a sinistra per segnare i pagamenti effettuati'}
                </Text>
              </View>
            </View>

            {/* Lista Rate e Scadenze */}
            <Text style={styles.sectionHeader}>RATE E SCADENZE</Text>
            <View style={styles.itemsStack}>
              {data.items.map((item) => {
                const state = userState[item.id];
                const isPaid = Boolean(state?.paid);
                const hasReminder = Boolean(state?.reminderEnabled && !isPaid);
                const isDetailsOpen = Boolean(expandedDetails[item.id]);
                const isReminderOpen = editingReminderId === item.id;
                const isSavingRem = savingReminderId === item.id;
                const badge = getItemBadge(item, isPaid);

                return (
                  <Reanimated.View
                    key={item.id}
                    layout={LAYOUT_SPRING}
                    style={[
                      styles.itemCard,
                      isPaid && styles.itemCardPaid,
                    ]}
                  >
                    {/* Riga principale: Check animato + Info + Pill stato */}
                    <View style={styles.itemMainRow}>
                      <AnimatedCheckCircle
                        checked={isPaid}
                        onPress={() => handleTogglePaid(item)}
                        accessibilityLabel={
                          isPaid
                            ? `Segna ${item.title} come non pagata`
                            : `Segna ${item.title} come pagata`
                        }
                      />

                      <TouchableOpacity
                        style={styles.itemInfoCol}
                        activeOpacity={0.75}
                        onPress={() => toggleDetails(item.id)}
                      >
                        <View style={styles.itemTitleRow}>
                          <Text
                            style={[
                              styles.itemTitle,
                              isPaid && styles.itemTitlePaid,
                            ]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          {item.percentageLabel ? (
                            <View style={styles.pctBadge}>
                              <Text style={styles.pctBadgeText}>
                                {item.percentageLabel.split(' ')[0]}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.itemDateText,
                            isPaid && styles.itemDateTextPaid,
                          ]}
                        >
                          Scadenza: {item.dueDisplay}
                        </Text>
                        {item.proroguedFromDisplay && !isPaid ? (
                          <Text style={styles.prorogaHint}>
                            Prorogata dal {item.proroguedFromDisplay}
                          </Text>
                        ) : null}
                      </TouchableOpacity>

                      <View
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: badge.bg,
                            borderColor: badge.border,
                            shadowColor: badge.glow,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.statusPillText, { color: badge.color }]}
                        >
                          {badge.text}
                        </Text>
                      </View>
                    </View>

                    {/* Footer card: scritta cliccabile Dettagli (stile Manifestazioni) + Pill Avviso */}
                    <View style={styles.itemFooterRow}>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => toggleDetails(item.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                        style={styles.expandActionRow}
                      >
                        <Text
                          style={[
                            styles.expandActionText,
                            { color: isPaid ? '#8e8e93' : theme.accent },
                          ]}
                        >
                          {isDetailsOpen ? 'Nascondi dettagli' : 'Mostra dettagli'}
                        </Text>
                        <Ionicons
                          name={isDetailsOpen ? 'chevron-up' : 'chevron-down'}
                          size={13}
                          color={isPaid ? '#8e8e93' : theme.accent}
                        />
                      </TouchableOpacity>

                      {!isPaid && (
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={() => openReminderEditor(item)}
                          style={[
                            styles.reminderPill,
                            (hasReminder || isReminderOpen) && [
                              styles.reminderPillActive,
                              {
                                backgroundColor: `${theme.primary}25`,
                                borderColor: theme.primary,
                                shadowColor: theme.primary,
                              },
                            ],
                          ]}
                        >
                          <Ionicons
                            name={
                              hasReminder
                                ? 'notifications'
                                : 'notifications-outline'
                            }
                            size={12.5}
                            color={
                              hasReminder || isReminderOpen
                                ? theme.accent
                                : '#94a3b8'
                            }
                          />
                          <Text
                            style={[
                              styles.reminderPillText,
                              (hasReminder || isReminderOpen) && {
                                color: theme.accent,
                                fontWeight: '700',
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {hasReminder
                              ? formatAlertDatesCompact(state)
                              : 'Aggiungi avviso'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {/* Editor Avviso inline con multi-selezione preset tutto il giorno */}
                    {isReminderOpen && !isPaid && (
                      <Reanimated.View
                        entering={FadeIn.duration(180)}
                        exiting={FadeOut.duration(120)}
                        layout={LAYOUT_SPRING}
                        style={styles.reminderPanel}
                      >
                        <Text style={styles.reminderPanelLabel}>
                          QUANDO AVVISARE
                        </Text>

                        <View style={styles.presetsGrid}>
                          {REMINDER_PRESETS.map((p) => {
                            const presetDt = computeReminderDateFromDaysBefore(
                              item.dueDate,
                              p.daysBefore,
                              9,
                              0
                            );
                            const isPast = presetDt.getTime() <= Date.now();
                            const isSelected = draftDaysBeforeList.includes(
                              p.daysBefore
                            );
                            return (
                              <TouchableOpacity
                                key={p.daysBefore}
                                disabled={isPast || isSavingRem}
                                activeOpacity={0.72}
                                onPress={() =>
                                  toggleReminderPreset(item, p.daysBefore)
                                }
                                style={[
                                  styles.presetPill,
                                  isSelected && [
                                    styles.presetPillActive,
                                    {
                                      backgroundColor: `${theme.primary}25`,
                                      borderColor: theme.primary,
                                      shadowColor: theme.primary,
                                    },
                                  ],
                                  isPast && styles.presetPillDisabled,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.presetPillText,
                                    isSelected && {
                                      color: theme.accent,
                                      fontWeight: '700',
                                    },
                                    isPast && styles.presetPillTextDisabled,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {p.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        {/* Anteprima avviso/avvisi (senza orario né scritta calendario) */}
                        {draftDaysBeforeList.length > 0 && (
                          <View
                            style={[
                              styles.previewNoticeCard,
                              {
                                backgroundColor: theme.subtle,
                                borderColor: theme.border,
                              },
                            ]}
                          >
                            <Ionicons
                              name="notifications-outline"
                              size={14}
                              color={theme.accent}
                              style={{ marginRight: 8 }}
                            />
                            <Text
                              style={[
                                styles.previewNoticeText,
                                { color: theme.accent },
                              ]}
                            >
                              {draftDaysBeforeList.length > 1
                                ? 'Avvisi: '
                                : 'Avviso: '}
                              {formatAlertDatesPreview(
                                item.dueDate,
                                draftDaysBeforeList
                              )}
                            </Text>
                          </View>
                        )}

                        <View style={styles.reminderButtonsRow}>
                          <TouchableOpacity
                            disabled={isSavingRem}
                            activeOpacity={0.8}
                            onPress={() => saveReminder(item)}
                            style={[
                              styles.saveReminderBtn,
                              {
                                backgroundColor: theme.primary,
                                shadowColor: theme.primary,
                              },
                            ]}
                          >
                            {isSavingRem ? (
                              <ActivityIndicator size="small" color="#ffffff" />
                            ) : (
                              <>
                                <Ionicons
                                  name="notifications-outline"
                                  size={14}
                                  color="#ffffff"
                                />
                                <Text style={styles.saveReminderBtnText}>
                                  Imposta avviso
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>

                          {hasReminder && (
                            <TouchableOpacity
                              disabled={isSavingRem}
                              activeOpacity={0.75}
                              onPress={() => removeReminder(item)}
                              style={styles.removeReminderBtn}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={14}
                                color="#f87171"
                              />
                              <Text style={styles.removeReminderBtnText}>
                                Rimuovi
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </Reanimated.View>
                    )}

                    {/* Descrizione riorganizzata opzionale + Sanzioni per ritardo */}
                    {isDetailsOpen && (
                      <Reanimated.View
                        entering={FadeIn.duration(180)}
                        exiting={FadeOut.duration(120)}
                        layout={LAYOUT_SPRING}
                        style={styles.detailsPanel}
                      >
                        {item.descriptionBullets.map((b, idx) => (
                          <View key={idx} style={styles.bulletRow}>
                            <View
                              style={[
                                styles.bulletDot,
                                { backgroundColor: theme.accent },
                              ]}
                            />
                            <Text style={styles.bulletText}>{b}</Text>
                          </View>
                        ))}

                        {item.penalties.length > 0 && (
                          <View style={styles.penaltiesBox}>
                            <View style={styles.penaltiesHeader}>
                              <Ionicons
                                name="warning-outline"
                                size={13.5}
                                color="#fbbf24"
                              />
                              <Text style={styles.penaltiesTitle}>
                                Sanzioni per pagamento in ritardo
                              </Text>
                            </View>
                            {item.penalties.map((pen, idx) => (
                              <Text key={idx} style={styles.penaltyLine}>
                                •{' '}
                                <Text style={styles.penaltyStrong}>
                                  {pen.label}
                                </Text>{' '}
                                dal {pen.fromDisplay}
                                {pen.detail ? ` — ${pen.detail}` : ''}
                              </Text>
                            ))}
                          </View>
                        )}

                        {item.links.length > 0 && (
                          <View style={styles.linksRow}>
                            {item.links.map((lk, idx) => (
                              <TouchableOpacity
                                key={idx}
                                activeOpacity={0.75}
                                onPress={() => Linking.openURL(lk.url)}
                                style={[
                                  styles.inlineLinkBtn,
                                  {
                                    backgroundColor: `${theme.primary}20`,
                                    borderColor: `${theme.primary}55`,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name="open-outline"
                                  size={13}
                                  color={theme.accent}
                                />
                                <Text
                                  style={[
                                    styles.inlineLinkText,
                                    { color: theme.accent },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {lk.label}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        )}
                      </Reanimated.View>
                    )}
                  </Reanimated.View>
                );
              })}
            </View>

            {/* Sezione opzionale Guide e Agevolazioni */}
            {data.guides.length > 0 && (
              <Reanimated.View layout={LAYOUT_SPRING}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={toggleGuidesSection}
                  style={styles.guidesSectionToggle}
                >
                  <Text style={styles.sectionHeaderInline}>
                    AGEVOLAZIONI, ISEE E INFO UTILI ({data.guides.length})
                  </Text>
                  <Ionicons
                    name={guidesSectionOpen ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color="#8e8e93"
                  />
                </TouchableOpacity>

                {guidesSectionOpen && (
                  <Reanimated.View
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    layout={LAYOUT_SPRING}
                    style={styles.groupedCard}
                  >
                    {data.guides.map((guide, idx) => {
                      const isOpen = Boolean(expandedGuides[guide.id]);
                      const isLast = idx === data.guides.length - 1;
                      return (
                        <Reanimated.View key={guide.id} layout={LAYOUT_SPRING}>
                          <TouchableOpacity
                            activeOpacity={0.75}
                            onPress={() => toggleGuide(guide.id)}
                            style={styles.guideHeaderRow}
                          >
                            <View
                              style={[
                                styles.guideIconBox,
                                {
                                  backgroundColor: theme.subtle,
                                  borderColor: theme.border,
                                },
                              ]}
                            >
                              <Ionicons
                                name={getGuideIcon(guide.category)}
                                size={15}
                                color={theme.accent}
                              />
                            </View>
                            <Text style={styles.guideTitle} numberOfLines={2}>
                              {guide.title}
                            </Text>
                            <Ionicons
                              name={isOpen ? 'chevron-up' : 'chevron-down'}
                              size={15}
                              color="#71717a"
                            />
                          </TouchableOpacity>

                          {isOpen && (
                            <Reanimated.View
                              entering={FadeIn.duration(160)}
                              exiting={FadeOut.duration(110)}
                              style={styles.guideBody}
                            >
                              {guide.bullets.map((b, bIdx) => (
                                <View key={bIdx} style={styles.bulletRow}>
                                  <View
                                    style={[
                                      styles.bulletDot,
                                      { backgroundColor: '#71717a' },
                                    ]}
                                  />
                                  <Text style={styles.bulletText}>{b}</Text>
                                </View>
                              ))}
                              {guide.links.length > 0 && (
                                <View style={styles.linksRow}>
                                  {guide.links.map((lk, lIdx) => (
                                    <TouchableOpacity
                                      key={lIdx}
                                      activeOpacity={0.75}
                                      onPress={() => Linking.openURL(lk.url)}
                                      style={[
                                        styles.inlineLinkBtn,
                                        {
                                          backgroundColor: `${theme.primary}20`,
                                          borderColor: `${theme.primary}55`,
                                        },
                                      ]}
                                    >
                                      <Ionicons
                                        name="open-outline"
                                        size={13}
                                        color={theme.accent}
                                      />
                                      <Text
                                        style={[
                                          styles.inlineLinkText,
                                          { color: theme.accent },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {lk.label}
                                      </Text>
                                    </TouchableOpacity>
                                  ))}
                                </View>
                              )}
                            </Reanimated.View>
                          )}

                          {!isLast && <View style={styles.rowDivider} />}
                        </Reanimated.View>
                      );
                    })}
                  </Reanimated.View>
                )}
              </Reanimated.View>
            )}

            {/* Fonte Ufficiale */}
            <TouchableOpacity
              style={styles.sourceButton}
              activeOpacity={0.75}
              onPress={() =>
                Linking.openURL(data.sourceUrl || SAPIENZA_TUITION_URL)
              }
            >
              <Ionicons name="open-outline" size={15} color="#a1a1aa" />
              <Text style={styles.sourceButtonText}>
                Apri pagina ufficiale Contributi Sapienza
              </Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    </NativeSheetModal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
  },
  loadingText: {
    color: '#8e8e93',
    fontSize: 14,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 56,
  },
  heroCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    padding: 18,
    marginBottom: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  heroTextCol: {
    flex: 1,
    minWidth: 0,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  heroEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  ayPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  ayPillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  heroSub: {
    fontSize: 13,
    color: '#a1a1aa',
    marginTop: 2,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 6,
  },
  heroFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  heroFooterText: {
    flex: 1,
    fontSize: 12,
    color: '#a1a1aa',
    lineHeight: 16,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8e8e93',
    letterSpacing: 0.4,
    marginLeft: 6,
    marginTop: 18,
    marginBottom: 8,
  },
  guidesSectionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 8,
    paddingHorizontal: 6,
  },
  sectionHeaderInline: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8e8e93',
    letterSpacing: 0.4,
  },
  itemsStack: {
    gap: 11,
  },
  itemCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  itemCardPaid: {
    borderColor: 'rgba(16, 185, 129, 0.28)',
    backgroundColor: 'rgba(28, 30, 34, 0.9)',
  },
  itemMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkButtonUnchecked: {
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  checkButtonChecked: {
    backgroundColor: '#10b981',
    borderColor: '#34d399',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.55,
    shadowRadius: 7,
    elevation: 4,
  },
  itemInfoCol: {
    flex: 1,
    minWidth: 0,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#f4f4f5',
    flexShrink: 1,
  },
  itemTitlePaid: {
    color: '#8e8e93',
    textDecorationLine: 'line-through',
  },
  pctBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  pctBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#d4d4d8',
  },
  itemDateText: {
    fontSize: 12.5,
    color: '#a1a1aa',
    marginTop: 2,
  },
  itemDateTextPaid: {
    color: '#71717a',
  },
  prorogaHint: {
    fontSize: 11.5,
    color: '#38bdf8',
    marginTop: 2,
    fontWeight: '500',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    elevation: 2,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  itemFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  /* Scritta cliccabile stile Manifestazioni (non pulsante) */
  expandActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expandActionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  /* Pill Avviso stile iOS glowing */
  reminderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    maxWidth: '100%',
  },
  reminderPillActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 3,
  },
  reminderPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#94a3b8',
    flexShrink: 1,
  },
  reminderPanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  reminderPanelLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#71717a',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  /* Griglia Preset Pill glowing stile NoteEditModal */
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  presetPill: {
    flexBasis: '47%',
    flexGrow: 1,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  presetPillActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 3,
  },
  presetPillDisabled: {
    opacity: 0.32,
  },
  presetPillText: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '600',
  },
  presetPillTextDisabled: {
    color: '#71717a',
  },
  /* Anteprima avviso (stesso stile di NoteEditModal) */
  previewNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: CARD_RADIUS.cardInner,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  previewNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  reminderButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  saveReminderBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  saveReminderBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  removeReminderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  removeReminderBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#f87171',
  },
  detailsPanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6.5,
  },
  bulletText: {
    flex: 1,
    fontSize: 12.5,
    color: '#d4d4d8',
    lineHeight: 18,
  },
  penaltiesBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: CARD_RADIUS.cardInner,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(245, 158, 11, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.28)',
    gap: 4,
  },
  penaltiesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  penaltiesTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fbbf24',
  },
  penaltyLine: {
    fontSize: 12,
    color: '#e4e4e7',
    lineHeight: 17,
  },
  penaltyStrong: {
    fontWeight: '700',
    color: '#fde68a',
  },
  linksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  inlineLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
  },
  inlineLinkText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  groupedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: 'hidden',
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
    gap: 11,
  },
  guideIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#f4f4f5',
    lineHeight: 18,
  },
  guideBody: {
    paddingHorizontal: 15,
    paddingBottom: 14,
    paddingTop: 2,
    gap: 7,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginLeft: 58,
  },
  sourceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 22,
    paddingVertical: 13,
    borderRadius: 999,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  sourceButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#a1a1aa',
  },
});
