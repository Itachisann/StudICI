import { Ionicons } from "@expo/vector-icons";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import Constants, { ExecutionEnvironment } from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  LayoutAnimation,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CARD_RADIUS, UNIFORM_MODAL_BG } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { CommuterConfig, CommuterItinerary } from "../types/commuter";
import {
  FriendsSnapshot,
  RoomDayMatchesSummary,
  RoomTrainMatch,
} from "../types/commuterRoom";
import {
  acceptFriendRequest,
  computeRoomMatchesForDay,
  declineFriendRequest,
  formatBoardingRelationLabel,
  FriendChosenTrainGroup,
  getFriendsChosenTrainsForDay,
  refreshFriends,
} from "../utils/commuterFriendsService";
import { ClassEvent } from "../utils/scraper";
import { NativeSheetModal } from "./NativeSheetModal";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const isNativeIos = Platform.OS === "ios" && !isExpoGo;

const WEEKDAY_ROWS = [
  { dayIdx: 1, short: "LUN", full: "Lunedì" },
  { dayIdx: 2, short: "MAR", full: "Martedì" },
  { dayIdx: 3, short: "MER", full: "Mercoledì" },
  { dayIdx: 4, short: "GIO", full: "Giovedì" },
  { dayIdx: 5, short: "VEN", full: "Venerdì" },
];

function formatCompactBoarding(m: RoomTrainMatch): string {
  if (m.sameBoardingStation) {
    return `Possibile salita a ${m.memberDepartureStation} (${m.memberDepartureTime})`;
  }
  if (m.boardingDiffMinutes > 0) {
    return `Possibile salita a ${m.memberDepartureStation} (${m.memberDepartureTime}, +${m.boardingDiffMinutes}m)`;
  }
  if (m.boardingDiffMinutes < 0) {
    return `Possibilmente a bordo da ${m.memberDepartureStation} (${m.memberDepartureTime})`;
  }
  return `Possibile salita a ${m.memberDepartureStation} (${m.memberDepartureTime})`;
}

function formatConfirmedCompactBoarding(m: RoomTrainMatch): string {
  if (!m.sameBoardingStation && m.boardingDiffMinutes < 0) {
    return `Già a bordo da ${m.memberDepartureStation} (${m.memberDepartureTime})`;
  }
  if (!m.sameBoardingStation && m.boardingDiffMinutes > 0) {
    return `Sale a ${m.memberDepartureStation} (${m.memberDepartureTime}, +${m.boardingDiffMinutes}m)`;
  }
  return `Sale a ${m.memberDepartureStation} (${m.memberDepartureTime})`;
}

interface GroupedAlternativeTrain {
  cleanNumber: string;
  trainNumber: string;
  direction: "outbound" | "return";
  myDepartureTime: string;
  myArrivalTime: string;
  hasPreferred: boolean;
  takingFriendsCount: number;
  matches: RoomTrainMatch[];
}

function groupAlternativeTrains(
  matches: RoomTrainMatch[],
): GroupedAlternativeTrain[] {
  const map = new Map<string, GroupedAlternativeTrain>();
  for (const m of matches) {
    const existing = map.get(m.cleanNumber);
    const isMyPref = Boolean(m.isMyPreferredTrain);
    if (existing) {
      existing.matches.push(m);
      if (isMyPref) existing.hasPreferred = true;
      if (m.isMemberCertifiedTrain) existing.takingFriendsCount += 1;
    } else {
      map.set(m.cleanNumber, {
        cleanNumber: m.cleanNumber,
        trainNumber: m.trainNumber,
        direction: m.direction,
        myDepartureTime: m.myDepartureTime,
        myArrivalTime: m.myArrivalTime,
        hasPreferred: isMyPref,
        takingFriendsCount: m.isMemberCertifiedTrain ? 1 : 0,
        matches: [m],
      });
    }
  }
  const groups = Array.from(map.values());
  for (const g of groups) {
    g.matches.sort((a, b) => {
      const aCert = a.isMemberCertifiedTrain ? 1 : 0;
      const bCert = b.isMemberCertifiedTrain ? 1 : 0;
      if (aCert !== bCert) return bCert - aCert;
      return a.member.displayName.localeCompare(b.member.displayName);
    });
  }
  groups.sort((a, b) => {
    if (a.takingFriendsCount !== b.takingFriendsCount) {
      return b.takingFriendsCount - a.takingFriendsCount;
    }
    if (a.hasPreferred !== b.hasPreferred) return a.hasPreferred ? -1 : 1;
    return a.myDepartureTime.localeCompare(b.myDepartureTime);
  });
  return groups;
}

interface FriendsSheetProps {
  visible: boolean;
  onClose: () => void;
  snapshot: FriendsSnapshot;
  themeColor: string;
  selectedDayIdx: number;
  selectedDayLabel: string;
  activeDirection: "outbound" | "return";
  activeItinerary: CommuterItinerary | null;
  config: CommuterConfig | null;
  activeDayClasses: ClassEvent[];
  getClassesForDay: (dayIdx: number) => ClassEvent[];
  onSelectTrainMatch: (
    trainNumber: string,
    direction: "outbound" | "return",
    dayIdx: number,
  ) => void;
  onSelectDay: (dayIdx: number) => void;
}

export const FriendsSheet: React.FC<FriendsSheetProps> = ({
  visible,
  onClose,
  snapshot,
  themeColor,
  selectedDayIdx,
  activeDirection,
  activeItinerary,
  config,
  onSelectTrainMatch,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  const initialPos = useMemo(() => {
    const idx = WEEKDAY_ROWS.findIndex((w) => w.dayIdx === selectedDayIdx);
    return idx >= 0 ? idx : 0;
  }, [selectedDayIdx]);

  const [busy, setBusy] = useState(false);
  const [overridePos, setOverridePos] = useState<number | null>(null);
  const [overrideDirection, setOverrideDirection] = useState<
    "outbound" | "return" | null
  >(null);
  const [expandedFriendsTrainsByDay, setExpandedFriendsTrainsByDay] = useState<
    Record<number, boolean>
  >({});
  const [expandedAltByDay, setExpandedAltByDay] = useState<
    Record<number, boolean>
  >({});
  const [pagerWidth, setPagerWidth] = useState<number>(windowWidth);

  const activePos = overridePos ?? initialPos;
  const viewDirection = overrideDirection ?? activeDirection;
  const myCode = snapshot.identity?.code ?? null;

  const todayDayIdx = useMemo(() => new Date().getDay(), []);

  // Refs per pager orizzontale e pill scorrevole sincronizzata in live (60fps)
  const pagerRef = useRef<ScrollView>(null);
  const initialPagerPositionedRef = useRef(false);
  const segmentLayouts = useRef<{
    [key: number]: { x: number; width: number };
  }>({});
  const [sliderPillAnim] = useState(() => new Animated.Value(0));
  const [sliderWidthAnim] = useState(() => new Animated.Value(56));
  const [pagerScrollAnim] = useState(
    () => new Animated.Value(initialPos * windowWidth),
  );
  const [sliderReady, setSliderReady] = useState(false);
  const initialSliderPositioned = useRef(false);

  useEffect(() => {
    if (!visible || !myCode) return;
    refreshFriends(false).catch(() => {});
  }, [visible, myCode]);

  // Posiziona il pager al giorno iniziale appena la larghezza è nota
  useEffect(() => {
    if (!visible || pagerWidth <= 0 || initialPagerPositionedRef.current) return;
    initialPagerPositionedRef.current = true;
    pagerScrollAnim.setValue(initialPos * pagerWidth);
    if (initialPos > 0) {
      requestAnimationFrame(() => {
        pagerRef.current?.scrollTo({
          x: initialPos * pagerWidth,
          animated: false,
        });
      });
    }
  }, [visible, pagerWidth, initialPos, pagerScrollAnim]);

  const handleCloseSheet = () => {
    initialPagerPositionedRef.current = false;
    initialSliderPositioned.current = false;
    setOverridePos(null);
    setOverrideDirection(null);
    setExpandedAltByDay({});
    onClose();
  };

  const handleSegmentLayout = useCallback(
    (idx: number, e: LayoutChangeEvent) => {
      const { x, width } = e.nativeEvent.layout;
      segmentLayouts.current[idx] = { x, width };
      if (idx === activePos && !initialSliderPositioned.current) {
        sliderPillAnim.setValue(x);
        sliderWidthAnim.setValue(width);
        initialSliderPositioned.current = true;
        setSliderReady(true);
      }
    },
    [activePos, sliderPillAnim, sliderWidthAnim],
  );

  // Sincronizzazione continua della pill e del colore testo con lo scroll orizzontale del pager
  const handlePagerScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pagerWidth <= 0) return;
      const offsetX = e.nativeEvent.contentOffset.x;
      pagerScrollAnim.setValue(offsetX);
      const progress = Math.max(
        0,
        Math.min(WEEKDAY_ROWS.length - 1, offsetX / pagerWidth),
      );
      const baseIdx = Math.floor(progress);
      const nextIdx = Math.min(baseIdx + 1, WEEKDAY_ROWS.length - 1);
      const frac = progress - baseIdx;

      const baseLayout = segmentLayouts.current[baseIdx];
      const nextLayout = segmentLayouts.current[nextIdx];
      if (baseLayout && nextLayout) {
        const curX = baseLayout.x + (nextLayout.x - baseLayout.x) * frac;
        const curW =
          baseLayout.width + (nextLayout.width - baseLayout.width) * frac;
        sliderPillAnim.setValue(curX);
        sliderWidthAnim.setValue(curW);
      }
    },
    [pagerWidth, pagerScrollAnim, sliderPillAnim, sliderWidthAnim],
  );

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pagerWidth <= 0) return;
      const pageIdx = Math.max(
        0,
        Math.min(
          WEEKDAY_ROWS.length - 1,
          Math.round(e.nativeEvent.contentOffset.x / pagerWidth),
        ),
      );
      pagerScrollAnim.setValue(pageIdx * pagerWidth);
      const target = segmentLayouts.current[pageIdx];
      if (target) {
        sliderPillAnim.setValue(target.x);
        sliderWidthAnim.setValue(target.width);
      }
      setOverridePos(pageIdx);
    },
    [pagerWidth, pagerScrollAnim, sliderPillAnim, sliderWidthAnim],
  );

  const handlePickDay = useCallback(
    (posIdx: number) => {
      setOverridePos(posIdx);
      pagerRef.current?.scrollTo({
        x: posIdx * pagerWidth,
        animated: true,
      });
    },
    [pagerWidth],
  );

  const handleSwitchDirection = (dir: "outbound" | "return") => {
    if (dir === viewDirection) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOverrideDirection(dir);
    setExpandedFriendsTrainsByDay({});
    setExpandedAltByDay({});
  };

  const toggleFriendsTrainsForDay = (dayIdx: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedFriendsTrainsByDay((prev) => ({
      ...prev,
      [dayIdx]: !prev[dayIdx],
    }));
  };

  const toggleAltForDay = (dayIdx: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedAltByDay((prev) => ({
      ...prev,
      [dayIdx]: !prev[dayIdx],
    }));
  };

  // Pre-calcola in memoria (istantaneo) tutti e 5 i giorni così lo sliding orizzontale è a 60fps
  const weekData = useMemo(() => {
    return WEEKDAY_ROWS.map((row) => {
      const isSelectedHomeDay = row.dayIdx === selectedDayIdx;
      const summary: RoomDayMatchesSummary = computeRoomMatchesForDay({
        room: snapshot.room,
        myMemberId: myCode,
        dayIdx: row.dayIdx,
        activeDirection,
        myActiveItinerary: isSelectedHomeDay ? activeItinerary : null,
        myConfig: config,
      });
      const exactOut = summary.exactOutboundMatches;
      const exactRet = summary.exactReturnMatches;
      const friendsChosenOut: FriendChosenTrainGroup[] =
        getFriendsChosenTrainsForDay({
          room: snapshot.room,
          myMemberId: myCode,
          dayIdx: row.dayIdx,
          direction: "outbound",
        });
      const friendsChosenRet: FriendChosenTrainGroup[] =
        getFriendsChosenTrainsForDay({
          room: snapshot.room,
          myMemberId: myCode,
          dayIdx: row.dayIdx,
          direction: "return",
        });
      const altOut = groupAlternativeTrains(summary.alternativeOutboundMatches);
      const altRet = groupAlternativeTrains(summary.alternativeReturnMatches);
      const hasExactOut = exactOut.length > 0;
      const hasExactRet = exactRet.length > 0;
      return {
        ...row,
        exactOut,
        exactRet,
        friendsChosenOut,
        friendsChosenRet,
        altOut,
        altRet,
        hasExactOut,
        hasExactRet,
      };
    });
  }, [
    snapshot.room,
    myCode,
    selectedDayIdx,
    activeDirection,
    activeItinerary,
    config,
  ]);

  if (!visible) return null;

  const directionIndex = viewDirection === "outbound" ? 0 : 1;

  return (
    <NativeSheetModal
      visible={visible}
      onClose={handleCloseSheet}
      title="Amici di viaggio"
      backgroundColor={UNIFORM_MODAL_BG}
      headerTransparent={false}
    >
      <View
        style={styles.root}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - pagerWidth) > 1) {
            setPagerWidth(w);
          }
        }}
      >
        {/* Richieste ricevute in cima */}
        {snapshot.incoming.length > 0 && (
          <View style={styles.incomingContainer}>
            <Text style={[styles.sectionHeader, { marginTop: 4 }]}>
              RICHIESTE RICEVUTE
            </Text>
            <View style={styles.groupedCard}>
              {snapshot.incoming.map((r, idx) => (
                <React.Fragment key={r.fromCode}>
                  {idx > 0 && <View style={styles.separator} />}
                  <View style={styles.requestRow}>
                    <View
                      style={[
                        styles.avatarCircle,
                        { backgroundColor: r.avatarColor },
                      ]}
                    >
                      <Text style={styles.avatarText}>{r.avatarInitials}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {r.displayName}
                      </Text>
                      <Text style={styles.memberSub}>{r.fromCode}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.declineBtn}
                      activeOpacity={0.7}
                      disabled={busy}
                      onPress={() => {
                        declineFriendRequest(r.fromCode).catch(() => {});
                      }}
                    >
                      <Text style={styles.declineBtnText}>Rifiuta</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.acceptBtn,
                        { backgroundColor: themeColor },
                      ]}
                      activeOpacity={0.75}
                      disabled={busy}
                      onPress={() => {
                        if (busy) return;
                        setBusy(true);
                        acceptFriendRequest(r.fromCode)
                          .catch(() => {})
                          .finally(() => setBusy(false));
                      }}
                    >
                      <Text style={styles.acceptBtnText}>Accetta</Text>
                    </TouchableOpacity>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </View>
        )}

        {snapshot.friends.length === 0 ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="people-outline" size={28} color="#8e8e93" />
              </View>
              <Text style={styles.emptyTitle}>Nessun amico</Text>
              <Text style={styles.emptySub}>
                Aggiungi i tuoi amici dalla sezione Viaggio nel Profilo per
                vedere quando prendete lo stesso treno.
              </Text>
            </View>
          </View>
        ) : (
          <>
            {/* Controlli fissi in alto: Andata/Ritorno + Slider Giorni identico a Viaggio */}
            <View style={styles.controlsHeader}>
              <View style={styles.switcherContainer}>
                {isNativeIos ? (
                  <SegmentedControl
                    key={`seg-friends-${themeColor}`}
                    values={["Andata", "Ritorno"]}
                    selectedIndex={directionIndex}
                    onChange={(event) => {
                      const idx = event.nativeEvent.selectedSegmentIndex;
                      handleSwitchDirection(idx === 0 ? "outbound" : "return");
                    }}
                    appearance="dark"
                    tintColor={themeColor}
                    fontStyle={{
                      color: "#a1a1aa",
                      fontSize: 13,
                      fontWeight: "600",
                    }}
                    activeFontStyle={{
                      color: "#ffffff",
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                    style={styles.nativeSegmentedControl}
                  />
                ) : (
                  <View style={styles.customSegmentedControl}>
                    {(["outbound", "return"] as const).map((dir) => {
                      const isActive = viewDirection === dir;
                      return (
                        <TouchableOpacity
                          key={dir}
                          activeOpacity={0.8}
                          onPress={() => handleSwitchDirection(dir)}
                          style={[
                            styles.customSegmentBtn,
                            isActive && {
                              backgroundColor: theme.bg,
                              borderColor: themeColor,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.customSegmentText,
                              isActive && styles.customSegmentTextActive,
                            ]}
                          >
                            {dir === "outbound" ? "Andata" : "Ritorno"}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Slider Giorni identico alla home Viaggio (solo LUN–VEN, pallino bianco) */}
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
                          backgroundColor: theme.bg,
                          borderColor: theme.primary,
                          shadowColor: theme.primary,
                        },
                      ]}
                    />
                  )}
                  {weekData.map((d, idx) => {
                    const isToday = d.dayIdx === todayDayIdx;
                    const hasExactForDir =
                      viewDirection === "outbound"
                        ? d.hasExactOut
                        : d.hasExactRet;
                    // Pallino verde ESCLUSIVAMENTE se ci sono coincidenze certificate tra i treni standard/preferenziali
                    const dotColor = hasExactForDir
                      ? "#34d399"
                      : isToday
                        ? "#ffffff"
                        : null;
                    const labelColor =
                      pagerWidth > 0
                        ? pagerScrollAnim.interpolate({
                            inputRange: [
                              (idx - 0.6) * pagerWidth,
                              idx * pagerWidth,
                              (idx + 0.6) * pagerWidth,
                            ],
                            outputRange: ["#a1a1aa", "#ffffff", "#a1a1aa"],
                            extrapolate: "clamp",
                          })
                        : idx === activePos
                          ? "#ffffff"
                          : "#a1a1aa";
                    return (
                      <TouchableOpacity
                        key={d.dayIdx}
                        style={styles.daySegmentItem}
                        activeOpacity={0.75}
                        onLayout={(e) => handleSegmentLayout(idx, e)}
                        onPress={() => handlePickDay(idx)}
                      >
                        <Animated.Text
                          style={[
                            styles.daySegmentLabel,
                            { color: labelColor },
                          ]}
                        >
                          {d.short}
                        </Animated.Text>
                        {dotColor && (
                          <View
                            style={[
                              styles.daySegmentDot,
                              { backgroundColor: dotColor },
                            ]}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* Pager Orizzontale fluido (sliding tra giorni come in Orari e Viaggio) */}
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={handlePagerScroll}
              onMomentumScrollEnd={handleMomentumScrollEnd}
              style={{ flex: 1 }}
            >
              {weekData.map((day) => {
                const exactMatches =
                  viewDirection === "outbound" ? day.exactOut : day.exactRet;
                const friendsChosenTrains =
                  viewDirection === "outbound"
                    ? day.friendsChosenOut
                    : day.friendsChosenRet;
                const altTrains =
                  viewDirection === "outbound" ? day.altOut : day.altRet;
                const isFriendsChosenOpen = Boolean(
                  expandedFriendsTrainsByDay[day.dayIdx],
                );
                const isAltOpen = Boolean(expandedAltByDay[day.dayIdx]);

                return (
                  <ScrollView
                    key={day.dayIdx}
                    style={{ width: pagerWidth, flex: 1 }}
                    contentContainerStyle={{
                      paddingHorizontal: 16,
                      paddingTop: 6,
                      paddingBottom: Math.max(insets.bottom + 52, 72),
                    }}
                    showsVerticalScrollIndicator={false}
                  >
                    <Text style={styles.sectionHeader}>
                      SUL TUO TRENO · {day.full.toUpperCase()}
                    </Text>

                    {exactMatches.length > 0 ? (
                      groupAlternativeTrains(exactMatches).map((exactGroup, egIdx) => (
                        <View
                          key={`exact-group-${exactGroup.cleanNumber}`}
                          style={[
                            styles.exactHeroCard,
                            egIdx > 0 && { marginTop: 10 },
                          ]}
                        >
                          <View style={styles.exactHeroHeader}>
                            <View style={styles.trainNumberPill}>
                              <Ionicons
                                name="train"
                                size={13}
                                color="#34d399"
                                style={{ marginRight: 5 }}
                              />
                              <Text style={styles.trainNumberPillText}>
                                {exactGroup.trainNumber}
                              </Text>
                              {exactGroup.hasPreferred && (
                                <Ionicons
                                  name="star"
                                  size={11}
                                  color="#fbbf24"
                                  style={{ marginLeft: 5 }}
                                />
                              )}
                            </View>
                            {exactGroup.myDepartureTime ? (
                              <Text style={styles.exactTimeText}>
                                {exactGroup.myDepartureTime}
                                {exactGroup.myArrivalTime
                                  ? ` → ${exactGroup.myArrivalTime}`
                                  : ""}
                              </Text>
                            ) : null}
                          </View>

                          {exactGroup.matches.map((m, idx) => (
                            <React.Fragment
                              key={`${m.member.id}_${m.cleanNumber}`}
                            >
                              {idx > 0 && <View style={styles.exactSeparator} />}
                              <View style={styles.exactMemberRow}>
                                <View
                                  style={[
                                    styles.avatarCircle,
                                    { backgroundColor: m.member.avatarColor },
                                  ]}
                                >
                                  <Text style={styles.avatarText}>
                                    {m.member.avatarInitials}
                                  </Text>
                                </View>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.memberName}>
                                    {m.member.displayName}
                                  </Text>
                                  <Text style={styles.exactBoardingText}>
                                    {formatBoardingRelationLabel(m)}
                                  </Text>
                                </View>
                              </View>
                            </React.Fragment>
                          ))}
                        </View>
                      ))
                    ) : (
                      <View style={styles.noExactCard}>
                        <Ionicons
                          name="train-outline"
                          size={18}
                          color="#71717a"
                          style={{ marginRight: 10 }}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.noExactTitle}>
                            Nessuno sul tuo treno attuale
                          </Text>
                          <Text style={styles.noExactSub}>
                            {altTrains.length > 0
                              ? `Ci sono ${altTrains.length} ${
                                  altTrains.length === 1
                                    ? "treno alternativo"
                                    : "treni alternativi"
                                } in comune qui sotto.`
                              : "Nessun amico su questa fascia oraria."}
                          </Text>
                        </View>
                      </View>
                    )}

                    {/* SEZIONE 2: Menu a tendina "Treni scelti dagli amici" (indipendente dalle mie coincidenze, raggruppati per treno) */}
                    {friendsChosenTrains.length > 0 && (
                      <View style={styles.accordionCard}>
                        <TouchableOpacity
                          style={styles.accordionHeader}
                          activeOpacity={0.75}
                          onPress={() => toggleFriendsTrainsForDay(day.dayIdx)}
                        >
                          <View style={styles.accordionHeaderLeft}>
                            <View style={styles.accordionIconBox}>
                              <Ionicons
                                name="train-outline"
                                size={15}
                                color="#34d399"
                              />
                            </View>
                            <Text style={styles.accordionTitle}>
                              Treni scelti dagli amici
                            </Text>
                          </View>
                          <View style={styles.accordionHeaderRight}>
                            <View style={styles.countPill}>
                              <Text style={styles.countPillText}>
                                {friendsChosenTrains.length}
                              </Text>
                            </View>
                            <Ionicons
                              name={
                                isFriendsChosenOpen
                                  ? "chevron-up"
                                  : "chevron-down"
                              }
                              size={17}
                              color="#8e8e93"
                            />
                          </View>
                        </TouchableOpacity>

                        {isFriendsChosenOpen && (
                          <View style={styles.accordionBody}>
                            {friendsChosenTrains.map((group, gIdx) => (
                              <React.Fragment
                                key={`friend-chosen-${group.cleanNumber}`}
                              >
                                {gIdx > 0 && <View style={styles.separator} />}
                                <View style={styles.altTrainBlock}>
                                  <View style={styles.altTrainTopRow}>
                                    <View style={styles.altTrainIdRow}>
                                      <Text style={styles.altTrainNumber}>
                                        {group.trainNumber}
                                      </Text>
                                      {group.earliestDepartureTime ? (
                                        <Text style={styles.altTrainTime}>
                                          · {group.earliestDepartureTime}
                                        </Text>
                                      ) : null}
                                    </View>
                                    {group.members.length > 1 && (
                                      <View style={styles.countPill}>
                                        <Text style={styles.countPillText}>
                                          {group.members.length} amici
                                        </Text>
                                      </View>
                                    )}
                                  </View>

                                  <View style={styles.altFriendsList}>
                                    {group.members.map((fm) => (
                                      <View
                                        key={`${fm.member.id}_${group.cleanNumber}`}
                                        style={styles.altFriendRow}
                                      >
                                        <View
                                          style={[
                                            styles.miniAvatar,
                                            {
                                              backgroundColor:
                                                fm.member.avatarColor,
                                            },
                                          ]}
                                        >
                                          <Text style={styles.miniAvatarText}>
                                            {fm.member.avatarInitials}
                                          </Text>
                                        </View>
                                        <View style={{ flex: 1 }}>
                                          <Text style={styles.altFriendName}>
                                            {fm.member.displayName}
                                          </Text>
                                          <Text
                                            style={[
                                              styles.altFriendText,
                                              { color: "#cbd5e1" },
                                            ]}
                                          >
                                            {fm.departureStation &&
                                            fm.departureTime
                                              ? `Da ${fm.departureStation} · ${fm.departureTime}${fm.arrivalTime ? ` → ${fm.arrivalTime}` : ""}`
                                              : fm.departureTime
                                                ? `Partenza ${fm.departureTime}`
                                                : fm.departureStation ||
                                                  "Treno di giornata"}
                                          </Text>
                                        </View>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              </React.Fragment>
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {/* SEZIONE 3: Accordion Treni in comune (chiuso di default) */}
                    {altTrains.length > 0 && (
                      <View style={styles.accordionCard}>
                        <TouchableOpacity
                          style={styles.accordionHeader}
                          activeOpacity={0.75}
                          onPress={() => toggleAltForDay(day.dayIdx)}
                        >
                          <View style={styles.accordionHeaderLeft}>
                            <View style={styles.accordionIconBox}>
                              <Ionicons
                                name="swap-horizontal"
                                size={15}
                                color="#34d399"
                              />
                            </View>
                            <Text style={styles.accordionTitle}>
                              Treni in comune
                            </Text>
                          </View>
                          <View style={styles.accordionHeaderRight}>
                            <View style={styles.countPill}>
                              <Text style={styles.countPillText}>
                                {altTrains.length}
                              </Text>
                            </View>
                            <Ionicons
                              name={isAltOpen ? "chevron-up" : "chevron-down"}
                              size={17}
                              color="#8e8e93"
                            />
                          </View>
                        </TouchableOpacity>

                        {isAltOpen && (
                          <View style={styles.accordionBody}>
                            {altTrains.map((group, gIdx) => (
                              <React.Fragment key={group.cleanNumber}>
                                {gIdx > 0 && <View style={styles.separator} />}
                                <View style={styles.altTrainBlock}>
                                  <View style={styles.altTrainTopRow}>
                                    <View style={styles.altTrainIdRow}>
                                      <Text style={styles.altTrainNumber}>
                                        {group.trainNumber}
                                      </Text>
                                      {group.hasPreferred && (
                                        <Ionicons
                                          name="star"
                                          size={12}
                                          color="#fbbf24"
                                          style={{ marginLeft: 5 }}
                                        />
                                      )}
                                      {group.myDepartureTime ? (
                                        <Text style={styles.altTrainTime}>
                                          · {group.myDepartureTime}
                                        </Text>
                                      ) : null}
                                    </View>
                                    <TouchableOpacity
                                      style={styles.choosePill}
                                      activeOpacity={0.75}
                                      onPress={() => {
                                        onSelectTrainMatch(
                                          group.trainNumber,
                                          group.direction,
                                          day.dayIdx,
                                        );
                                        handleCloseSheet();
                                      }}
                                    >
                                      <Text style={styles.choosePillText}>
                                        Scegli
                                      </Text>
                                    </TouchableOpacity>
                                  </View>

                                  <View style={styles.altFriendsList}>
                                    {group.matches.map((m) => {
                                      const isTaking = Boolean(
                                        m.isMemberCertifiedTrain,
                                      );
                                      return (
                                        <View
                                          key={`${m.member.id}_${group.cleanNumber}`}
                                          style={styles.altFriendRow}
                                        >
                                          <View
                                            style={[
                                              styles.miniAvatar,
                                              {
                                                backgroundColor:
                                                  m.member.avatarColor,
                                              },
                                            ]}
                                          >
                                            <Text style={styles.miniAvatarText}>
                                              {m.member.avatarInitials}
                                            </Text>
                                          </View>
                                          <View style={{ flex: 1 }}>
                                            <Text style={styles.altFriendName}>
                                              {m.member.displayName}
                                            </Text>
                                            <Text
                                              style={[
                                                styles.altFriendText,
                                                isTaking && { color: "#cbd5e1" },
                                              ]}
                                            >
                                              {isTaking
                                                ? formatConfirmedCompactBoarding(m)
                                                : formatCompactBoarding(m)}
                                            </Text>
                                          </View>
                                        </View>
                                      );
                                    })}
                                  </View>
                                </View>
                              </React.Fragment>
                            ))}
                          </View>
                        )}
                      </View>
                    )}
                  </ScrollView>
                );
              })}
            </ScrollView>
          </>
        )}
      </View>
    </NativeSheetModal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  incomingContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  controlsHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: "500",
    color: "#8e8e93",
    textTransform: "uppercase",
    letterSpacing: -0.08,
    marginLeft: 16,
    marginBottom: 8,
    marginTop: 14,
  },
  groupedCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginHorizontal: 14,
  },

  /* Segmented Control Andata / Ritorno */
  switcherContainer: {
    marginBottom: 10,
  },
  nativeSegmentedControl: {
    height: 36,
    width: "100%",
  },
  customSegmentedControl: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  customSegmentBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#2c2c2e",
  },
  customSegmentText: {
    fontSize: 13,
    color: "#a1a1aa",
    fontWeight: "600",
  },
  customSegmentTextActive: {
    color: "#ffffff",
    fontWeight: "700",
  },

  /* Slider Giorni identico alla home Viaggio (solo LUN-VEN) */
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
  daySegmentLabel: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: "800",
    color: "#a1a1aa",
    textAlign: "center",
    includeFontPadding: false,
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

  /* Hero Card match esatti */
  exactHeroCard: {
    backgroundColor: "rgba(16, 185, 129, 0.10)",
    borderRadius: CARD_RADIUS.cardLarge,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.30)",
    overflow: "hidden",
  },
  exactHeroHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(16, 185, 129, 0.22)",
  },
  trainNumberPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  trainNumberPillText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#ecfdf5",
  },
  exactTimeText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#a7f3d0",
  },
  exactMemberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 11,
  },
  exactSeparator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(16, 185, 129, 0.2)",
    marginHorizontal: 14,
  },
  exactBoardingText: {
    fontSize: 13,
    color: "#a7f3d0",
    marginTop: 2,
    lineHeight: 17,
  },

  /* Stato nessun match esatto */
  noExactCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  noExactTitle: {
    fontSize: 14.5,
    fontWeight: "600",
    color: "#e4e4e7",
  },
  noExactSub: {
    fontSize: 12.5,
    color: "#8e8e93",
    marginTop: 2,
    lineHeight: 17,
  },

  /* Accordion Card */
  accordionCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
    marginTop: 14,
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  accordionHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  accordionIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  accordionTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#ffffff",
  },
  accordionHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  countPill: {
    minWidth: 24,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  countPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#34d399",
  },
  accordionBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },

  /* Treno alternativo raggruppato */
  altTrainBlock: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  altTrainTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  altTrainIdRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  altTrainNumber: {
    fontSize: 15,
    fontWeight: "700",
    color: "#ffffff",
  },
  altTrainTime: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "#a1a1aa",
    marginLeft: 6,
  },
  choosePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
  },
  choosePillText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#34d399",
  },
  altFriendsList: {
    marginTop: 8,
    gap: 6,
  },
  altFriendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  miniAvatarText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  altFriendText: {
    flex: 1,
    fontSize: 13,
    color: "#a1a1aa",
    lineHeight: 17,
  },
  altFriendName: {
    fontSize: 13,
    color: "#e4e4e7",
    fontWeight: "600",
  },

  /* Richieste & Avatar */
  requestRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#ffffff",
  },
  memberName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#ffffff",
  },
  memberSub: {
    fontSize: 12.5,
    color: "#8e8e93",
    marginTop: 1,
  },
  declineBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: "rgba(239, 68, 68, 0.14)",
  },
  declineBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#ef4444",
  },
  acceptBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  acceptBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#ffffff",
  },

  /* Empty state */
  emptyCard: {
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.08)",
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: "center",
    marginTop: 12,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13.5,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 19,
  },
});
