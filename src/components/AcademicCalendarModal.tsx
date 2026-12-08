import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AcademicCalendarData,
  DateRangePeriod,
  diffDaysIso,
  fetchAcademicCalendar,
  formatLocalIsoDate,
  getAcademicPeriodStatus,
  ICI_CALENDAR_URL,
} from '@/utils/academicCalendar';
import {
  CARD_RADIUS,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
} from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { NativeSheetModal } from './NativeSheetModal';

interface AcademicCalendarModalProps {
  visible: boolean;
  onClose: () => void;
  calendar: AcademicCalendarData | null;
  scheduleSemesterText?: string;
  onCalendarUpdated?: (cal: AcademicCalendarData) => void;
}

function getPeriodBadge(
  period: DateRangePeriod,
  todayIso: string,
  accentColor: string
): { text: string; color: string; bg: string; border: string } {
  if (todayIso >= period.startDate && todayIso <= period.endDate) {
    return {
      text: period.startDate === period.endDate ? 'Oggi' : 'In corso',
      color: '#34d399',
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.3)',
    };
  }
  if (todayIso < period.startDate) {
    const days = diffDaysIso(todayIso, period.startDate);
    return {
      text: days === 1 ? 'Domani' : `Tra ${days}g`,
      color: accentColor,
      bg: 'rgba(255, 255, 255, 0.06)',
      border: 'rgba(255, 255, 255, 0.1)',
    };
  }
  return {
    text: 'Concluso',
    color: '#71717a',
    bg: 'rgba(255, 255, 255, 0.03)',
    border: 'rgba(255, 255, 255, 0.07)',
  };
}

export const AcademicCalendarModal: React.FC<AcademicCalendarModalProps> = ({
  visible,
  onClose,
  calendar,
  scheduleSemesterText,
  onCalendarUpdated,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  const todayIso = formatLocalIsoDate();
  const status = useMemo(
    () => getAcademicPeriodStatus(calendar, scheduleSemesterText),
    [calendar, scheduleSemesterText]
  );

  // Unisci sospensioni ufficiali e festività in ordine cronologico
  const closuresAndHolidays = useMemo(() => {
    if (!calendar) return [];
    return [...(calendar.suspensions || []), ...(calendar.holidays || [])].sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    );
  }, [calendar]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchAcademicCalendar(true);
      onCalendarUpdated?.(fresh);
    } finally {
      setRefreshing(false);
    }
  };

  const heroAccent =
    status.kind === 'exam_session'
      ? '#f59e0b'
      : status.kind === 'suspension' || status.kind === 'holiday_break'
        ? status.isLongBreak
          ? '#2dd4bf'
          : '#38bdf8'
        : theme.accent;

  const heroIcon: keyof typeof Ionicons.glyphMap =
    status.kind === 'exam_session'
      ? 'school'
      : status.kind === 'suspension' || status.kind === 'holiday_break'
        ? 'pause-circle'
        : 'calendar';

  const renderPeriodRow = (
    period: DateRangePeriod,
    idx: number,
    total: number,
    iconName: keyof typeof Ionicons.glyphMap,
    iconColor: string,
    opts?: { connectedPrev?: boolean; connectedNext?: boolean }
  ) => {
    const badge = getPeriodBadge(period, todayIso, theme.accent);
    const isLast = idx === total - 1;
    const isSingleDay = period.startDate === period.endDate;
    const connectedPrev = Boolean(opts?.connectedPrev);
    const connectedNext = Boolean(opts?.connectedNext);
    const lineColor = `${iconColor}99`;

    return (
      <View key={period.id}>
        <View style={styles.periodRowOuter}>
          {connectedPrev && (
            <View
              pointerEvents="none"
              style={[styles.bridgeLineTop, { backgroundColor: lineColor }]}
            />
          )}
          {connectedNext && (
            <View
              pointerEvents="none"
              style={[styles.bridgeLineBottom, { backgroundColor: lineColor }]}
            />
          )}
          <View style={styles.periodRow}>
            <View
              style={[
                styles.rowIconBox,
                { backgroundColor: `${iconColor}1c`, borderColor: `${iconColor}38` },
              ]}
            >
              <Ionicons name={iconName} size={15} color={iconColor} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{period.label}</Text>
              <Text style={styles.rowSub}>
                {isSingleDay
                  ? period.startDisplay
                  : `${period.startDisplay} – ${period.endDisplay}`}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                { backgroundColor: badge.bg, borderColor: badge.border },
              ]}
            >
              <Text style={[styles.statusPillText, { color: badge.color }]}>
                {badge.text}
              </Text>
            </View>
          </View>
        </View>
        {!isLast && (
          <View
            style={[
              styles.rowDivider,
              connectedNext && styles.rowDividerBridge,
            ]}
          />
        )}
      </View>
    );
  };

  return (
    <NativeSheetModal
      visible={visible}
      onClose={onClose}
      title="Calendario accademico"
      backgroundColor={UNIFORM_MODAL_BG}
    >
      <View collapsable={false} style={styles.container}>
        {!calendar ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.loadingText}>Carico il calendario accademico...</Text>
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
            {/* Hero Stato Attuale */}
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
                  <Ionicons name={heroIcon} size={22} color={heroAccent} />
                </View>
                <View style={styles.heroTextCol}>
                  <View style={styles.heroBadgeRow}>
                    <Text style={[styles.heroEyebrow, { color: heroAccent }]}>
                      PERIODO ATTUALE
                    </Text>
                    <View style={styles.ayPill}>
                      <Text style={styles.ayPillText}>A.A. {calendar.academicYear}</Text>
                    </View>
                  </View>
                  <Text style={styles.heroTitle}>{status.title}</Text>
                  {Boolean(status.dateRangeLabel) && (
                    <Text style={styles.heroSub}>{status.dateRangeLabel}</Text>
                  )}
                </View>
              </View>

              {status.nextPeriod && (
                <View style={styles.heroFooterRow}>
                  <Ionicons name="time-outline" size={14} color="#8e8e93" />
                  <Text style={styles.heroFooterText}>
                    Prossimo:{' '}
                    <Text style={styles.heroFooterStrong}>{status.nextPeriod.label}</Text> dal{' '}
                    {status.nextPeriod.startDisplay} (tra {status.nextPeriod.daysUntil}g)
                  </Text>
                </View>
              )}

              {status.activeExtraordinary && (
                <View style={styles.heroFooterRow}>
                  <Ionicons name="sparkles-outline" size={14} color="#a78bfa" />
                  <Text style={styles.heroFooterText}>
                    Attiva anche:{' '}
                    <Text style={styles.heroFooterStrong}>
                      {status.activeExtraordinary.shortLabel}
                    </Text>{' '}
                    (fino al {status.activeExtraordinary.endDisplay})
                  </Text>
                </View>
              )}
            </View>

            {/* 1. Cicli di Lezioni */}
            {calendar.lectures.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>CICLI DI LEZIONI</Text>
                <View style={styles.groupedCard}>
                  {calendar.lectures.map((p, i) =>
                    renderPeriodRow(p, i, calendar.lectures.length, 'book-outline', theme.accent)
                  )}
                </View>
              </>
            )}

            {/* 2. Sessioni Esami Ordinarie */}
            {calendar.examSessions.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>SESSIONI ESAMI</Text>
                <View style={styles.groupedCard}>
                  {calendar.examSessions.map((p, i) =>
                    renderPeriodRow(p, i, calendar.examSessions.length, 'school-outline', '#f59e0b')
                  )}
                </View>
              </>
            )}

            {/* 3. Sessioni Straordinarie */}
            {calendar.extraordinarySessions.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>SESSIONI STRAORDINARIE</Text>
                <View style={styles.groupedCard}>
                  {calendar.extraordinarySessions.map((p, i) =>
                    renderPeriodRow(
                      p,
                      i,
                      calendar.extraordinarySessions.length,
                      'ribbon-outline',
                      '#a78bfa'
                    )
                  )}
                </View>
                <Text style={styles.sectionFootnote}>
                  Riservate alle categorie previste dall’art. 40 del Manifesto Generale degli Studi.
                </Text>
              </>
            )}

            {/* 4. Chiusure Sapienza, Sospensioni e Festività */}
            {closuresAndHolidays.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>CHIUSURE E FESTIVITÀ</Text>
                <View style={styles.groupedCard}>
                  {closuresAndHolidays.map((p, i) => {
                    const prev = i > 0 ? closuresAndHolidays[i - 1] : null;
                    const next =
                      i < closuresAndHolidays.length - 1 ? closuresAndHolidays[i + 1] : null;
                    const connectedPrev = prev
                      ? diffDaysIso(prev.endDate, p.startDate) <= 1
                      : false;
                    const connectedNext = next
                      ? diffDaysIso(p.endDate, next.startDate) <= 1
                      : false;
                    const isLongClosure = p.startDate !== p.endDate;
                    return renderPeriodRow(
                      p,
                      i,
                      closuresAndHolidays.length,
                      isLongClosure
                        ? 'sunny-outline'
                        : p.isHoliday
                          ? 'sparkles-outline'
                          : 'sunny-outline',
                      isLongClosure ? '#2dd4bf' : '#38bdf8',
                      { connectedPrev, connectedNext }
                    );
                  })}
                </View>
              </>
            )}

            {/* Fonte Ufficiale */}
            <TouchableOpacity
              style={styles.sourceButton}
              activeOpacity={0.75}
              onPress={() => Linking.openURL(calendar.sourceUrl || ICI_CALENDAR_URL)}
            >
              <Ionicons name="open-outline" size={15} color="#a1a1aa" />
              <Text style={styles.sourceButtonText}>
                Apri calendario ufficiale Facoltà ICI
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
    paddingBottom: 48,
  },
  heroCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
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
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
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
    fontSize: 12.5,
    color: '#a1a1aa',
    lineHeight: 17,
  },
  heroFooterStrong: {
    color: '#f4f4f5',
    fontWeight: '600',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8e8e93',
    letterSpacing: 0.4,
    marginLeft: 6,
    marginTop: 20,
    marginBottom: 8,
  },
  sectionFootnote: {
    fontSize: 11.5,
    color: '#71717a',
    marginLeft: 6,
    marginRight: 6,
    marginTop: 8,
    lineHeight: 16,
  },
  groupedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: 'hidden',
  },
  periodRowOuter: {
    position: 'relative',
  },
  bridgeLineTop: {
    position: 'absolute',
    left: 31,
    width: 2,
    top: 0,
    bottom: '50%',
    marginBottom: 16,
  },
  bridgeLineBottom: {
    position: 'absolute',
    left: 31,
    width: 2,
    top: '50%',
    marginTop: 16,
    bottom: 0,
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  rowIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#f4f4f5',
  },
  rowSub: {
    fontSize: 12.5,
    color: '#8e8e93',
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginLeft: 60,
  },
  rowDividerBridge: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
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
