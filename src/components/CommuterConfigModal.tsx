import {
  CARD_RADIUS,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
} from "@/constants/theme";
import {
  INPUT_PLACEHOLDER_COLOR,
  INPUT_TEXT_STYLE,
} from "@/constants/inputField";
import { CommuterSegmented } from "./CommuterSegmented";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import {
  DarkTheme,
  NavigationContainer,
  NavigationIndependentTree,
  useNavigation,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Constants, { ExecutionEnvironment } from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, Polyline } from "react-native-maps";
import {
  CommuterConfig,
  StationInfo,
  TrainPreferences,
} from "../types/commuter";
import {
  DEFAULT_STRIKE_ALERTS,
  DEFAULT_TRAIN_PREFERENCES,
} from "../utils/commuterStorage";
import {
  calculateDrivingEstimate,
  DrivingEstimate,
  getStationNavigationQuery,
  PlaceSuggestion,
  searchPlaces,
} from "../utils/drivingRouter";
import {
  deduplicatePreferredTrainsMap,
  getAllPreferredTrains,
  NormalizedPreferredTrain,
} from "../utils/preferredTrains";
import {
  ALL_STATIONS,
  searchStations,
  searchStationsLocal,
} from "../utils/trenitaliaApi";
import { SwipeToDeleteRow } from "./SwipeToDeleteRow";

const isNativeIos =
  Platform.OS === "ios" &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

interface Props {
  visible: boolean;
  config: CommuterConfig;
  onClose: () => void;
  onSave: (newConfig: CommuterConfig) => void;
}

const RootModalStack = createNativeStackNavigator();
const CommuterModalStack = createNativeStackNavigator();

interface CommuterModalContextType {
  theme: any;
  isUnconfigured: boolean;
  isInitComplete: boolean;
  sheetTitle: string;
  initOriginAddress: string;
  setInitOriginAddress: React.Dispatch<React.SetStateAction<string>>;
  initOriginCoords: { lat: number; lon: number } | undefined;
  setInitOriginCoords: React.Dispatch<
    React.SetStateAction<{ lat: number; lon: number } | undefined>
  >;
  initCarMode: "yes" | "no" | null;
  setInitCarMode: React.Dispatch<React.SetStateAction<"yes" | "no" | null>>;
  initParkingBufferMinutes: number | null;
  setInitParkingBufferMinutes: React.Dispatch<
    React.SetStateAction<number | null>
  >;
  initDepartureStation: StationInfo | null;
  setInitDepartureStation: React.Dispatch<
    React.SetStateAction<StationInfo | null>
  >;
  initArrivalStation: StationInfo | null;
  setInitArrivalStation: React.Dispatch<
    React.SetStateAction<StationInfo | null>
  >;
  initBufferMinutes: number | null;
  setInitBufferMinutes: React.Dispatch<React.SetStateAction<number | null>>;
  initIncludeIntercity: boolean;
  setInitIncludeIntercity: React.Dispatch<React.SetStateAction<boolean>>;
  initTrainPreferences: TrainPreferences;
  setInitTrainPreferences: React.Dispatch<
    React.SetStateAction<TrainPreferences>
  >;
  initUrbanMode: "auto" | "walk";
  setInitUrbanMode: React.Dispatch<React.SetStateAction<"auto" | "walk">>;
  initDrivingEstimate: DrivingEstimate | null;
  initCalculatingDriving: boolean;
  initRouteSelectionMode: "auto" | "fixed";
  initSelectedRouteId: string | undefined;
  handleSelectInitCarRoute: (mode: "auto" | "fixed", routeId?: string) => void;
  localConfig: CommuterConfig;
  setLocalConfig: React.Dispatch<React.SetStateAction<CommuterConfig>>;
  drivingEstimate: DrivingEstimate | null;
  calculatingDriving: boolean;
  handleSelectCarRoute: (mode: "auto" | "fixed", routeId?: string) => void;
  placeSearchActive: boolean;
  setPlaceSearchActive: React.Dispatch<React.SetStateAction<boolean>>;
  placeSuggestions: PlaceSuggestion[];
  setPlaceSuggestions: React.Dispatch<React.SetStateAction<PlaceSuggestion[]>>;
  searchingPlaces: boolean;
  searchAddress: string;
  selectPlace: (place: PlaceSuggestion) => void;
  handleSelectDeparture: (station: StationInfo) => void;
  handleSelectArrival: (station: StationInfo) => void;
  handleSaveInit: () => void;
  handleSave: () => void;
  onClose: () => void;
  isDepartureInQuick: boolean;
  isArrivalInQuick: boolean;
  filteredStations: StationInfo[];
  setFilteredStations: React.Dispatch<React.SetStateAction<StationInfo[]>>;
  searchingStations: boolean;
  stationSearchQuery: string;
  setStationSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  getSelectedStationCode: (type: "departure" | "arrival") => string | undefined;
  handleSelectStation: (
    station: StationInfo,
    type: "departure" | "arrival",
  ) => void;
  handleStationSearchChange: (text: string) => void;
  persistTrainPreferencesImmediately: (next: TrainPreferences) => void;
}

const CommuterModalContext = React.createContext<CommuterModalContextType>(
  null as any,
);
const useCommuterModal = () => React.useContext(CommuterModalContext);

function RootPlaceholderScreen() {
  return <View style={{ flex: 1, backgroundColor: "transparent" }} />;
}

// Stazioni celebri e universalmente note come opzioni rapide
const QUICK_DEPARTURES: StationInfo[] = [
  { name: "ROMA TERMINI", code: "S08409", shortName: "Roma Termini" },
  { name: "ROMA TIBURTINA", code: "S08217", shortName: "Roma Tiburtina" },
  {
    name: "FIRENZE SANTA MARIA NOVELLA",
    code: "S06421",
    shortName: "Firenze SMN",
  },
  { name: "NAPOLI CENTRALE", code: "S09218", shortName: "Napoli C.le" },
  { name: "BOLOGNA CENTRALE", code: "S05043", shortName: "Bologna C.le" },
  { name: "MILANO CENTRALE", code: "S01700", shortName: "Milano C.le" },
  { name: "PERUGIA", code: "S07004", shortName: "Perugia" },
  { name: "TERNI", code: "S07226", shortName: "Terni" },
];

const QUICK_ARRIVALS: StationInfo[] = [
  { name: "ROMA TERMINI", code: "S08409", shortName: "Roma Termini" },
  { name: "ROMA TIBURTINA", code: "S08217", shortName: "Roma Tiburtina" },
  { name: "ROMA OSTIENSE", code: "S08406", shortName: "Roma Ostiense" },
  { name: "ROMA TUSCOLANA", code: "S08408", shortName: "Roma Tuscolana" },
  { name: "ROMA S. PIETRO", code: "S08402", shortName: "Roma S. Pietro" },
];

const STATION_SHORT_NAMES: Record<string, string> = {
  S06421: "Firenze SMN",
  S05043: "Bologna C.le",
  S01700: "Milano C.le",
  S09218: "Napoli C.le",
  S08409: "Roma Termini",
  S08217: "Roma Tiburtina",
  S08406: "Roma Ostiense",
  S08408: "Roma Tuscolana",
  S08402: "Roma S. Pietro",
  S07004: "Perugia",
  S07226: "Terni",
};

const PARKING_OPTIONS = [5, 10, 15, 20];
const BUFFER_OPTIONS = [5, 10, 15, 20];

const ITEM_HEIGHT = 54;

const stationKeyExtractor = (item: StationInfo) => `${item.code}_${item.name}`;

const getStationItemLayout = (_: any, index: number) => ({
  length: ITEM_HEIGHT,
  offset: ITEM_HEIGHT * index,
  index,
});

interface StationRowProps {
  station: StationInfo;
  isSelected: boolean;
  isFirst: boolean;
  isLast: boolean;
  primaryColor: string;
  accentColor: string;
  subtleColor: string;
  onPress: (st: StationInfo) => void;
}

const StationRowItem = React.memo(function StationRowItem({
  station,
  isSelected,
  isFirst,
  isLast,
  primaryColor,
  accentColor,
  subtleColor,
  onPress,
}: StationRowProps) {
  return (
    <TouchableOpacity
      style={[
        styles.iosStationRow,
        isFirst && styles.iosStationRowFirst,
        isLast && styles.iosStationRowLast,
        isSelected && { backgroundColor: `${primaryColor}20` },
      ]}
      activeOpacity={0.72}
      onPress={() => onPress(station)}
    >
      <View
        style={[
          styles.iosStationIconBox,
          {
            backgroundColor: isSelected ? primaryColor : subtleColor,
          },
        ]}
      >
        <Ionicons
          name={isSelected ? "train" : "train-outline"}
          size={15}
          color={isSelected ? "#ffffff" : accentColor}
        />
      </View>
      <View style={styles.iosStationRowBody}>
        <Text
          style={[
            styles.iosStationRowName,
            isSelected && {
              color: "#ffffff",
              fontWeight: "700",
            },
          ]}
          numberOfLines={1}
        >
          {STATION_SHORT_NAMES[station.code] || station.shortName || station.name}
        </Text>
      </View>
      {isSelected ? (
        <Ionicons name="checkmark-circle" size={19} color={accentColor} />
      ) : null}
      {!isLast && <View style={styles.iosStationRowDivider} />}
    </TouchableOpacity>
  );
});

const EARLY_LEAVE_OPTIONS = [10, 15, 20, 30];
const WEEKDAY_NAMES_FULL = [
  "Domenica",
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
];

function TrainPreferencesSection({
  includeIntercity,
  onToggleIntercity,
  trainPreferences,
  onChangeTrainPreferences,
  onOpenPreferredTrains,
  theme,
}: {
  includeIntercity: boolean;
  onToggleIntercity: (val: boolean) => void;
  trainPreferences: TrainPreferences;
  onChangeTrainPreferences: (next: TrainPreferences) => void;
  onOpenPreferredTrains?: () => void;
  theme: {
    primary: string;
    accent: string;
    bg: string;
    border: string;
    subtle?: string;
  };
  isInitMode?: boolean;
}) {
  const prefs: Required<TrainPreferences> = {
    ...DEFAULT_TRAIN_PREFERENCES,
    ...trainPreferences,
  };
  const effectiveEarlyLeave = prefs.smartReturnEnabled
    ? prefs.maxEarlyLeaveMinutes
    : 0;
  const preferredCount = getAllPreferredTrains(prefs).length;
  const isSmartActive = Boolean(
    prefs.smartReturnEnabled && prefs.maxEarlyLeaveMinutes > 0,
  );

  return (
    <View style={styles.iosTrainPrefsGroup}>
        {/* 1. Treni preferiti */}
        <TouchableOpacity
          style={styles.iosTrainPrefsRow}
          activeOpacity={0.72}
          onPress={onOpenPreferredTrains}
        >
          <View
            style={[
              styles.iosTrainPrefsIconBox,
              {
                backgroundColor:
                  preferredCount > 0
                    ? "rgba(251, 191, 36, 0.16)"
                    : theme.subtle || `${theme.primary}18`,
              },
            ]}
          >
            <Ionicons
              name={preferredCount > 0 ? "star" : "star-outline"}
              size={15}
              color={preferredCount > 0 ? "#fbbf24" : theme.accent}
            />
          </View>
          <View style={styles.iosTrainPrefsTextCol}>
            <Text style={styles.iosTrainPrefsTitle}>Treni preferiti</Text>
            <Text style={styles.iosTrainPrefsSub} numberOfLines={2}>
              {preferredCount > 0
                ? `${preferredCount} ${preferredCount === 1 ? "preferenza salvata" : "preferenze salvate"} · Tocca per gestire`
                : 'Impostabile dalla stella "Preferenza" in Viaggio'}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {preferredCount > 0 && (
              <View
                style={[
                  styles.preferredCountBadge,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.subtle || theme.bg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.preferredCountBadgeText,
                    { color: theme.accent },
                  ]}
                >
                  {preferredCount}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={16} color="#636366" />
          </View>
        </TouchableOpacity>

        <View style={styles.iosTrainPrefsDivider} />

        {/* 2. Consiglio treno smart */}
        <View style={styles.iosTrainPrefsRowBlock}>
          <View style={styles.iosTrainPrefsRowInner}>
            <View
              style={[
                styles.iosTrainPrefsIconBox,
                {
                  backgroundColor: isSmartActive
                    ? "rgba(245, 158, 11, 0.16)"
                    : theme.subtle || `${theme.primary}18`,
                },
              ]}
            >
              <Ionicons
                name="sparkles"
                size={14}
                color={isSmartActive ? "#fbbf24" : theme.accent}
              />
            </View>
            <View style={styles.iosTrainPrefsTextCol}>
              <Text style={styles.iosTrainPrefsTitle}>
                Consiglio treno smart
              </Text>
              <Text style={styles.iosTrainPrefsSub}>
                Minuti massimi di lezione che puoi perdere per un treno più
                comodo. Al rientro viene consigliato solo se arrivi prima di più
                minuti rispetto a quelli persi.
              </Text>
            </View>
            <Switch
              value={isSmartActive}
              onValueChange={(val) =>
                onChangeTrainPreferences({
                  ...prefs,
                  smartReturnEnabled: val,
                  maxEarlyLeaveMinutes: val
                    ? prefs.maxEarlyLeaveMinutes > 0
                      ? prefs.maxEarlyLeaveMinutes
                      : 15
                    : prefs.maxEarlyLeaveMinutes,
                })
              }
              trackColor={{ false: "#2c2c2e", true: theme.primary }}
              thumbColor="#ffffff"
              ios_backgroundColor="#2c2c2e"
            />
          </View>

          {isSmartActive && (
            <View style={[styles.timeBufferContainer, { marginTop: 12 }]}>
              <View style={styles.timeQuickRow}>
                {EARLY_LEAVE_OPTIONS.map((mins) => {
                  const isSelected = effectiveEarlyLeave === mins;
                  return (
                    <TouchableOpacity
                      key={mins}
                      style={[
                        styles.timeQuickChip,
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
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      onPress={() =>
                        onChangeTrainPreferences({
                          ...prefs,
                          smartReturnEnabled: true,
                          maxEarlyLeaveMinutes: mins,
                        })
                      }
                    >
                      <Ionicons
                        name={isSelected ? "checkmark-circle" : "time-outline"}
                        size={12}
                        color={isSelected ? theme.accent : "#8e8e93"}
                        style={{ marginRight: 3 }}
                      />
                      <Text
                        style={[
                          styles.chipText,
                          isSelected && [
                            styles.chipTextActive,
                            { color: theme.accent },
                          ],
                          { fontSize: 12 },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {`${mins} min`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.timeStepperCenteredRow}>
                <TouchableOpacity
                  style={[
                    styles.stepperBtn,
                    effectiveEarlyLeave <= 1 && { opacity: 0.35 },
                  ]}
                  disabled={effectiveEarlyLeave <= 1}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  onPress={() =>
                    onChangeTrainPreferences({
                      ...prefs,
                      smartReturnEnabled: true,
                      maxEarlyLeaveMinutes: Math.max(
                        1,
                        effectiveEarlyLeave - 1,
                      ),
                    })
                  }
                >
                  <Ionicons name="remove" size={16} color="#ffffff" />
                </TouchableOpacity>
                <View
                  style={[
                    styles.fineStepValuePill,
                    {
                      borderColor: theme.primary,
                      backgroundColor: theme.subtle || `${theme.primary}18`,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                    },
                  ]}
                >
                  <Text
                    style={[styles.fineStepValueText, { color: theme.accent }]}
                  >
                    {`${effectiveEarlyLeave} min`}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  onPress={() =>
                    onChangeTrainPreferences({
                      ...prefs,
                      smartReturnEnabled: true,
                      maxEarlyLeaveMinutes: effectiveEarlyLeave + 1,
                    })
                  }
                >
                  <Ionicons name="add" size={16} color="#ffffff" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        <View style={styles.iosTrainPrefsDivider} />

        {/* 3. Includi treni Intercity */}
        <View style={styles.iosTrainPrefsRow}>
          <View
            style={[
              styles.iosTrainPrefsIconBox,
              { backgroundColor: theme.subtle || `${theme.primary}18` },
            ]}
          >
            <Ionicons
              name="speedometer-outline"
              size={15}
              color={theme.accent}
            />
          </View>
          <View style={styles.iosTrainPrefsTextCol}>
            <Text style={styles.iosTrainPrefsTitle}>
              Includi treni Intercity
            </Text>
            <Text style={styles.iosTrainPrefsSub}>
              Mostra anche i treni Intercity (IC) tra le soluzioni
            </Text>
          </View>
          <Switch
            value={Boolean(includeIntercity)}
            onValueChange={onToggleIntercity}
            trackColor={{ false: "#2c2c2e", true: theme.primary }}
            thumbColor="#ffffff"
            ios_backgroundColor="#2c2c2e"
          />
        </View>
      </View>
    );
}

function CommuterConfigModalContent({
  config,
  onClose,
  onSave,
}: Omit<Props, "visible">) {
  const { theme } = useTheme();
  const [localConfig, setLocalConfig] = useState<CommuterConfig>(() =>
    JSON.parse(JSON.stringify(config)),
  );
  const [stationSearchQuery, setStationSearchQuery] = useState("");
  const [filteredStations, setFilteredStations] =
    useState<StationInfo[]>(ALL_STATIONS);
  const [searchingStations, setSearchingStations] = useState(false);
  const [drivingEstimate, setDrivingEstimate] =
    useState<DrivingEstimate | null>(null);
  const [calculatingDriving, setCalculatingDriving] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>(
    [],
  );
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [placeSearchActive, setPlaceSearchActive] = useState(false);

  const isUnconfigured =
    !config?.enabled ||
    !config?.originAddress ||
    config?.originAddress.trim() === "";

  const [initOriginAddress, setInitOriginAddress] = useState("");
  const [initOriginCoords, setInitOriginCoords] = useState<
    { lat: number; lon: number } | undefined
  >(undefined);
  const [initCarMode, setInitCarMode] = useState<"yes" | "no" | null>(null);
  const [initParkingBufferMinutes, setInitParkingBufferMinutes] = useState<
    number | null
  >(null);
  const [initDepartureStation, setInitDepartureStation] =
    useState<StationInfo | null>(null);
  const [initArrivalStation, setInitArrivalStation] =
    useState<StationInfo | null>(null);
  const [initBufferMinutes, setInitBufferMinutes] = useState<number | null>(
    10,
  );
  const [initIncludeIntercity, setInitIncludeIntercity] =
    useState<boolean>(false);
  const [initTrainPreferences, setInitTrainPreferences] =
    useState<TrainPreferences>(() => ({
      ...DEFAULT_TRAIN_PREFERENCES,
    }));
  const [initUrbanMode, setInitUrbanMode] = useState<"auto" | "walk">("auto");
  const [initDrivingEstimate, setInitDrivingEstimate] =
    useState<DrivingEstimate | null>(null);
  const [initCalculatingDriving, setInitCalculatingDriving] = useState(false);
  const [initRouteSelectionMode, setInitRouteSelectionMode] = useState<
    "auto" | "fixed"
  >("auto");
  const [initSelectedRouteId, setInitSelectedRouteId] = useState<
    string | undefined
  >(undefined);

  // Calcolo automatico della stima stradale in modalità inizializzazione
  useEffect(() => {
    if (
      !isUnconfigured ||
      initCarMode !== "yes" ||
      placeSearchActive ||
      initOriginAddress.trim().length < 2 ||
      !initDepartureStation
    ) {
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const fetchDriveEstimate = async () => {
      setInitCalculatingDriving(true);
      try {
        const est = await calculateDrivingEstimate(
          initOriginAddress,
          initDepartureStation.shortName || initDepartureStation.name,
          undefined,
          initOriginCoords,
          undefined,
          controller.signal,
          {
            direction: "outbound",
            routeSelectionMode: initRouteSelectionMode,
            selectedRouteId: initSelectedRouteId,
          },
        );
        if (!cancelled && !controller.signal.aborted) {
          const roundedDuration = Math.max(1, Math.round(est.durationMinutes));
          setInitDrivingEstimate({
            ...est,
            durationMinutes: roundedDuration,
          });
          if (
            initRouteSelectionMode === "fixed" &&
            est.activeRouteId &&
            est.activeRouteId !== initSelectedRouteId
          ) {
            setInitSelectedRouteId(est.activeRouteId);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn("Errore calcolo guida:", err);
        }
      } finally {
        if (!cancelled) setInitCalculatingDriving(false);
      }
    };

    const timer = setTimeout(fetchDriveEstimate, 350);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    isUnconfigured,
    initCarMode,
    placeSearchActive,
    initOriginAddress,
    initOriginCoords,
    initDepartureStation,
    initRouteSelectionMode,
    initSelectedRouteId,
  ]);

  // Calcolo automatico della stima di guida e scoperta percorsi (03:00 base + traffico attuale) in modalità modifica
  const originCoords = localConfig.originCoords;
  const prevOriginStationKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (isUnconfigured || !localConfig.carLeg.enabled || placeSearchActive) {
      return;
    }
    const pairKey = `${localConfig.originAddress.trim()}|${originCoords?.lat?.toFixed(4) ?? ""}|${originCoords?.lon?.toFixed(4) ?? ""}|${localConfig.departureStation.shortName || localConfig.departureStation.name}`;
    const pairChanged =
      prevOriginStationKeyRef.current !== null &&
      prevOriginStationKeyRef.current !== pairKey;
    prevOriginStationKeyRef.current = pairKey;

    let cancelled = false;
    const controller = new AbortController();
    const fetchDriveEstimate = async () => {
      setCalculatingDriving(true);
      try {
        const est = await calculateDrivingEstimate(
          localConfig.originAddress,
          localConfig.departureStation.shortName ||
            localConfig.departureStation.name,
          undefined,
          originCoords,
          undefined,
          controller.signal,
          {
            direction: "outbound",
            routeSelectionMode:
              localConfig.carLeg.routeSelectionMode || "auto",
            selectedRouteId: pairChanged
              ? undefined
              : localConfig.carLeg.selectedRouteId,
            savedRoutes: pairChanged
              ? undefined
              : localConfig.carLeg.savedRoutes,
          },
        );
        if (!cancelled && !controller.signal.aborted) {
          const baseDuration = Math.max(
            1,
            Math.round(est.baseDurationMinutes || est.durationMinutes),
          );
          const trafficDelay = Math.max(
            0,
            Math.round(est.trafficDelayMinutes || 0),
          );
          const totalDuration = Math.max(1, baseDuration + trafficDelay);
          setDrivingEstimate({
            ...est,
            durationMinutes: totalDuration,
            baseDurationMinutes: baseDuration,
            trafficDelayMinutes: trafficDelay,
          });
          setLocalConfig((prev) => ({
            ...prev,
            carLeg: {
              ...prev.carLeg,
              durationMinutes: totalDuration,
              baseDurationMinutes: baseDuration,
              returnBaseDurationMinutes:
                est.returnBaseDurationMinutes ?? baseDuration,
              trafficDelayMinutes: trafficDelay,
              trafficCondition: est.trafficCondition,
              trafficFluency: est.fluencyStatus,
              distanceKm: est.distanceKm,
              routeSelectionMode:
                est.routeSelectionMode ||
                prev.carLeg.routeSelectionMode ||
                "auto",
              selectedRouteId:
                (est.routeSelectionMode || prev.carLeg.routeSelectionMode) ===
                "fixed"
                  ? est.activeRouteId || prev.carLeg.selectedRouteId
                  : undefined,
              activeRouteName: est.activeRouteName,
              savedRoutes: est.savedBaseRoutes || prev.carLeg.savedRoutes,
              stationAddress: getStationNavigationQuery(
                prev.departureStation.shortName || prev.departureStation.name,
              ),
            },
          }));
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn("Errore calcolo guida:", err);
        }
      } finally {
        if (!cancelled) setCalculatingDriving(false);
      }
    };

    const timer = setTimeout(fetchDriveEstimate, 300);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    isUnconfigured,
    placeSearchActive,
    localConfig.originAddress,
    originCoords,
    localConfig.departureStation.shortName,
    localConfig.departureStation.name,
    localConfig.carLeg.enabled,
    localConfig.carLeg.routeSelectionMode,
    localConfig.carLeg.selectedRouteId,
    localConfig.carLeg.savedRoutes,
  ]);

  const handleSelectInitCarRoute = useCallback(
    (mode: "auto" | "fixed", routeId?: string) => {
      setInitRouteSelectionMode(mode);
      setInitSelectedRouteId(mode === "fixed" ? routeId : undefined);
      setInitDrivingEstimate((prev) => {
        if (!prev || !prev.availableRoutes || prev.availableRoutes.length === 0) {
          return prev;
        }
        const fastest =
          prev.availableRoutes.find((r) => r.isRecommendedFastest) ||
          prev.availableRoutes[0];
        const chosen =
          mode === "fixed" && routeId
            ? prev.availableRoutes.find((r) => r.id === routeId) || fastest
            : fastest;
        const cond =
          chosen.trafficDelayMinutes > 0
            ? `Traffico su ${chosen.name} (+${chosen.trafficDelayMinutes} min rispetto al tempo base)`
            : `Strada libera su ${chosen.name}`;
        return {
          ...prev,
          durationMinutes: chosen.currentDurationMinutes,
          baseDurationMinutes: chosen.baseDurationMinutes,
          trafficDelayMinutes: chosen.trafficDelayMinutes,
          distanceKm: chosen.distanceKm,
          fluencyStatus: chosen.fluencyStatus,
          trafficCondition: cond,
          activeRouteId: chosen.id,
          activeRouteName: chosen.name,
          activeRouteRoadsDetail: chosen.roadsDetail,
          routeSelectionMode: mode === "fixed" && routeId ? "fixed" : "auto",
        };
      });
    },
    [],
  );

  const handleSelectCarRoute = useCallback(
    (mode: "auto" | "fixed", routeId?: string) => {
      const routes = drivingEstimate?.availableRoutes || [];
      if (routes.length === 0) {
        setLocalConfig((prev) => ({
          ...prev,
          carLeg: {
            ...prev.carLeg,
            routeSelectionMode: mode,
            selectedRouteId: mode === "fixed" ? routeId : undefined,
          },
        }));
        return;
      }

      const fastest =
        routes.find((r) => r.isRecommendedFastest) || routes[0];
      const chosen =
        mode === "fixed" && routeId
          ? routes.find((r) => r.id === routeId) || fastest
          : fastest;
      const effectiveMode: "auto" | "fixed" =
        mode === "fixed" && routeId ? "fixed" : "auto";
      const cond =
        chosen.trafficDelayMinutes > 0
          ? `Traffico su ${chosen.name} (+${chosen.trafficDelayMinutes} min rispetto al tempo base)`
          : `Strada libera su ${chosen.name}${routes.length > 1 ? (effectiveMode === "fixed" ? " • percorso fisso" : " • scelta automatica") : ""}`;

      setDrivingEstimate((prev) =>
        prev
          ? {
              ...prev,
              durationMinutes: chosen.currentDurationMinutes,
              baseDurationMinutes: chosen.baseDurationMinutes,
              trafficDelayMinutes: chosen.trafficDelayMinutes,
              distanceKm: chosen.distanceKm,
              fluencyStatus: chosen.fluencyStatus,
              trafficCondition: cond,
              activeRouteId: chosen.id,
              activeRouteName: chosen.name,
              activeRouteRoadsDetail: chosen.roadsDetail,
              routeSelectionMode: effectiveMode,
            }
          : prev,
      );

      setLocalConfig((prev) => ({
        ...prev,
        carLeg: {
          ...prev.carLeg,
          durationMinutes: chosen.currentDurationMinutes,
          baseDurationMinutes: chosen.baseDurationMinutes,
          returnBaseDurationMinutes:
            chosen.returnBaseDurationMinutes ?? chosen.baseDurationMinutes,
          trafficDelayMinutes: chosen.trafficDelayMinutes,
          trafficCondition: cond,
          trafficFluency: chosen.fluencyStatus,
          distanceKm: chosen.distanceKm,
          routeSelectionMode: effectiveMode,
          selectedRouteId: effectiveMode === "fixed" ? chosen.id : undefined,
          activeRouteName: chosen.name,
          savedRoutes:
            drivingEstimate?.savedBaseRoutes || prev.carLeg.savedRoutes,
        },
      }));
    },
    [drivingEstimate],
  );

  // Ricerca luoghi in stile Mappe
  const searchAddress = isUnconfigured
    ? initOriginAddress
    : localConfig.originAddress;
  useEffect(() => {
    if (!placeSearchActive || searchAddress.trim().length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingPlaces(true);
      const results = await searchPlaces(searchAddress, controller.signal);
      if (!controller.signal.aborted) {
        setPlaceSuggestions(results);
        setSearchingPlaces(false);
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchAddress, placeSearchActive]);

  const selectPlace = useCallback(
    (place: PlaceSuggestion) => {
      setPlaceSearchActive(false);
      setPlaceSuggestions([]);
      if (isUnconfigured) {
        setInitOriginAddress(place.label);
        setInitOriginCoords({ lat: place.lat, lon: place.lon });
      } else {
        setLocalConfig((prev) => ({
          ...prev,
          originAddress: place.label,
          originCoords: { lat: place.lat, lon: place.lon },
        }));
      }
    },
    [isUnconfigured],
  );

  const stationSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const stationSearchAbortRef = useRef<AbortController | null>(null);
  const stationSearchSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (stationSearchTimerRef.current) {
        clearTimeout(stationSearchTimerRef.current);
      }
      stationSearchAbortRef.current?.abort();
    };
  }, []);

  const handleStationSearchChange = useCallback((text: string) => {
    setStationSearchQuery(text);
    if (stationSearchTimerRef.current) {
      clearTimeout(stationSearchTimerRef.current);
      stationSearchTimerRef.current = null;
    }
    stationSearchAbortRef.current?.abort();
    stationSearchAbortRef.current = null;

    const trimmed = text.trim();
    const seq = ++stationSearchSeqRef.current;

    if (!trimmed) {
      setFilteredStations(ALL_STATIONS);
      setSearchingStations(false);
      return;
    }

    // Risultati locali immediati (0ms, zero rete)
    const localHits = searchStationsLocal(trimmed);
    setFilteredStations(localHits.matches);

    if (trimmed.length < 2 || localHits.strongCount >= 5) {
      setSearchingStations(false);
      return;
    }

    setSearchingStations(true);
    stationSearchTimerRef.current = setTimeout(() => {
      const controller = new AbortController();
      stationSearchAbortRef.current = controller;
      searchStations(trimmed, controller.signal)
        .then((res) => {
          if (
            !controller.signal.aborted &&
            seq === stationSearchSeqRef.current
          ) {
            setFilteredStations(res);
            setSearchingStations(false);
          }
        })
        .catch(() => {
          if (seq === stationSearchSeqRef.current) {
            setSearchingStations(false);
          }
        });
    }, 250);
  }, []);

  const handleSelectDeparture = useCallback((station: StationInfo) => {
    Keyboard.dismiss();
    setLocalConfig((prev) => ({
      ...prev,
      departureStation: station,
      carLeg: {
        ...prev.carLeg,
        stationAddress: getStationNavigationQuery(
          station.shortName || station.name,
        ),
      },
    }));
    setStationSearchQuery("");
  }, []);

  const handleSelectArrival = useCallback((station: StationInfo) => {
    Keyboard.dismiss();
    setLocalConfig((prev) => ({
      ...prev,
      arrivalStation: station,
    }));
    setStationSearchQuery("");
  }, []);

  const handleSelectStation = useCallback(
    (station: StationInfo, type: "departure" | "arrival") => {
      Keyboard.dismiss();
      if (isUnconfigured) {
        if (type === "departure") {
          setInitDepartureStation(station);
        } else {
          setInitArrivalStation(station);
        }
      } else {
        if (type === "departure") {
          handleSelectDeparture(station);
        } else {
          handleSelectArrival(station);
        }
      }
      setStationSearchQuery("");
      setFilteredStations(ALL_STATIONS);
    },
    [isUnconfigured, handleSelectDeparture, handleSelectArrival],
  );

  const getSelectedStationCode = useCallback(
    (type: "departure" | "arrival") => {
      if (isUnconfigured) {
        return type === "departure"
          ? initDepartureStation?.code
          : initArrivalStation?.code;
      }
      return type === "departure"
        ? localConfig.departureStation.code
        : localConfig.arrivalStation.code;
    },
    [
      isUnconfigured,
      initDepartureStation?.code,
      initArrivalStation?.code,
      localConfig.departureStation.code,
      localConfig.arrivalStation.code,
    ],
  );

  const isInitComplete = useMemo(() => {
    const hasOrigin = initOriginAddress.trim().length >= 2;
    const hasCarChoice =
      initCarMode === "no" ||
      (initCarMode === "yes" && initParkingBufferMinutes !== null);
    const hasStations =
      initDepartureStation !== null && initArrivalStation !== null;
    const hasBuffer = initBufferMinutes !== null;
    return hasOrigin && hasCarChoice && hasStations && hasBuffer;
  }, [
    initOriginAddress,
    initCarMode,
    initParkingBufferMinutes,
    initDepartureStation,
    initArrivalStation,
    initBufferMinutes,
  ]);

  const handleSaveInit = useCallback(() => {
    if (!isInitComplete || !initDepartureStation || !initArrivalStation) return;
    const baseMin = Math.ceil(
      initDrivingEstimate?.baseDurationMinutes ||
        initDrivingEstimate?.durationMinutes ||
        15,
    );
    const trafficDelay = Math.max(
      0,
      Math.ceil(initDrivingEstimate?.trafficDelayMinutes || 0),
    );
    const totalDuration = Math.max(2, baseMin + trafficDelay);
    const newConfig: CommuterConfig = {
      ...config,
      enabled: true,
      originAddress: initOriginAddress.trim(),
      originCoords: initOriginCoords,
      carLeg: {
        enabled: initCarMode === "yes",
        durationMinutes: totalDuration,
        baseDurationMinutes: baseMin,
        returnBaseDurationMinutes:
          initDrivingEstimate?.returnBaseDurationMinutes ?? baseMin,
        trafficDelayMinutes: trafficDelay,
        trafficCondition: initDrivingEstimate?.trafficCondition,
        trafficFluency: initDrivingEstimate?.fluencyStatus,
        distanceKm: initDrivingEstimate?.distanceKm || 6.2,
        parkingBufferMinutes: initParkingBufferMinutes ?? 7,
        routeSelectionMode:
          initRouteSelectionMode === "fixed" ? "fixed" : "auto",
        selectedRouteId:
          initRouteSelectionMode === "fixed"
            ? initSelectedRouteId || initDrivingEstimate?.activeRouteId
            : undefined,
        activeRouteName: initDrivingEstimate?.activeRouteName,
        savedRoutes: initDrivingEstimate?.savedBaseRoutes,
        stationAddress: getStationNavigationQuery(
          initDepartureStation.shortName || initDepartureStation.name,
        ),
      },
      departureStation: initDepartureStation,
      arrivalStation: initArrivalStation,
      includeIntercity: initIncludeIntercity,
      trainPreferences: {
        ...DEFAULT_TRAIN_PREFERENCES,
        ...initTrainPreferences,
      },
      strikeAlerts: {
        ...DEFAULT_STRIKE_ALERTS,
        ...(config?.strikeAlerts || {}),
      },
      transitLeg: {
        ...config?.transitLeg,
        preferredMode: initUrbanMode,
      },
      bufferMinutes: initBufferMinutes ?? 10,
    };
    onSave(newConfig);
    onClose();
  }, [
    isInitComplete,
    initDepartureStation,
    initArrivalStation,
    initDrivingEstimate,
    config,
    initOriginAddress,
    initOriginCoords,
    initCarMode,
    initParkingBufferMinutes,
    initBufferMinutes,
    initIncludeIntercity,
    initTrainPreferences,
    initUrbanMode,
    initRouteSelectionMode,
    initSelectedRouteId,
    onSave,
    onClose,
  ]);

  const handleSave = useCallback(() => {
    const baseDuration = Math.ceil(
      localConfig.carLeg.baseDurationMinutes ||
        localConfig.carLeg.durationMinutes ||
        15,
    );
    const trafficDelay = Math.max(
      0,
      Math.ceil(
        localConfig.carLeg.trafficDelayMinutes ??
          drivingEstimate?.trafficDelayMinutes ??
          0,
      ),
    );
    const totalDuration = Math.max(2, baseDuration + trafficDelay);

    onSave({
      ...localConfig,
      enabled: true,
      strikeAlerts: {
        ...DEFAULT_STRIKE_ALERTS,
        ...(localConfig.strikeAlerts || {}),
      },
      carLeg: {
        ...localConfig.carLeg,
        durationMinutes: totalDuration,
        baseDurationMinutes: baseDuration,
        trafficDelayMinutes: trafficDelay,
        trafficCondition:
          localConfig.carLeg.trafficCondition ||
          drivingEstimate?.trafficCondition,
        trafficFluency:
          localConfig.carLeg.trafficFluency || drivingEstimate?.fluencyStatus,
        stationAddress: getStationNavigationQuery(
          localConfig.departureStation.shortName ||
            localConfig.departureStation.name,
        ),
      },
    });
    onClose();
  }, [localConfig, drivingEstimate, onSave, onClose]);

  const isDepartureInQuick = QUICK_DEPARTURES.some(
    (s) => s.code === localConfig.departureStation.code,
  );

  const isArrivalInQuick = QUICK_ARRIVALS.some(
    (s) => s.code === localConfig.arrivalStation.code,
  );

  const sheetTitle = isUnconfigured
    ? "Configura viaggio"
    : "Impostazioni viaggio";

  const latestConfigRef = useRef<CommuterConfig>(config);
  useEffect(() => {
    latestConfigRef.current = config;
  }, [config]);

  const persistTrainPreferencesImmediately = useCallback(
    (nextPrefs: TrainPreferences) => {
      const nextCfg: CommuterConfig = {
        ...latestConfigRef.current,
        trainPreferences: nextPrefs,
      };
      latestConfigRef.current = nextCfg;
      onSave(nextCfg);
    },
    [onSave],
  );

  const contextValue = useMemo(
    () => ({
      theme,
      isUnconfigured,
      isInitComplete,
      sheetTitle,
      initOriginAddress,
      setInitOriginAddress,
      initOriginCoords,
      setInitOriginCoords,
      initCarMode,
      setInitCarMode,
      initParkingBufferMinutes,
      setInitParkingBufferMinutes,
      initDepartureStation,
      setInitDepartureStation,
      initArrivalStation,
      setInitArrivalStation,
      initBufferMinutes,
      setInitBufferMinutes,
      initIncludeIntercity,
      setInitIncludeIntercity,
      initTrainPreferences,
      setInitTrainPreferences,
      initUrbanMode,
      setInitUrbanMode,
      initDrivingEstimate,
      initCalculatingDriving,
      initRouteSelectionMode,
      initSelectedRouteId,
      handleSelectInitCarRoute,
      localConfig,
      setLocalConfig,
      drivingEstimate,
      calculatingDriving,
      handleSelectCarRoute,
      placeSearchActive,
      setPlaceSearchActive,
      placeSuggestions,
      setPlaceSuggestions,
      searchingPlaces,
      searchAddress,
      selectPlace,
      handleSelectDeparture,
      handleSelectArrival,
      handleSaveInit,
      handleSave,
      onClose,
      isDepartureInQuick,
      isArrivalInQuick,
      filteredStations,
      setFilteredStations,
      searchingStations,
      stationSearchQuery,
      setStationSearchQuery,
      getSelectedStationCode,
      handleSelectStation,
      handleStationSearchChange,
      persistTrainPreferencesImmediately,
    }),
    [
      theme,
      isUnconfigured,
      isInitComplete,
      sheetTitle,
      initOriginAddress,
      initOriginCoords,
      initCarMode,
      initParkingBufferMinutes,
      initDepartureStation,
      initArrivalStation,
      initBufferMinutes,
      initIncludeIntercity,
      initTrainPreferences,
      initUrbanMode,
      initDrivingEstimate,
      initCalculatingDriving,
      initRouteSelectionMode,
      initSelectedRouteId,
      handleSelectInitCarRoute,
      localConfig,
      drivingEstimate,
      calculatingDriving,
      handleSelectCarRoute,
      placeSearchActive,
      placeSuggestions,
      searchingPlaces,
      searchAddress,
      selectPlace,
      handleSelectDeparture,
      handleSelectArrival,
      handleSaveInit,
      handleSave,
      onClose,
      isDepartureInQuick,
      isArrivalInQuick,
      filteredStations,
      searchingStations,
      stationSearchQuery,
      getSelectedStationCode,
      handleSelectStation,
      handleStationSearchChange,
      persistTrainPreferencesImmediately,
    ],
  );

  const navTheme = useMemo(
    () => ({
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        background: UNIFORM_MODAL_BG,
        card: UNIFORM_MODAL_BG,
        text: "#ffffff",
        primary: "#ffffff",
      },
    }),
    [],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <CommuterModalContext.Provider value={contextValue}>
        <NavigationIndependentTree>
          <NavigationContainer
            theme={navTheme}
            initialState={{
              index: 1,
              routes: [{ name: "RootPlaceholder" }, { name: "CommuterSheet" }],
            }}
          >
            <RootModalStack.Navigator
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: "transparent" },
              }}
            >
              <RootModalStack.Screen
                name="RootPlaceholder"
                component={RootPlaceholderScreen}
              />
              <RootModalStack.Screen
                name="CommuterSheet"
                component={CommuterSheetScreen}
                options={{
                  presentation: "formSheet",
                  sheetAllowedDetents: [1.0],
                  sheetGrabberVisible: true,
                  sheetExpandsWhenScrolledToEdge: true,
                  gestureEnabled: true,
                  animation: "slide_from_bottom",
                  contentStyle: { backgroundColor: UNIFORM_MODAL_BG },
                }}
              />
            </RootModalStack.Navigator>
          </NavigationContainer>
        </NavigationIndependentTree>
      </CommuterModalContext.Provider>
    </View>
  );
}

export function CommuterConfigModal(props: Props) {
  if (!props.visible) return null;
  return <CommuterConfigModalContent {...props} />;
}

function MainFormScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const {
    theme,
    isUnconfigured,
    isInitComplete,
    sheetTitle,
    initOriginAddress,
    setInitOriginAddress,
    setInitOriginCoords,
    initCarMode,
    setInitCarMode,
    initParkingBufferMinutes,
    setInitParkingBufferMinutes,
    initDepartureStation,
    initArrivalStation,
    initBufferMinutes,
    setInitBufferMinutes,
    initIncludeIntercity,
    setInitIncludeIntercity,
    initTrainPreferences,
    setInitTrainPreferences,
    initUrbanMode,
    setInitUrbanMode,
    initDrivingEstimate,
    initCalculatingDriving,
    localConfig,
    setLocalConfig,
    drivingEstimate,
    calculatingDriving,
    placeSearchActive,
    setPlaceSearchActive,
    placeSuggestions,
    setPlaceSuggestions,
    searchingPlaces,
    selectPlace,
    handleSaveInit,
    handleSave,
    onClose,
    setStationSearchQuery,
    setFilteredStations,
  } = useCommuterModal();

  const openStationPicker = useCallback(
    (type: "departure" | "arrival") => {
      setStationSearchQuery("");
      setFilteredStations(ALL_STATIONS);
      navigation.navigate("StationPicker", { type });
    },
    [navigation, setStationSearchQuery, setFilteredStations],
  );

  useEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: sheetTitle,
      headerTintColor: "#ffffff",
      headerStyle: { backgroundColor: UNIFORM_MODAL_BG },
      headerShadowVisible: false,
      headerTitleStyle: {
        color: "#ffffff",
        fontSize: 17,
        fontWeight: "600",
      },
      unstable_headerLeftItems: () => [
        {
          type: "button",
          label: "",
          icon: { type: "sfSymbol", name: "chevron.left" },
          tintColor: "#ffffff",
          onPress: onClose,
          accessibilityLabel: "Indietro",
        },
      ],
      unstable_headerRightItems: () => [
        {
          type: "button",
          label: "",
          icon: { type: "sfSymbol", name: "checkmark" },
          variant: "prominent" as const,
          prominent: true,
          tintColor: theme.primary,
          disabled: isUnconfigured ? !isInitComplete : false,
          onPress: isUnconfigured ? handleSaveInit : handleSave,
          accessibilityLabel: "Salva",
        },
      ],
    });
  }, [
    navigation,
    sheetTitle,
    theme.primary,
    isUnconfigured,
    isInitComplete,
    handleSaveInit,
    handleSave,
    onClose,
  ]);

  return (
    <View
      collapsable={false}
      style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
    >
      <KeyboardAvoidingView
        collapsable={false}
        style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {isUnconfigured ? (
          /* Form Inizializzazione Primo Avvio (senza nulla di default) */
          <ScrollView
            style={styles.initScrollView}
            contentContainerStyle={[
              styles.initScrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) + 84 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Hero Header */}
            <View style={styles.channelHeroHeader}>
              <View
                style={[
                  styles.channelIconCircle,
                  {
                    backgroundColor: theme.primary,
                    shadowColor: theme.primary,
                  },
                ]}
              >
                <Ionicons name="train" size={28} color="#ffffff" />
              </View>
              <Text style={styles.channelHeroTitle}>
                Configura il tuo viaggio
              </Text>
              <Text style={styles.channelHeroSubtitle}>
                Imposta il tuo tragitto pendolare per calcolare treni, traffico
                e coincidenze verso le aule, oppure configura più tardi.
              </Text>
            </View>

            {/* 1. LUOGO DI PARTENZA — stile moderno iOS */}
            <View style={styles.card}>
              <View style={styles.iosSectionHeaderRow}>
                <View style={[styles.cardHeaderRow, { marginBottom: 0 }]}>
                  <View
                    style={[
                      styles.cardHeaderBadge,
                      { backgroundColor: theme.subtle },
                    ]}
                  >
                    <Ionicons
                      name="home-outline"
                      size={14}
                      color={theme.accent}
                    />
                  </View>
                  <Text style={styles.cardHeaderTitle}>LUOGO DI PARTENZA</Text>
                </View>

                {searchingPlaces ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : null}
              </View>

              <View
                style={[
                  styles.iosPlaceSearchBar,
                  placeSearchActive && {
                    borderColor: theme.primary,
                    backgroundColor: "rgba(255,255,255,0.08)",
                  },
                ]}
              >
                <Ionicons
                  name="search"
                  size={16}
                  color={placeSearchActive ? theme.accent : "#8e8e93"}
                  style={{ marginRight: 8 }}
                />
                <TextInput
                  style={styles.iosPlaceInput}
                  value={initOriginAddress}
                  onFocus={() => setPlaceSearchActive(true)}
                  onBlur={() =>
                    setTimeout(() => setPlaceSearchActive(false), 250)
                  }
                  onChangeText={(txt) => {
                    setPlaceSearchActive(true);
                    setInitOriginAddress(txt);
                    setInitOriginCoords(undefined);
                  }}
                  placeholder="Via, piazza o comune di partenza..."
                  placeholderTextColor={INPUT_PLACEHOLDER_COLOR}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {initOriginAddress.length > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => {
                      setInitOriginAddress("");
                      setInitOriginCoords(undefined);
                      setPlaceSuggestions([]);
                    }}
                    style={{ paddingLeft: 6 }}
                  >
                    <Ionicons name="close-circle" size={17} color="#636366" />
                  </TouchableOpacity>
                )}
              </View>

              {placeSearchActive && placeSuggestions.length > 0 && (
                <View style={styles.iosPlaceSuggestionsBox}>
                  {placeSuggestions.map((place, idx) => (
                    <TouchableOpacity
                      key={place.id}
                      style={[
                        styles.iosPlaceSuggestionRow,
                        idx < placeSuggestions.length - 1 &&
                          styles.iosPlaceSuggestionDivider,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => selectPlace(place)}
                    >
                      <View
                        style={[
                          styles.iosPlaceSuggestionPin,
                          { backgroundColor: theme.subtle },
                        ]}
                      >
                        <Ionicons
                          name="location"
                          size={14}
                          color={theme.accent}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.suggestionTitle} numberOfLines={1}>
                          {place.title}
                        </Text>
                        {!!place.subtitle && (
                          <Text
                            style={styles.suggestionSubtitle}
                            numberOfLines={1}
                          >
                            {place.subtitle}
                          </Text>
                        )}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={14}
                        color="#636366"
                        style={{ marginLeft: 6 }}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <Text style={styles.iosPlaceFootnote}>
                Usato per calcolare percorso stradale e tempi verso la stazione.
              </Text>
            </View>

            {/* 2. TRAGITTO IN AUTO — stile moderno iOS */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons name="car-outline" size={14} color={theme.accent} />
                </View>
                <Text style={styles.cardHeaderTitle}>
                  TRAGITTO VERSO LA STAZIONE
                </Text>
              </View>

              <CommuterSegmented
                keyId="seg-commuter-init-car"
                values={["Auto", "No mezzi"]}
                icons={["car-sport-outline", "walk-outline"]}
                selectedIndex={
                  initCarMode === "yes" ? 0 : initCarMode === "no" ? 1 : -1
                }
                onChange={(idx) => {
                  if (idx === 0) {
                    setInitCarMode("yes");
                  } else {
                    setInitCarMode("no");
                  }
                  if (initParkingBufferMinutes === null) {
                    setInitParkingBufferMinutes(10);
                  }
                }}
                theme={theme}
              />

              {initCarMode === "yes" &&
                initOriginAddress.trim().length >= 2 &&
                initDepartureStation && (
                  <View
                    style={[
                      styles.liveRoutePreviewPill,
                      {
                        backgroundColor: theme.cardTint,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name="car-sport"
                      size={16}
                      color={theme.accent}
                      style={{ marginRight: 8 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.liveRoutePreviewTitle} numberOfLines={1}>
                        {initOriginAddress} ➔{" "}
                        {initDepartureStation.shortName ||
                          initDepartureStation.name}
                      </Text>
                      <Text
                        style={[
                          styles.liveRoutePreviewStats,
                          { color: theme.accent },
                        ]}
                      >
                        {initCalculatingDriving
                          ? "Calcolo distanza e tempi reali in corso..."
                          : initDrivingEstimate
                            ? `${initDrivingEstimate.distanceKm} km${initDrivingEstimate.activeRouteName ? ` · ${initDrivingEstimate.activeRouteName}` : ""} · ${initDrivingEstimate.durationMinutes} min`
                            : "Percorso stradale pronto"}
                      </Text>
                    </View>
                    {initCalculatingDriving ? (
                      <ActivityIndicator size="small" color={theme.accent} />
                    ) : initDrivingEstimate?.availableRoutes &&
                      initDrivingEstimate.availableRoutes.length > 0 ? (
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() =>
                          navigation.navigate("CarRoutePicker", {
                            mode: "init",
                          })
                        }
                        style={[
                          styles.carMapOpenPill,
                          {
                            backgroundColor: theme.subtle,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="map-outline"
                          size={12}
                          color={theme.accent}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={[
                            styles.carMapOpenPillText,
                            { color: theme.accent },
                          ]}
                        >
                          {initDrivingEstimate.availableRoutes.length > 1
                            ? `${initDrivingEstimate.availableRoutes.length} strade`
                            : "Mappa"}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}

              {initCarMode !== null && (
                <View style={styles.iosTrainPrefsGroup}>
                  <View style={styles.iosTrainPrefsRowBlock}>
                    <View style={styles.iosTrainPrefsRowInner}>
                      <View
                        style={[
                          styles.iosTrainPrefsIconBox,
                          { backgroundColor: theme.subtle },
                        ]}
                      >
                        <Ionicons
                          name="time-outline"
                          size={15}
                          color={theme.accent}
                        />
                      </View>
                      <View style={styles.iosTrainPrefsTextCol}>
                        <Text style={styles.iosTrainPrefsTitle}>
                          Margine di sicurezza
                        </Text>
                        <Text style={styles.iosTrainPrefsSub}>
                          Tempo per posteggiare e raggiungere il binario
                        </Text>
                      </View>
                      <Switch
                        value={(initParkingBufferMinutes ?? 0) > 0}
                        onValueChange={(val) =>
                          setInitParkingBufferMinutes(val ? 10 : 0)
                        }
                        trackColor={{ false: "#2c2c2e", true: theme.primary }}
                        thumbColor="#ffffff"
                        ios_backgroundColor="#2c2c2e"
                      />
                    </View>

                    {(initParkingBufferMinutes ?? 0) > 0 && (
                      <View
                        style={[styles.timeBufferContainer, { marginTop: 12 }]}
                      >
                        <View style={styles.timeQuickRow}>
                          {[5, 10, 15, 20].map((mins) => {
                            const isSel = initParkingBufferMinutes === mins;
                            return (
                              <TouchableOpacity
                                key={mins}
                                style={[
                                  styles.timeQuickChip,
                                  isSel && [
                                    styles.chipActive,
                                    {
                                      backgroundColor: `${theme.primary}25`,
                                      borderColor: theme.primary,
                                      shadowColor: theme.primary,
                                    },
                                  ],
                                ]}
                                activeOpacity={0.7}
                                hitSlop={{
                                  top: 8,
                                  bottom: 8,
                                  left: 6,
                                  right: 6,
                                }}
                                onPress={() =>
                                  setInitParkingBufferMinutes(mins)
                                }
                              >
                                <Ionicons
                                  name={
                                    isSel ? "checkmark-circle" : "time-outline"
                                  }
                                  size={12}
                                  color={isSel ? theme.accent : "#8e8e93"}
                                  style={{ marginRight: 3 }}
                                />
                                <Text
                                  style={[
                                    styles.chipText,
                                    isSel && [
                                      styles.chipTextActive,
                                      { color: theme.accent },
                                    ],
                                    { fontSize: 12 },
                                  ]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.78}
                                >
                                  {`${mins} min`}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        <View style={styles.timeStepperCenteredRow}>
                          <TouchableOpacity
                            style={[
                              styles.stepperBtn,
                              (initParkingBufferMinutes ?? 0) <= 1 && {
                                opacity: 0.35,
                              },
                            ]}
                            disabled={(initParkingBufferMinutes ?? 0) <= 1}
                            hitSlop={{
                              top: 10,
                              bottom: 10,
                              left: 10,
                              right: 10,
                            }}
                            onPress={() =>
                              setInitParkingBufferMinutes((p) =>
                                Math.max(1, (p ?? 10) - 1),
                              )
                            }
                          >
                            <Ionicons name="remove" size={16} color="#ffffff" />
                          </TouchableOpacity>
                          <View
                            style={[
                              styles.fineStepValuePill,
                              {
                                borderColor: theme.primary,
                                backgroundColor: theme.subtle,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "center",
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.fineStepValueText,
                                { color: theme.accent },
                              ]}
                            >
                              {`${initParkingBufferMinutes} min`}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            hitSlop={{
                              top: 10,
                              bottom: 10,
                              left: 10,
                              right: 10,
                            }}
                            onPress={() =>
                              setInitParkingBufferMinutes((p) => (p ?? 10) + 1)
                            }
                          >
                            <Ionicons name="add" size={16} color="#ffffff" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>

            {/* 3. TRATTA IN TRENO — compatta stile iOS */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons
                    name="train-outline"
                    size={14}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.cardHeaderTitle}>TRATTA IN TRENO</Text>
              </View>

              <View
                style={[
                  styles.iosTrainRouteCard,
                  {
                    backgroundColor: theme.cardTint,
                    borderColor: theme.border,
                  },
                ]}
              >
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openStationPicker("departure")}
                  style={styles.iosTrainRouteSide}
                >
                  <View style={styles.iosTrainRouteLabelRow}>
                    <Text style={styles.iosTrainRouteMicroLabel}>PARTENZA</Text>
                    <Ionicons
                      name="search"
                      size={10}
                      color={theme.accent}
                      style={{ opacity: 0.85 }}
                    />
                  </View>
                  <Text
                    style={[
                      styles.iosTrainRouteStationName,
                      !initDepartureStation && { color: "#8e8e93" },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {initDepartureStation
                      ? STATION_SHORT_NAMES[initDepartureStation.code] ||
                        initDepartureStation.shortName ||
                        initDepartureStation.name
                      : "Seleziona"}
                  </Text>
                </TouchableOpacity>

                <View
                  style={[
                    styles.iosTrainRouteArrowCircle,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="arrow-forward"
                    size={14}
                    color={theme.accent}
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openStationPicker("arrival")}
                  style={[styles.iosTrainRouteSide, { alignItems: "flex-end" }]}
                >
                  <View style={styles.iosTrainRouteLabelRow}>
                    <Ionicons
                      name="search"
                      size={10}
                      color={theme.accent}
                      style={{ opacity: 0.85 }}
                    />
                    <Text style={styles.iosTrainRouteMicroLabel}>ARRIVO</Text>
                  </View>
                  <Text
                    style={[
                      styles.iosTrainRouteStationName,
                      { textAlign: "right" },
                      !initArrivalStation && { color: "#8e8e93" },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {initArrivalStation
                      ? STATION_SHORT_NAMES[initArrivalStation.code] ||
                        initArrivalStation.shortName ||
                        initArrivalStation.name
                      : "Seleziona"}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Preferenze Treni — stesso stile uniforme iOS */}
              <TrainPreferencesSection
                includeIntercity={Boolean(initIncludeIntercity)}
                onToggleIntercity={setInitIncludeIntercity}
                trainPreferences={initTrainPreferences}
                onChangeTrainPreferences={setInitTrainPreferences}
                onOpenPreferredTrains={() =>
                  navigation.navigate("PreferredTrains", { mode: "init" })
                }
                theme={theme}
                isInitMode
              />
            </View>

            {/* 4. TRAGITTO URBANO — stile moderno iOS */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons
                    name="navigate-outline"
                    size={14}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.cardHeaderTitle}>TRAGITTO URBANO</Text>
              </View>

              <View>
                {isNativeIos ? (
                  <SegmentedControl
                    key={`seg-init-urban-${theme.primary}`}
                    values={["Con i mezzi", "A piedi"]}
                    selectedIndex={initUrbanMode === "walk" ? 1 : 0}
                    onChange={(event) => {
                      const idx = event.nativeEvent.selectedSegmentIndex;
                      setInitUrbanMode(idx === 1 ? "walk" : "auto");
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
                    style={{ height: 36, width: "100%" }}
                  />
                ) : (
                  <View style={styles.urbanSelectorContainer}>
                    <TouchableOpacity
                      style={[
                        styles.urbanSelectorBtn,
                        initUrbanMode !== "walk" && [
                          styles.urbanSelectorBtnActive,
                          {
                            backgroundColor: `${theme.primary}25`,
                            borderColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() => setInitUrbanMode("auto")}
                    >
                      <Ionicons
                        name="bus-outline"
                        size={15}
                        color={
                          initUrbanMode !== "walk" ? theme.accent : "#8e8e93"
                        }
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.urbanSelectorText,
                          initUrbanMode !== "walk" && [
                            styles.urbanSelectorTextActive,
                            { color: theme.accent },
                          ],
                        ]}
                      >
                        Con i mezzi
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.urbanSelectorBtn,
                        initUrbanMode === "walk" && [
                          styles.urbanSelectorBtnActive,
                          {
                            backgroundColor: `${theme.primary}25`,
                            borderColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() => setInitUrbanMode("walk")}
                    >
                      <Ionicons
                        name="walk-outline"
                        size={15}
                        color={
                          initUrbanMode === "walk" ? theme.accent : "#8e8e93"
                        }
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.urbanSelectorText,
                          initUrbanMode === "walk" && [
                            styles.urbanSelectorTextActive,
                            { color: theme.accent },
                          ],
                        ]}
                      >
                        A piedi
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <View style={styles.iosTrainPrefsGroup}>
                <View style={styles.iosTrainPrefsRowBlock}>
                  <View style={styles.iosTrainPrefsRowInner}>
                    <View
                      style={[
                        styles.iosTrainPrefsIconBox,
                        { backgroundColor: theme.subtle },
                      ]}
                    >
                      <Ionicons
                        name="time-outline"
                        size={15}
                        color={theme.accent}
                      />
                    </View>
                    <View style={styles.iosTrainPrefsTextCol}>
                      <Text style={styles.iosTrainPrefsTitle}>
                        Anticipo in aula
                      </Text>
                      <Text style={styles.iosTrainPrefsSub}>
                        Margine di sicurezza prima dell&apos;inizio della
                        lezione
                      </Text>
                    </View>
                    <Switch
                      value={(initBufferMinutes ?? 0) > 0}
                      onValueChange={(val) =>
                        setInitBufferMinutes(val ? 10 : 0)
                      }
                      trackColor={{ false: "#2c2c2e", true: theme.primary }}
                      thumbColor="#ffffff"
                      ios_backgroundColor="#2c2c2e"
                    />
                  </View>

                  {(initBufferMinutes ?? 0) > 0 && (
                    <View style={[styles.timeBufferContainer, { marginTop: 12 }]}>
                      <View style={styles.timeQuickRow}>
                        {[5, 10, 15, 20].map((mins) => {
                          const isSel = initBufferMinutes === mins;
                          return (
                            <TouchableOpacity
                              key={mins}
                              style={[
                                styles.timeQuickChip,
                                isSel && [
                                  styles.chipActive,
                                  {
                                    backgroundColor: `${theme.primary}25`,
                                    borderColor: theme.primary,
                                    shadowColor: theme.primary,
                                  },
                                ],
                              ]}
                              activeOpacity={0.7}
                              hitSlop={{
                                top: 8,
                                bottom: 8,
                                left: 6,
                                right: 6,
                              }}
                              onPress={() => setInitBufferMinutes(mins)}
                            >
                              <Ionicons
                                name={
                                  isSel ? "checkmark-circle" : "time-outline"
                                }
                                size={12}
                                color={isSel ? theme.accent : "#8e8e93"}
                                style={{ marginRight: 3 }}
                              />
                              <Text
                                style={[
                                  styles.chipText,
                                  isSel && [
                                    styles.chipTextActive,
                                    { color: theme.accent },
                                  ],
                                  { fontSize: 12 },
                                ]}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.78}
                              >
                                {`${mins} min`}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <View style={styles.timeStepperCenteredRow}>
                        <TouchableOpacity
                          style={[
                            styles.stepperBtn,
                            (initBufferMinutes ?? 0) <= 1 && { opacity: 0.35 },
                          ]}
                          disabled={(initBufferMinutes ?? 0) <= 1}
                          hitSlop={{
                            top: 10,
                            bottom: 10,
                            left: 10,
                            right: 10,
                          }}
                          onPress={() =>
                            setInitBufferMinutes((b) =>
                              Math.max(1, (b ?? 10) - 1),
                            )
                          }
                        >
                          <Ionicons name="remove" size={16} color="#ffffff" />
                        </TouchableOpacity>
                        <View
                          style={[
                            styles.fineStepValuePill,
                            {
                              borderColor: theme.primary,
                              backgroundColor: theme.subtle,
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.fineStepValueText,
                              { color: theme.accent },
                            ]}
                          >
                            {`${initBufferMinutes} min`}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          hitSlop={{
                            top: 10,
                            bottom: 10,
                            left: 10,
                            right: 10,
                          }}
                          onPress={() =>
                            setInitBufferMinutes((b) => (b ?? 10) + 1)
                          }
                        >
                          <Ionicons name="add" size={16} color="#ffffff" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            </View>
          </ScrollView>
        ) : (
          /* Form Configurazione iOS 26 */
          <ScrollView
            style={styles.body}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingBottom: Math.max(insets.bottom, 24) + 84,
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* 1. Partenza da casa — stile moderno iOS */}
            <View style={styles.card}>
              <View style={styles.iosSectionHeaderRow}>
                <View style={[styles.cardHeaderRow, { marginBottom: 0 }]}>
                  <View
                    style={[
                      styles.cardHeaderBadge,
                      { backgroundColor: theme.subtle },
                    ]}
                  >
                    <Ionicons
                      name="home-outline"
                      size={14}
                      color={theme.accent}
                    />
                  </View>
                  <Text style={styles.cardHeaderTitle}>LUOGO DI PARTENZA</Text>
                </View>

                {searchingPlaces ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : null}
              </View>

              <View
                style={[
                  styles.iosPlaceSearchBar,
                  placeSearchActive && {
                    borderColor: theme.primary,
                    backgroundColor: "rgba(255,255,255,0.08)",
                  },
                ]}
              >
                <Ionicons
                  name="search"
                  size={16}
                  color={placeSearchActive ? theme.accent : "#8e8e93"}
                  style={{ marginRight: 8 }}
                />
                <TextInput
                  style={styles.iosPlaceInput}
                  value={localConfig.originAddress}
                  onFocus={() => setPlaceSearchActive(true)}
                  onBlur={() =>
                    setTimeout(() => setPlaceSearchActive(false), 250)
                  }
                  onChangeText={(val) => {
                    setPlaceSearchActive(true);
                    setLocalConfig((prev) => ({
                      ...prev,
                      originAddress: val,
                      originCoords: undefined,
                    }));
                  }}
                  placeholder="Via, piazza o comune di partenza..."
                  placeholderTextColor={INPUT_PLACEHOLDER_COLOR}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {localConfig.originAddress.length > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => {
                      setLocalConfig((prev) => ({
                        ...prev,
                        originAddress: "",
                        originCoords: undefined,
                      }));
                      setPlaceSuggestions([]);
                    }}
                    style={{ paddingLeft: 6 }}
                  >
                    <Ionicons name="close-circle" size={17} color="#636366" />
                  </TouchableOpacity>
                )}
              </View>

              {placeSearchActive &&
                localConfig.originAddress.trim().length >= 3 &&
                placeSuggestions.length > 0 && (
                  <View style={styles.iosPlaceSuggestionsBox}>
                    {placeSuggestions.map((place, idx) => (
                      <TouchableOpacity
                        key={place.id}
                        style={[
                          styles.iosPlaceSuggestionRow,
                          idx < placeSuggestions.length - 1 &&
                            styles.iosPlaceSuggestionDivider,
                        ]}
                        activeOpacity={0.7}
                        onPress={() => selectPlace(place)}
                      >
                        <View
                          style={[
                            styles.iosPlaceSuggestionPin,
                            { backgroundColor: theme.subtle },
                          ]}
                        >
                          <Ionicons
                            name="location"
                            size={14}
                            color={theme.accent}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={styles.suggestionTitle}
                            numberOfLines={1}
                          >
                            {place.title}
                          </Text>
                          {!!place.subtitle && (
                            <Text
                              style={styles.suggestionSubtitle}
                              numberOfLines={1}
                            >
                              {place.subtitle}
                            </Text>
                          )}
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color="#636366"
                          style={{ marginLeft: 6 }}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

              <Text style={styles.iosPlaceFootnote}>
                Usato per calcolare percorso stradale e tempi verso la stazione.
              </Text>
            </View>

            {/* 2. Tragitto verso la stazione (Auto / No mezzi) */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons name="car-outline" size={14} color={theme.accent} />
                </View>
                <Text style={styles.cardHeaderTitle}>
                  TRAGITTO VERSO LA STAZIONE
                </Text>
              </View>

              <CommuterSegmented
                keyId="seg-commuter-edit-car"
                values={["Auto", "No mezzi"]}
                icons={["car-sport-outline", "walk-outline"]}
                selectedIndex={localConfig.carLeg.enabled ? 0 : 1}
                onChange={(idx) =>
                  setLocalConfig((prev) => ({
                    ...prev,
                    carLeg: { ...prev.carLeg, enabled: idx === 0 },
                  }))
                }
                theme={theme}
              />

              {localConfig.carLeg.enabled && (
                <View style={{ marginTop: 12 }}>
                  {/* Card Compatta Unificata: Andata, Ritorno, Distanza + accesso Mappa/Percorsi */}
                  {(() => {
                    const routesCount =
                      drivingEstimate?.availableRoutes?.length ??
                      localConfig.carLeg.savedRoutes?.length ??
                      0;
                    const activeMode =
                      localConfig.carLeg.routeSelectionMode || "auto";
                    const activeRoadName =
                      drivingEstimate?.activeRouteName ||
                      localConfig.carLeg.activeRouteName;
                    const outMins = Math.ceil(
                      drivingEstimate?.durationMinutes ??
                        localConfig.carLeg.durationMinutes ??
                        15,
                    );
                    const retMins = Math.ceil(
                      drivingEstimate?.returnBaseDurationMinutes ??
                        localConfig.carLeg.returnBaseDurationMinutes ??
                        localConfig.carLeg.baseDurationMinutes ??
                        outMins,
                    );
                    const outDelay = Math.max(
                      0,
                      Math.round(
                        drivingEstimate?.trafficDelayMinutes ??
                          localConfig.carLeg.trafficDelayMinutes ??
                          0,
                      ),
                    );
                    const outBaseMins = Math.max(
                      1,
                      Math.round(
                        drivingEstimate?.baseDurationMinutes ??
                          localConfig.carLeg.baseDurationMinutes ??
                          Math.max(1, outMins - outDelay),
                      ),
                    );

                    return (
                      <TouchableOpacity
                        activeOpacity={0.78}
                        onPress={() =>
                          navigation.navigate("CarRoutePicker", {
                            mode: "edit",
                          })
                        }
                        style={[
                          styles.autoCalcCard,
                          {
                            backgroundColor: theme.cardTint,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <View style={styles.autoCalcHeader}>
                          <View
                            style={[
                              styles.autoCalcIconBadge,
                              { backgroundColor: theme.subtle },
                            ]}
                          >
                            <Ionicons
                              name="map-outline"
                              size={16}
                              color={theme.accent}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.autoCalcTitle}>
                              Percorso stradale
                            </Text>
                            <Text style={styles.autoCalcRoute} numberOfLines={1}>
                              {localConfig.originAddress || "Partenza"} ➔{" "}
                              {localConfig.departureStation.shortName ||
                                localConfig.departureStation.name}
                            </Text>
                          </View>
                          {calculatingDriving ? (
                            <ActivityIndicator
                              size="small"
                              color={theme.accent}
                            />
                          ) : (
                            <View style={styles.carSummaryChevronRow}>
                              <View
                                style={[
                                  styles.carMapOpenPill,
                                  {
                                    backgroundColor: theme.subtle,
                                    borderColor: theme.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.carMapOpenPillText,
                                    { color: theme.accent },
                                  ]}
                                >
                                  {routesCount > 1
                                    ? `${routesCount} strade`
                                    : "Mappa"}
                                </Text>
                              </View>
                              <Ionicons
                                name="chevron-forward"
                                size={16}
                                color="#71717a"
                                style={{ marginLeft: 4 }}
                              />
                            </View>
                          )}
                        </View>

                        {/* Fascia modalità attiva + strada */}
                        {activeRoadName ? (
                          <View
                            style={[
                              styles.activeCarRouteBanner,
                              {
                                backgroundColor: "rgba(0,0,0,0.22)",
                                borderColor: "rgba(255,255,255,0.08)",
                              },
                            ]}
                          >
                            <Ionicons
                              name={
                                routesCount > 1 && activeMode !== "fixed"
                                  ? "flash"
                                  : "trail-sign-outline"
                              }
                              size={13}
                              color={
                                routesCount > 1 && activeMode !== "fixed"
                                  ? "#34d399"
                                  : theme.accent
                              }
                              style={{ marginRight: 6 }}
                            />
                            <Text
                              style={styles.activeCarRouteBannerText}
                              numberOfLines={1}
                            >
                              {routesCount > 1
                                ? activeMode === "fixed"
                                  ? "Fisso · "
                                  : "Auto · "
                                : ""}
                              <Text
                                style={{ color: "#ffffff", fontWeight: "700" }}
                              >
                                {activeRoadName}
                              </Text>
                            </Text>
                          </View>
                        ) : null}

                        {/* Metriche unificate a 3 colonne: Andata | Ritorno | Distanza */}
                        <View style={styles.carThreeColStatsRow}>
                          <View style={styles.autoCalcStat}>
                            <View style={styles.carStatValueRow}>
                              {outDelay > 0 && outBaseMins < outMins && (
                                <Text style={styles.carCompactStatBaseStrike}>
                                  {outBaseMins}
                                </Text>
                              )}
                              <Text
                                style={[
                                  styles.carCompactStatValue,
                                  { color: theme.accent },
                                ]}
                              >
                                {outMins} min
                              </Text>
                            </View>
                            <Text style={styles.autoCalcStatLabel}>Andata</Text>
                          </View>
                          <View style={styles.autoCalcStatDivider} />
                          <View style={styles.autoCalcStat}>
                            <Text
                              style={[
                                styles.carCompactStatValue,
                                { color: theme.accent },
                              ]}
                            >
                              {retMins} min
                            </Text>
                            <Text style={styles.autoCalcStatLabel}>Ritorno</Text>
                          </View>
                          <View style={styles.autoCalcStatDivider} />
                          <View style={styles.autoCalcStat}>
                            <Text
                              style={[
                                styles.carCompactStatValue,
                                { color: "#ffffff" },
                              ]}
                            >
                              {localConfig.carLeg.distanceKm
                                ? `${localConfig.carLeg.distanceKm} km`
                                : "—"}
                            </Text>
                            <Text style={styles.autoCalcStatLabel}>
                              Distanza
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })()}
                </View>
              )}

              {/* Margine di sicurezza — valido per entrambe le opzioni (Auto / No mezzi) */}
              <View style={styles.iosTrainPrefsGroup}>
                <View style={styles.iosTrainPrefsRowBlock}>
                  <View style={styles.iosTrainPrefsRowInner}>
                    <View
                      style={[
                        styles.iosTrainPrefsIconBox,
                        { backgroundColor: theme.subtle },
                      ]}
                    >
                      <Ionicons
                        name="time-outline"
                        size={15}
                        color={theme.accent}
                      />
                    </View>
                    <View style={styles.iosTrainPrefsTextCol}>
                      <Text style={styles.iosTrainPrefsTitle}>
                        Margine di sicurezza
                      </Text>
                      <Text style={styles.iosTrainPrefsSub}>
                        Tempo per posteggiare e raggiungere il binario
                      </Text>
                    </View>
                        <Switch
                          value={localConfig.carLeg.parkingBufferMinutes > 0}
                          onValueChange={(val) =>
                            setLocalConfig((prev) => ({
                              ...prev,
                              carLeg: {
                                ...prev.carLeg,
                                parkingBufferMinutes: val ? 10 : 0,
                              },
                            }))
                          }
                          trackColor={{ false: "#2c2c2e", true: theme.primary }}
                          thumbColor="#ffffff"
                          ios_backgroundColor="#2c2c2e"
                        />
                      </View>

                      {localConfig.carLeg.parkingBufferMinutes > 0 && (
                        <View
                          style={[
                            styles.timeBufferContainer,
                            { marginTop: 12 },
                          ]}
                        >
                          {/* Pill options veloci */}
                          <View style={styles.timeQuickRow}>
                            {PARKING_OPTIONS.map((mins) => {
                              const isSelected =
                                localConfig.carLeg.parkingBufferMinutes ===
                                mins;
                              return (
                                <TouchableOpacity
                                  key={mins}
                                  style={[
                                    styles.timeQuickChip,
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
                                  hitSlop={{
                                    top: 8,
                                    bottom: 8,
                                    left: 6,
                                    right: 6,
                                  }}
                                  onPress={() =>
                                    setLocalConfig((prev) => ({
                                      ...prev,
                                      carLeg: {
                                        ...prev.carLeg,
                                        parkingBufferMinutes: mins,
                                      },
                                    }))
                                  }
                                >
                                  <Ionicons
                                    name={
                                      isSelected
                                        ? "checkmark-circle"
                                        : "time-outline"
                                    }
                                    size={12}
                                    color={isSelected ? theme.accent : "#8e8e93"}
                                    style={{ marginRight: 3 }}
                                  />
                                  <Text
                                    style={[
                                      styles.chipText,
                                      isSelected && [
                                        styles.chipTextActive,
                                        { color: theme.accent },
                                      ],
                                      { fontSize: 12 },
                                    ]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.78}
                                  >
                                    {`${mins} min`}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>

                          {/* Stepper minuto per minuto centrato */}
                          <View style={styles.timeStepperCenteredRow}>
                            <TouchableOpacity
                              style={[
                                styles.stepperBtn,
                                localConfig.carLeg.parkingBufferMinutes <= 1 && {
                                  opacity: 0.35,
                                },
                              ]}
                              disabled={
                                localConfig.carLeg.parkingBufferMinutes <= 1
                              }
                              hitSlop={{
                                top: 10,
                                bottom: 10,
                                left: 10,
                                right: 10,
                              }}
                              onPress={() =>
                                setLocalConfig((prev) => ({
                                  ...prev,
                                  carLeg: {
                                    ...prev.carLeg,
                                    parkingBufferMinutes: Math.max(
                                      1,
                                      prev.carLeg.parkingBufferMinutes - 1,
                                    ),
                                  },
                                }))
                              }
                            >
                              <Ionicons
                                name="remove"
                                size={16}
                                color="#ffffff"
                              />
                            </TouchableOpacity>
                            <View
                              style={[
                                styles.fineStepValuePill,
                                {
                                  borderColor: theme.primary,
                                  backgroundColor: theme.subtle,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "center",
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.fineStepValueText,
                                  { color: theme.accent },
                                ]}
                              >
                                {`${localConfig.carLeg.parkingBufferMinutes} min`}
                              </Text>
                            </View>
                            <TouchableOpacity
                              style={styles.stepperBtn}
                              hitSlop={{
                                top: 10,
                                bottom: 10,
                                left: 10,
                                right: 10,
                              }}
                              onPress={() =>
                                setLocalConfig((prev) => ({
                                  ...prev,
                                  carLeg: {
                                    ...prev.carLeg,
                                    parkingBufferMinutes:
                                      prev.carLeg.parkingBufferMinutes + 1,
                                  },
                                }))
                              }
                            >
                              <Ionicons name="add" size={16} color="#ffffff" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                </View>
              </View>
            </View>

            {/* 3. Tratta Ferroviaria (Trenitalia) — compatta stile iOS */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons
                    name="train-outline"
                    size={14}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.cardHeaderTitle}>TRATTA IN TRENO</Text>
              </View>

              {/* Card tratta compatta: Partenza  ➔  Arrivo (tappabili su entrambi i lati) */}
              <View
                style={[
                  styles.iosTrainRouteCard,
                  {
                    backgroundColor: theme.cardTint,
                    borderColor: theme.border,
                  },
                ]}
              >
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openStationPicker("departure")}
                  style={styles.iosTrainRouteSide}
                >
                  <View style={styles.iosTrainRouteLabelRow}>
                    <Text style={styles.iosTrainRouteMicroLabel}>PARTENZA</Text>
                    <Ionicons
                      name="search"
                      size={10}
                      color={theme.accent}
                      style={{ opacity: 0.85 }}
                    />
                  </View>
                  <Text
                    style={styles.iosTrainRouteStationName}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {STATION_SHORT_NAMES[
                      localConfig.departureStation?.code ?? ""
                    ] ||
                      localConfig.departureStation?.shortName ||
                      localConfig.departureStation?.name ||
                      "Seleziona"}
                  </Text>
                </TouchableOpacity>

                <View
                  style={[
                    styles.iosTrainRouteArrowCircle,
                    {
                      backgroundColor: theme.subtle,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="arrow-forward"
                    size={14}
                    color={theme.accent}
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openStationPicker("arrival")}
                  style={[styles.iosTrainRouteSide, { alignItems: "flex-end" }]}
                >
                  <View style={styles.iosTrainRouteLabelRow}>
                    <Ionicons
                      name="search"
                      size={10}
                      color={theme.accent}
                      style={{ opacity: 0.85 }}
                    />
                    <Text style={styles.iosTrainRouteMicroLabel}>ARRIVO</Text>
                  </View>
                  <Text
                    style={[
                      styles.iosTrainRouteStationName,
                      { textAlign: "right" },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {STATION_SHORT_NAMES[
                      localConfig.arrivalStation?.code ?? ""
                    ] ||
                      localConfig.arrivalStation?.shortName ||
                      localConfig.arrivalStation?.name ||
                      "Seleziona"}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Preferenze Treni */}
              <TrainPreferencesSection
                includeIntercity={Boolean(localConfig.includeIntercity)}
                onToggleIntercity={(val) =>
                  setLocalConfig((prev) => ({
                    ...prev,
                    includeIntercity: val,
                  }))
                }
                trainPreferences={
                  localConfig.trainPreferences || DEFAULT_TRAIN_PREFERENCES
                }
                onChangeTrainPreferences={(nextPrefs) =>
                  setLocalConfig((prev) => ({
                    ...prev,
                    trainPreferences: nextPrefs,
                  }))
                }
                onOpenPreferredTrains={() =>
                  navigation.navigate("PreferredTrains", { mode: "edit" })
                }
                theme={theme}
              />
            </View>

            {/* 4. Tragitto Urbano a Roma (senza pappardelle) */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: theme.subtle },
                  ]}
                >
                  <Ionicons
                    name="navigate-outline"
                    size={14}
                    color={theme.accent}
                  />
                </View>
                <Text style={styles.cardHeaderTitle}>TRAGITTO URBANO</Text>
              </View>

              {/* Selettore Mezzi Pubblici o A Piedi (preferenza predefinita) */}
              <View>
                {isNativeIos ? (
                  <SegmentedControl
                    key={`seg-commuter-urban-${theme.primary}`}
                    values={["Con i mezzi", "A piedi"]}
                    selectedIndex={
                      localConfig.transitLeg.preferredMode === "walk" ? 1 : 0
                    }
                    onChange={(event) => {
                      const idx = event.nativeEvent.selectedSegmentIndex;
                      setLocalConfig((prev) => ({
                        ...prev,
                        transitLeg: {
                          ...prev.transitLeg,
                          preferredMode: idx === 1 ? "walk" : "auto",
                        },
                      }));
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
                    style={{ height: 36, width: "100%" }}
                  />
                ) : (
                  <View style={styles.urbanSelectorContainer}>
                    <TouchableOpacity
                      style={[
                        styles.urbanSelectorBtn,
                        localConfig.transitLeg.preferredMode !== "walk" && [
                          styles.urbanSelectorBtnActive,
                          {
                            backgroundColor: `${theme.primary}25`,
                            borderColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() =>
                        setLocalConfig((prev) => ({
                          ...prev,
                          transitLeg: {
                            ...prev.transitLeg,
                            preferredMode: "auto",
                          },
                        }))
                      }
                    >
                      <Ionicons
                        name="bus-outline"
                        size={15}
                        color={
                          localConfig.transitLeg.preferredMode !== "walk"
                            ? theme.accent
                            : "#8e8e93"
                        }
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.urbanSelectorText,
                          localConfig.transitLeg.preferredMode !== "walk" && [
                            styles.urbanSelectorTextActive,
                            { color: theme.accent },
                          ],
                        ]}
                      >
                        Con i mezzi
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.urbanSelectorBtn,
                        localConfig.transitLeg.preferredMode === "walk" && [
                          styles.urbanSelectorBtnActive,
                          {
                            backgroundColor: `${theme.primary}25`,
                            borderColor: theme.primary,
                          },
                        ],
                      ]}
                      activeOpacity={0.7}
                      onPress={() =>
                        setLocalConfig((prev) => ({
                          ...prev,
                          transitLeg: {
                            ...prev.transitLeg,
                            preferredMode: "walk",
                          },
                        }))
                      }
                    >
                      <Ionicons
                        name="walk-outline"
                        size={15}
                        color={
                          localConfig.transitLeg.preferredMode === "walk"
                            ? theme.accent
                            : "#8e8e93"
                        }
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.urbanSelectorText,
                          localConfig.transitLeg.preferredMode === "walk" && [
                            styles.urbanSelectorTextActive,
                            { color: theme.accent },
                          ],
                        ]}
                      >
                        A piedi
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Anticipo di sicurezza in aula — stile uniforme iOS */}
              <View style={styles.iosTrainPrefsGroup}>
                <View style={styles.iosTrainPrefsRowBlock}>
                  <View style={styles.iosTrainPrefsRowInner}>
                    <View
                      style={[
                        styles.iosTrainPrefsIconBox,
                        { backgroundColor: theme.subtle },
                      ]}
                    >
                      <Ionicons
                        name="time-outline"
                        size={15}
                        color={theme.accent}
                      />
                    </View>
                    <View style={styles.iosTrainPrefsTextCol}>
                      <Text style={styles.iosTrainPrefsTitle}>
                        Anticipo in aula
                      </Text>
                      <Text style={styles.iosTrainPrefsSub}>
                        Margine di sicurezza prima dell&apos;inizio della
                        lezione
                      </Text>
                    </View>
                    <Switch
                      value={localConfig.bufferMinutes > 0}
                      onValueChange={(val) =>
                        setLocalConfig((prev) => ({
                          ...prev,
                          bufferMinutes: val ? 10 : 0,
                        }))
                      }
                      trackColor={{ false: "#2c2c2e", true: theme.primary }}
                      thumbColor="#ffffff"
                      ios_backgroundColor="#2c2c2e"
                    />
                  </View>

                  {localConfig.bufferMinutes > 0 && (
                    <View style={[styles.timeBufferContainer, { marginTop: 12 }]}>
                      <View style={styles.timeQuickRow}>
                        {BUFFER_OPTIONS.map((mins) => {
                          const isSelected = localConfig.bufferMinutes === mins;
                          return (
                            <TouchableOpacity
                              key={mins}
                              style={[
                                styles.timeQuickChip,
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
                              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                              onPress={() =>
                                setLocalConfig((prev) => ({
                                  ...prev,
                                  bufferMinutes: mins,
                                }))
                              }
                            >
                              <Ionicons
                                name={
                                  isSelected
                                    ? "checkmark-circle"
                                    : "time-outline"
                                }
                                size={12}
                                color={isSelected ? theme.accent : "#8e8e93"}
                                style={{ marginRight: 3 }}
                              />
                              <Text
                                style={[
                                  styles.chipText,
                                  isSelected && [
                                    styles.chipTextActive,
                                    { color: theme.accent },
                                  ],
                                  { fontSize: 12 },
                                ]}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.78}
                              >
                                {`${mins} min`}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <View style={styles.timeStepperCenteredRow}>
                        <TouchableOpacity
                          style={[
                            styles.stepperBtn,
                            localConfig.bufferMinutes <= 1 && { opacity: 0.35 },
                          ]}
                          disabled={localConfig.bufferMinutes <= 1}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          onPress={() =>
                            setLocalConfig((prev) => ({
                              ...prev,
                              bufferMinutes: Math.max(
                                1,
                                prev.bufferMinutes - 1,
                              ),
                            }))
                          }
                        >
                          <Ionicons name="remove" size={16} color="#ffffff" />
                        </TouchableOpacity>
                        <View
                          style={[
                            styles.fineStepValuePill,
                            {
                              borderColor: theme.primary,
                              backgroundColor: theme.subtle,
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.fineStepValueText,
                              { color: theme.accent },
                            ]}
                          >
                            {`${localConfig.bufferMinutes} min`}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          onPress={() =>
                            setLocalConfig((prev) => ({
                              ...prev,
                              bufferMinutes: prev.bufferMinutes + 1,
                            }))
                          }
                        >
                          <Ionicons name="add" size={16} color="#ffffff" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* 5. Avvisi Scioperi — stile uniforme iOS */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardHeaderBadge,
                    { backgroundColor: "rgba(239, 68, 68, 0.16)" },
                  ]}
                >
                  <Ionicons name="megaphone-outline" size={14} color="#ef4444" />
                </View>
                <Text style={styles.cardHeaderTitle}>AVVISI SCIOPERI</Text>
              </View>

              <View style={styles.iosTrainPrefsRow}>
                <View
                  style={[
                    styles.iosTrainPrefsIconBox,
                    { backgroundColor: "rgba(239, 68, 68, 0.14)" },
                  ]}
                >
                  <Ionicons
                    name={
                      Platform.OS === "ios"
                        ? "calendar-outline"
                        : "notifications-outline"
                    }
                    size={15}
                    color="#f87171"
                  />
                </View>
                <View style={styles.iosTrainPrefsTextCol}>
                  <Text style={styles.iosTrainPrefsTitle}>
                    Avviso 7 giorni prima
                  </Text>
                  <Text style={styles.iosTrainPrefsSub}>
                    {Platform.OS === "ios"
                      ? "Promemoria alle 09:00 una settimana prima"
                      : "Notifica una settimana prima dello sciopero"}
                  </Text>
                </View>
                <Switch
                  value={
                    localConfig.strikeAlerts?.notify7DaysBefore ??
                    DEFAULT_STRIKE_ALERTS.notify7DaysBefore
                  }
                  onValueChange={(val) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      strikeAlerts: {
                        ...DEFAULT_STRIKE_ALERTS,
                        ...(prev.strikeAlerts || {}),
                        notify7DaysBefore: val,
                      },
                    }))
                  }
                  trackColor={{ false: "#2c2c2e", true: theme.primary }}
                  thumbColor="#ffffff"
                  ios_backgroundColor="#2c2c2e"
                />
              </View>

              <View style={styles.iosTrainPrefsDivider} />

              <View style={styles.iosTrainPrefsRow}>
                <View
                  style={[
                    styles.iosTrainPrefsIconBox,
                    { backgroundColor: "rgba(239, 68, 68, 0.14)" },
                  ]}
                >
                  <Ionicons name="alarm-outline" size={15} color="#f87171" />
                </View>
                <View style={styles.iosTrainPrefsTextCol}>
                  <Text style={styles.iosTrainPrefsTitle}>
                    Avviso 1 giorno prima
                  </Text>
                  <Text style={styles.iosTrainPrefsSub}>
                    {Platform.OS === "ios"
                      ? "Promemoria alle 09:00 il giorno precedente"
                      : "Notifica il giorno precedente allo sciopero"}
                  </Text>
                </View>
                <Switch
                  value={
                    localConfig.strikeAlerts?.notify1DayBefore ??
                    DEFAULT_STRIKE_ALERTS.notify1DayBefore
                  }
                  onValueChange={(val) =>
                    setLocalConfig((prev) => ({
                      ...prev,
                      strikeAlerts: {
                        ...DEFAULT_STRIKE_ALERTS,
                        ...(prev.strikeAlerts || {}),
                        notify1DayBefore: val,
                      },
                    }))
                  }
                  trackColor={{ false: "#2c2c2e", true: theme.primary }}
                  thumbColor="#ffffff"
                  ios_backgroundColor="#2c2c2e"
                />
              </View>

              <Text style={styles.iosPlaceFootnote}>
                {Platform.OS === "ios"
                  ? 'Crea automaticamente eventi nel calendario "StudICI - Scioperi" per gli scioperi che impattano la tua tratta.'
                  : "Invia notifiche automatiche per gli scioperi che impattano la tua tratta."}
              </Text>
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

function StationPickerScreen({ navigation, route }: any) {
  const pickerType: "departure" | "arrival" = route.params?.type || "departure";
  const {
    theme,
    filteredStations,
    searchingStations,
    stationSearchQuery,
    getSelectedStationCode,
    handleSelectStation,
  } = useCommuterModal();

  const selectedCode = getSelectedStationCode(pickerType);

  const onPickStation = useCallback(
    (station: StationInfo) => {
      handleSelectStation(station, pickerType);
      navigation.goBack();
    },
    [handleSelectStation, pickerType, navigation],
  );

  const quickStations =
    pickerType === "departure" ? QUICK_DEPARTURES : QUICK_ARRIVALS;
  const hasSearchQuery = stationSearchQuery.trim().length > 0;

  return (
    <View
      collapsable={false}
      style={{ flex: 1, width: "100%", backgroundColor: UNIFORM_MODAL_BG }}
    >
      <FlatList
        data={filteredStations}
        keyExtractor={stationKeyExtractor}
        ListHeaderComponent={
          <View
            collapsable={false}
            style={{
              width: "100%",
              paddingTop: 8,
              paddingBottom: 10,
            }}
          >
            {searchingStations && (
              <View style={{ paddingVertical: 6, alignItems: "center" }}>
                <ActivityIndicator size="small" color={theme.primary} />
              </View>
            )}

            {!hasSearchQuery && (
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.iosStationGroupLabel}>
                  SCELTA RAPIDA
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="always"
                  contentContainerStyle={styles.iosPresetRowContent}
                >
                  {quickStations.map((st) => {
                    const isSelected = selectedCode === st.code;
                    const label =
                      STATION_SHORT_NAMES[st.code] || st.shortName || st.name;
                    return (
                      <TouchableOpacity
                        key={st.code}
                        activeOpacity={0.75}
                        onPress={() => onPickStation(st)}
                        style={[
                          styles.iosPresetPill,
                          isSelected && {
                            backgroundColor: `${theme.primary}28`,
                            borderColor: theme.primary,
                          },
                        ]}
                      >
                        <Ionicons
                          name={isSelected ? "checkmark-circle" : "train-outline"}
                          size={12}
                          color={isSelected ? theme.accent : "#8e8e93"}
                          style={{ marginRight: 5 }}
                        />
                        <Text
                          style={[
                            styles.iosPresetPillText,
                            isSelected && {
                              color: theme.accent,
                              fontWeight: "700",
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            <Text style={styles.iosStationGroupLabel}>
              {hasSearchQuery
                ? `RISULTATI (${filteredStations.length})`
                : `TUTTE LE STAZIONI (${filteredStations.length})`}
            </Text>
          </View>
        }
        ListEmptyComponent={
          !searchingStations ? (
            <View style={styles.iosStationEmptyBox}>
              <Ionicons name="search-outline" size={22} color="#636366" />
              <Text style={styles.iosStationEmptyText}>
                Nessuna stazione trovata per “{stationSearchQuery.trim()}”
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <StationRowItem
            station={item}
            isSelected={selectedCode === item.code}
            isFirst={index === 0}
            isLast={index === filteredStations.length - 1}
            primaryColor={theme.primary}
            accentColor={theme.accent}
            subtleColor={theme.subtle}
            onPress={onPickStation}
          />
        )}
        getItemLayout={getStationItemLayout}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1, width: "100%" }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 36,
        }}
        initialNumToRender={15}
        maxToRenderPerBatch={20}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== "android"}
      />
    </View>
  );
}

function PreferredTrainsScreen({ navigation, route }: any) {
  const mode: "init" | "edit" = route.params?.mode === "init" ? "init" : "edit";
  const {
    theme,
    initTrainPreferences,
    setInitTrainPreferences,
    initDepartureStation,
    initArrivalStation,
    localConfig,
    setLocalConfig,
    persistTrainPreferencesImmediately,
  } = useCommuterModal();

  const sourcePrefs =
    mode === "init" ? initTrainPreferences : localConfig.trainPreferences;

  const currentPrefs: Required<TrainPreferences> = useMemo(
    () => ({
      ...DEFAULT_TRAIN_PREFERENCES,
      ...(sourcePrefs || {}),
    }),
    [sourcePrefs],
  );

  const preferredList = useMemo(
    () => getAllPreferredTrains(currentPrefs),
    [currentPrefs],
  );
  const preferredCount = preferredList.length;

  const groupedByDay = useMemo(() => {
    const groups: {
      dayIndex: number;
      dayLabel: string;
      items: NormalizedPreferredTrain[];
    }[] = [];
    for (const pref of preferredList) {
      const dayLabel = WEEKDAY_NAMES_FULL[pref.dayIndex] || `Giorno ${pref.dayIndex}`;
      let group = groups.find((g) => g.dayIndex === pref.dayIndex);
      if (!group) {
        group = { dayIndex: pref.dayIndex, dayLabel, items: [] };
        groups.push(group);
      }
      group.items.push(pref);
    }
    return groups;
  }, [preferredList]);

  const updatePrefs = useCallback(
    (next: TrainPreferences) => {
      if (mode === "init") {
        setInitTrainPreferences(next);
      } else {
        setLocalConfig((prev) => ({
          ...prev,
          trainPreferences: next,
        }));
        persistTrainPreferencesImmediately(next);
      }
    },
    [
      mode,
      setInitTrainPreferences,
      setLocalConfig,
      persistTrainPreferencesImmediately,
    ],
  );

  const removePreference = useCallback(
    (prefId: string) => {
      const normalizedMap = deduplicatePreferredTrainsMap(
        currentPrefs.preferredTrains,
      );
      delete normalizedMap[prefId];
      updatePrefs({
        ...currentPrefs,
        preferredTrains: deduplicatePreferredTrainsMap(normalizedMap),
      });
    },
    [currentPrefs, updatePrefs],
  );

  const depStationName =
    (mode === "init"
      ? initDepartureStation?.shortName || initDepartureStation?.name
      : localConfig.departureStation?.shortName ||
        localConfig.departureStation?.name) || "Partenza";
  const arrStationName =
    (mode === "init"
      ? initArrivalStation?.shortName || initArrivalStation?.name
      : localConfig.arrivalStation?.shortName ||
        localConfig.arrivalStation?.name) || "Arrivo";

  useEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: "Treni preferiti",
      headerBackVisible: false,
      headerTintColor: "#ffffff",
      headerStyle: { backgroundColor: UNIFORM_MODAL_BG },
      headerShadowVisible: false,
      headerTitleStyle: {
        color: "#ffffff",
        fontSize: 17,
        fontWeight: "600",
      },
      unstable_headerLeftItems: () => [
        {
          type: "button",
          label: "",
          icon: { type: "sfSymbol", name: "chevron.left" },
          tintColor: "#ffffff",
          onPress: () => navigation.goBack(),
          accessibilityLabel: "Indietro",
        },
      ],
      unstable_headerRightItems: () =>
        preferredCount > 0
          ? [
              {
                type: "button",
                label: "Azzera",
                variant: "prominent" as const,
                prominent: true,
                tintColor: "#ef4444",
                onPress: () =>
                  updatePrefs({ ...currentPrefs, preferredTrains: {} }),
                accessibilityLabel: "Azzera preferenze",
              },
            ]
          : [],
    });
  }, [navigation, preferredCount, currentPrefs, updatePrefs]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
      contentContainerStyle={{ padding: 16, paddingBottom: 44 }}
      showsVerticalScrollIndicator={false}
    >
      {preferredCount === 0 ? (
        <View style={styles.prefEmptyWrap}>
          <View style={styles.prefEmptyIconCircle}>
            <Ionicons name="star-outline" size={26} color="#fbbf24" />
          </View>
          <Text style={styles.prefEmptyTitle}>Nessun treno preferito</Text>
          <Text style={styles.prefEmptySub}>
            Nella schermata viaggio seleziona un treno e tocca la stella
            &quot;Preferenza&quot; per salvarlo.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 18 }}>
          {groupedByDay.map((group) => (
            <View key={group.dayLabel} style={styles.prefDaySection}>
              <Text style={styles.prefDayHeader}>
                {group.dayLabel.toUpperCase()}
              </Text>
              <View>
                {group.items.map((pref, idx) => {
                  const isOutbound = pref.direction === "outbound";
                  const dirLabel = isOutbound ? "Andata" : "Ritorno";
                  const trainTitle =
                    pref.label?.trim() ||
                    pref.trainNumber ||
                    `Treno ${pref.departureTime}`;
                  const routeLabel = isOutbound
                    ? `${depStationName} → ${arrStationName}`
                    : `${arrStationName} → ${depStationName}`;

                  return (
                    <SwipeToDeleteRow
                      key={pref.id}
                      onDelete={() => removePreference(pref.id)}
                      marginBottom={idx < group.items.length - 1 ? 8 : 0}
                      borderRadius={16}
                    >
                      <View style={styles.prefCardRow}>
                        <View style={styles.prefCardTopRow}>
                          <View
                            style={[
                              styles.prefDirPill,
                              isOutbound
                                ? {
                                    backgroundColor: theme.bg,
                                    borderColor: theme.border,
                                  }
                                : {
                                    backgroundColor: "rgba(56, 189, 248, 0.12)",
                                    borderColor: "rgba(56, 189, 248, 0.28)",
                                  },
                            ]}
                          >
                            <Ionicons
                              name={
                                isOutbound ? "arrow-forward" : "home-outline"
                              }
                              size={11}
                              color={isOutbound ? theme.accent : "#38bdf8"}
                            />
                            <Text
                              style={[
                                styles.prefDirPillText,
                                { color: isOutbound ? theme.accent : "#38bdf8" },
                              ]}
                            >
                              {dirLabel}
                            </Text>
                          </View>

                          <Text
                            style={styles.prefLectureSubject}
                            numberOfLines={1}
                          >
                            {trainTitle}
                          </Text>

                          <TouchableOpacity
                            style={styles.prefDeleteBtn}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => removePreference(pref.id)}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={15}
                              color="#ef4444"
                            />
                          </TouchableOpacity>
                        </View>

                        <View style={styles.prefCardBottomRow}>
                          <View style={styles.prefLectureTimeWrap}>
                            <Ionicons
                              name="train-outline"
                              size={13}
                              color="#8e8e93"
                            />
                            <Text
                              style={styles.prefLectureTimeText}
                              numberOfLines={1}
                            >
                              {routeLabel}
                            </Text>
                          </View>

                          <View style={styles.prefTrainPill}>
                            <Ionicons name="star" size={12} color="#fbbf24" />
                            <Text style={styles.prefTrainTime}>
                              {pref.departureTime}
                            </Text>
                            {pref.arrivalTime && (
                              <Text style={styles.prefTrainMeta}>
                                → {pref.arrivalTime}
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>
                    </SwipeToDeleteRow>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

type MapCoord = { latitude: number; longitude: number };

const fallbackRoutePolylineCache = new Map<string, MapCoord[]>();

function sampleMapCoords(coords: MapCoord[], maxPoints = 65): MapCoord[] {
  if (coords.length <= maxPoints) return coords;
  const out: MapCoord[] = [];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(coords[Math.round(i * step)]);
  }
  return out;
}

function densifyPolyline(coords: MapCoord[], minPoints = 20): MapCoord[] {
  if (coords.length < 2 || coords.length >= minPoints) return coords;
  const out: MapCoord[] = [];
  const segs = coords.length - 1;
  const stepsPerSeg = Math.max(2, Math.ceil((minPoints - 1) / segs));
  for (let i = 0; i < segs; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      out.push({
        latitude: a.latitude + (b.latitude - a.latitude) * t,
        longitude: a.longitude + (b.longitude - a.longitude) * t,
      });
    }
  }
  out.push(coords[coords.length - 1]);
  return out;
}

function coordDist(a: MapCoord, b: MapCoord): number {
  const dLat = a.latitude - b.latitude;
  const dLon = (a.longitude - b.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

function computeSeparatedMidpoints(
  geometries: { id: string; coords: MapCoord[] }[],
  originCoords: MapCoord | null,
  stationCoords: MapCoord | null,
): Record<string, MapCoord | null> {
  const result: Record<string, MapCoord | null> = {};
  if (geometries.length === 0) return result;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const g of geometries) {
    for (const c of g.coords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLon) minLon = c.longitude;
      if (c.longitude > maxLon) maxLon = c.longitude;
    }
  }
  const mapSpan =
    Number.isFinite(minLat) && Number.isFinite(maxLat)
      ? Math.max(maxLat - minLat, maxLon - minLon, 0.015)
      : 0.05;
  const minPillSep = mapSpan * 0.19;
  const minEndpointSep = mapSpan * 0.14;

  const placed: { id: string; pt: MapCoord }[] = [];

  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    if (g.coords.length === 0) {
      result[g.id] = originCoords || stationCoords || null;
      continue;
    }
    const dense = densifyPolyline(g.coords, 24);
    const startIdx = Math.max(1, Math.floor(dense.length * 0.16));
    const endIdx = Math.min(dense.length - 2, Math.ceil(dense.length * 0.84));

    let bestPt = dense[Math.floor(dense.length / 2)];
    let bestScore = -Infinity;

    for (let k = startIdx; k <= endIdx; k++) {
      const candidate = dense[k];
      const frac = k / Math.max(1, dense.length - 1);

      // Distanza minima da tutti gli altri percorsi (preferisce il tratto in cui la strada diverge)
      let distToOtherRoutes = mapSpan * 0.5;
      if (geometries.length > 1) {
        distToOtherRoutes = Infinity;
        for (let j = 0; j < geometries.length; j++) {
          if (j === i) continue;
          const other = geometries[j].coords;
          const step = Math.max(1, Math.floor(other.length / 24));
          for (let m = 0; m < other.length; m += step) {
            const d = coordDist(candidate, other[m]);
            if (d < distToOtherRoutes) distToOtherRoutes = d;
          }
        }
      }

      // Penalità forte se troppo vicino a una pillola già posizionata
      let pillPenalty = 0;
      for (const prev of placed) {
        const d = coordDist(candidate, prev.pt);
        if (d < minPillSep) {
          pillPenalty += (minPillSep - d) * 6;
        }
      }

      // Penalità se troppo vicino a Casa o Stazione
      let endpointPenalty = 0;
      if (originCoords) {
        const d0 = coordDist(candidate, originCoords);
        if (d0 < minEndpointSep) endpointPenalty += (minEndpointSep - d0) * 4;
      }
      if (stationCoords) {
        const d1 = coordDist(candidate, stationCoords);
        if (d1 < minEndpointSep) endpointPenalty += (minEndpointSep - d1) * 4;
      }

      // Leggera preferenza verso il centro della tratta
      const centerBonus = (1 - Math.abs(frac - 0.5) * 2) * mapSpan * 0.04;
      const score =
        distToOtherRoutes * 2.2 + centerBonus - pillPenalty - endpointPenalty;

      if (score > bestScore) {
        bestScore = score;
        bestPt = candidate;
      }
    }

    placed.push({ id: g.id, pt: { ...bestPt } });
  }

  // Passaggio finale di separazione morbida se due pillole restano comunque troppo vicine
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i].pt;
        const b = placed[j].pt;
        const d = coordDist(a, b);
        if (d < minPillSep) {
          const push = (minPillSep - d) * 0.55;
          const dx = d > 1e-6 ? (b.latitude - a.latitude) / d : 0.7;
          const dy = d > 1e-6 ? (b.longitude - a.longitude) / d : 0.7;
          a.latitude -= dx * push;
          a.longitude -= dy * push;
          b.latitude += dx * push;
          b.longitude += dy * push;
        }
      }
    }
  }

  for (const item of placed) {
    result[item.id] = item.pt;
  }
  return result;
}

async function queryOsrmPolylineEndpoint(
  baseUrl: string,
  coordStr: string,
): Promise<MapCoord[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `${baseUrl}/${coordStr}?overview=full&geometries=geojson&continue_straight=false`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": "StudICI/3.0",
          Accept: "application/json",
        },
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rawCoords: [number, number][] | undefined =
      data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) return null;
    return sampleMapCoords(
      rawCoords.map(([lon, lat]) => ({ latitude: lat, longitude: lon })),
      280,
    );
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFallbackOsrmPolyline(
  origin: MapCoord,
  waypoints: MapCoord[],
  station: MapCoord,
): Promise<MapCoord[] | null> {
  const validWaypoints = waypoints.filter(
    (wp) =>
      typeof wp.latitude === "number" &&
      typeof wp.longitude === "number" &&
      !Number.isNaN(wp.latitude) &&
      !Number.isNaN(wp.longitude),
  );
  const pts = [origin, ...validWaypoints, station];
  const coordStr = pts.map((p) => `${p.longitude},${p.latitude}`).join(";");

  // Prova prima il server OSRM principale, poi il mirror openstreetmap.de
  const primary = await queryOsrmPolylineEndpoint(
    "https://router.project-osrm.org/route/v1/driving",
    coordStr,
  );
  if (primary) return primary;

  return queryOsrmPolylineEndpoint(
    "https://routing.openstreetmap.de/routed-car/route/v1/driving",
    coordStr,
  );
}

interface FallbackOsrmAlt {
  coords: MapCoord[];
  summary: string;
  distanceMeters: number;
}

async function fetchFallbackOsrmAlternatives(
  origin: MapCoord,
  station: MapCoord,
): Promise<FallbackOsrmAlt[]> {
  const coordStr = `${origin.longitude},${origin.latitude};${station.longitude},${station.latitude}`;
  const urls = [
    `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&alternatives=3&steps=true`,
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordStr}?overview=full&geometries=geojson&alternatives=3&steps=true`,
  ];
  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "StudICI/3.0", Accept: "application/json" },
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (!Array.isArray(data?.routes) || data.routes.length === 0) continue;
      const out: FallbackOsrmAlt[] = [];
      for (const r of data.routes) {
        const rawCoords: [number, number][] | undefined = r?.geometry?.coordinates;
        if (!Array.isArray(rawCoords) || rawCoords.length < 2) continue;
        const stepNames = Array.isArray(r?.legs?.[0]?.steps)
          ? r.legs[0].steps
              .map((s: any) => String(s?.name || "").trim())
              .filter(Boolean)
          : [];
        const summary = [
          String(r?.legs?.[0]?.summary || ""),
          ...stepNames,
        ]
          .join(" ")
          .toLowerCase();
        out.push({
          coords: sampleMapCoords(
            rawCoords.map(([lon, lat]) => ({ latitude: lat, longitude: lon })),
            280,
          ),
          summary,
          distanceMeters: Number(r?.distance ?? 0),
        });
      }
      if (out.length > 0) return out;
    } catch {
      // prova il mirror successivo
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

function polylinesNearlyIdentical(a: MapCoord[], b: MapCoord[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  const sampleFracs = [0.15, 0.25, 0.4, 0.55, 0.7, 0.85];
  let maxDist = 0;
  for (const f of sampleFracs) {
    const pa = a[Math.min(a.length - 1, Math.floor(f * (a.length - 1)))];
    let minD = Infinity;
    const step = Math.max(1, Math.floor(b.length / 40));
    for (let j = 0; j < b.length; j += step) {
      const d = coordDist(pa, b[j]);
      if (d < minD) minD = d;
    }
    if (minD > maxDist) maxDist = minD;
  }
  // ~0.0025 deg ≈ 270m di scostamento massimo su tutta la tratta
  return maxDist < 0.0025;
}

function matchRouteNameTokens(routeName: string, summaryLower: string): number {
  const tokens = routeName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && t !== "strada" && t !== "via" && t !== "viale");
  let hits = 0;
  for (const t of tokens) {
    if (summaryLower.includes(t)) hits++;
  }
  return hits;
}

function CarRoutePickerScreen({ navigation }: any) {
  const {
    theme,
    isUnconfigured,
    localConfig,
    drivingEstimate,
    calculatingDriving,
    handleSelectCarRoute,
    initDrivingEstimate,
    initCalculatingDriving,
    initRouteSelectionMode,
    initSelectedRouteId,
    handleSelectInitCarRoute,
    initOriginCoords,
    initOriginAddress,
    initDepartureStation,
  } = useCommuterModal();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView | null>(null);

  const isInit = isUnconfigured;
  const estimate = isInit ? initDrivingEstimate : drivingEstimate;
  const calculating = isInit ? initCalculatingDriving : calculatingDriving;
  const routeSelectionMode: "auto" | "fixed" = isInit
    ? initRouteSelectionMode
    : localConfig.carLeg?.routeSelectionMode || "auto";
  const selectedRouteId = isInit
    ? initSelectedRouteId
    : localConfig.carLeg?.selectedRouteId;
  const onSelect = isInit ? handleSelectInitCarRoute : handleSelectCarRoute;

  const originLabel = isInit
    ? initOriginAddress || "Casa"
    : localConfig.originAddress || "Casa";
  const stationLabel = isInit
    ? initDepartureStation?.shortName ||
      initDepartureStation?.name ||
      "Stazione"
    : localConfig.departureStation?.shortName ||
      localConfig.departureStation?.name ||
      "Stazione";

  const availableRoutes = useMemo(
    () => estimate?.availableRoutes || [],
    [estimate?.availableRoutes],
  );

  const fastestRoute = useMemo(() => {
    if (availableRoutes.length === 0) return null;
    return availableRoutes.reduce((best, item) =>
      item.currentDurationMinutes < best.currentDurationMinutes ? item : best,
    );
  }, [availableRoutes]);

  const activeRouteId =
    routeSelectionMode === "fixed"
      ? selectedRouteId || estimate?.activeRouteId || fastestRoute?.id
      : estimate?.activeRouteId || fastestRoute?.id;

  const originCoords = useMemo(() => {
    const estOrigin = estimate?.originCoords;
    if (estOrigin) {
      return {
        latitude: estOrigin.lat,
        longitude: estOrigin.lon,
      };
    }
    const cfgCoords = isInit ? initOriginCoords : localConfig.originCoords;
    if (cfgCoords) {
      return { latitude: cfgCoords.lat, longitude: cfgCoords.lon };
    }
    return null;
  }, [estimate, initOriginCoords, isInit, localConfig.originCoords]);

  const stationCoords = useMemo(() => {
    const estStation = estimate?.stationCoords;
    if (estStation) {
      return {
        latitude: estStation.lat,
        longitude: estStation.lon,
      };
    }
    return null;
  }, [estimate]);

  const [fallbackPolylines, setFallbackPolylines] = useState<
    Record<string, MapCoord[]>
  >({});
  const [loadingPolylines, setLoadingPolylines] = useState(false);
  const [isMapInteracting, setIsMapInteracting] = useState(false);

  useEffect(() => {
    if (!originCoords || !stationCoords || availableRoutes.length === 0) return;
    const missing = availableRoutes.filter(
      (r) =>
        (!r.polylineCoords || r.polylineCoords.length < 8) &&
        !fallbackRoutePolylineCache.has(r.id),
    );
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      if (!cancelled) setLoadingPolylines(true);
      try {
        // Scarica tutte le strade mancanti in sequenza e verifica eventuali collisioni tra percorsi
        // (es. se i waypoint cached cadono dopo una divergenza nel tratto iniziale) usando alternatives=3 OSRM.
        const fetchedBatch: Record<string, MapCoord[]> = {};
        for (let idx = 0; idx < missing.length; idx++) {
          if (cancelled) break;
          const route = missing[idx];
          const pts = await fetchFallbackOsrmPolyline(
            originCoords,
            route.waypoints || [],
            stationCoords,
          );
          if (cancelled) break;
          if (pts && pts.length >= 2) {
            fetchedBatch[route.id] = pts;
          }
          if (idx < missing.length - 1) {
            await new Promise((r) => setTimeout(r, 150));
          }
        }

        // Controllo generico anti-collisione: se due rotte diverse hanno prodotto la stessa polilinea OSRM,
        // cerca tra le alternative OSRM dirette una geometria distinta coerente col nome della strada.
        const batchIds = Object.keys(fetchedBatch);
        const collidingIds = new Set<string>();
        for (let i = 0; i < batchIds.length; i++) {
          for (let j = i + 1; j < batchIds.length; j++) {
            if (
              polylinesNearlyIdentical(
                fetchedBatch[batchIds[i]],
                fetchedBatch[batchIds[j]],
              )
            ) {
              collidingIds.add(batchIds[i]);
              collidingIds.add(batchIds[j]);
            }
          }
        }

        if (!cancelled && collidingIds.size > 0) {
          const alts = await fetchFallbackOsrmAlternatives(
            originCoords,
            stationCoords,
          );
          if (!cancelled && alts.length > 0) {
            const usedPolys: MapCoord[][] = Object.entries(fetchedBatch)
              .filter(([id]) => !collidingIds.has(id))
              .map(([, coords]) => coords);

            for (const route of missing) {
              if (!collidingIds.has(route.id)) continue;
              const currentPoly = fetchedBatch[route.id];
              const alreadyUsed =
                currentPoly &&
                usedPolys.some((u) => polylinesNearlyIdentical(u, currentPoly));

              // Cerca l'alternativa OSRM non ancora assegnata che corrisponde meglio al nome strada
              let bestAlt: FallbackOsrmAlt | null = null;
              let bestScore = -1;
              for (const alt of alts) {
                if (
                  usedPolys.some((u) => polylinesNearlyIdentical(u, alt.coords))
                ) {
                  continue;
                }
                const nameHits = matchRouteNameTokens(
                  `${route.name} ${route.roadsDetail || ""}`,
                  alt.summary,
                );
                const distDiffKm =
                  Math.abs(alt.distanceMeters - route.distanceMeters) / 1000;
                const score = nameHits * 10 - distDiffKm * 0.5;
                if (score > bestScore) {
                  bestScore = score;
                  bestAlt = alt;
                }
              }

              if (bestAlt && (alreadyUsed || bestScore >= 10)) {
                fetchedBatch[route.id] = bestAlt.coords;
                usedPolys.push(bestAlt.coords);
              } else if (currentPoly) {
                usedPolys.push(currentPoly);
              }
            }
          }
        }

        if (!cancelled && Object.keys(fetchedBatch).length > 0) {
          for (const [id, coords] of Object.entries(fetchedBatch)) {
            fallbackRoutePolylineCache.set(id, coords);
          }
          setFallbackPolylines((prev) => ({ ...prev, ...fetchedBatch }));
        }
      } finally {
        if (!cancelled) setLoadingPolylines(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [availableRoutes, originCoords, stationCoords]);

  const routeGeometries = useMemo(() => {
    const raw = availableRoutes.map((route) => {
      let coords: MapCoord[] = [];
      let isDetailedRoad = false;
      const cachedFallback =
        fallbackPolylines[route.id] || fallbackRoutePolylineCache.get(route.id);
      if (route.polylineCoords && route.polylineCoords.length >= 8) {
        coords = route.polylineCoords.map((p) => ({
          latitude: p.latitude,
          longitude: p.longitude,
        }));
        isDetailedRoad = true;
      } else if (cachedFallback && cachedFallback.length >= 2) {
        coords = cachedFallback;
        isDetailedRoad = true;
      } else if (!loadingPolylines) {
        if (originCoords) coords.push(originCoords);
        if (route.waypoints && route.waypoints.length > 0) {
          for (const wp of route.waypoints) {
            coords.push({ latitude: wp.latitude, longitude: wp.longitude });
          }
        }
        if (stationCoords) coords.push(stationCoords);
      }
      return { id: route.id, route, coords, isDetailedRoad };
    });

    const separatedMidpoints = computeSeparatedMidpoints(
      raw.map((r) => ({ id: r.id, coords: r.coords })),
      originCoords,
      stationCoords,
    );

    return raw.map((item) => ({
      route: item.route,
      coords: item.coords,
      isDetailedRoad: item.isDetailedRoad,
      midpoint:
        separatedMidpoints[item.id] || originCoords || stationCoords || null,
    }));
  }, [availableRoutes, fallbackPolylines, loadingPolylines, originCoords, stationCoords]);

  const allFitCoords = useMemo(() => {
    const pts: { latitude: number; longitude: number }[] = [];
    for (const item of routeGeometries) {
      for (const c of item.coords) {
        pts.push(c);
      }
    }
    if (pts.length < 2) {
      if (originCoords) pts.push(originCoords);
      if (stationCoords) pts.push(stationCoords);
    }
    return pts;
  }, [routeGeometries, originCoords, stationCoords]);

  const initialRegion = useMemo(() => {
    if (allFitCoords.length === 0) {
      return {
        latitude: 42.55,
        longitude: 12.42,
        latitudeDelta: 0.25,
        longitudeDelta: 0.25,
      };
    }
    let minLat = allFitCoords[0].latitude;
    let maxLat = allFitCoords[0].latitude;
    let minLon = allFitCoords[0].longitude;
    let maxLon = allFitCoords[0].longitude;
    for (const c of allFitCoords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLon) minLon = c.longitude;
      if (c.longitude > maxLon) maxLon = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.45, 0.03),
      longitudeDelta: Math.max((maxLon - minLon) * 1.45, 0.03),
    };
  }, [allFitCoords]);

  const fitMapToRoutes = useCallback(() => {
    if (!mapRef.current || allFitCoords.length < 2) return;
    mapRef.current.fitToCoordinates(allFitCoords, {
      edgePadding: { top: 58, right: 36, bottom: 28, left: 36 },
      animated: true,
    });
  }, [allFitCoords]);

  useEffect(() => {
    const timer = setTimeout(fitMapToRoutes, 220);
    return () => clearTimeout(timer);
  }, [fitMapToRoutes]);

  useEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: "Percorso in auto",
      headerBackVisible: false,
      headerTintColor: "#ffffff",
      headerStyle: { backgroundColor: UNIFORM_MODAL_BG },
      headerShadowVisible: false,
      headerTitleStyle: {
        color: "#ffffff",
        fontSize: 17,
        fontWeight: "600",
      },
      unstable_headerLeftItems: () => [
        {
          type: "button",
          label: "",
          icon: { type: "sfSymbol", name: "chevron.left" },
          tintColor: "#ffffff",
          onPress: () => navigation.goBack(),
          accessibilityLabel: "Indietro",
        },
      ],
    });
  }, [navigation]);

  // Percorso attivo separato (disegnato come singolo overlay sopra le tracce base stabili
  // per forzare l'evidenziazione istantanea su MKMapView iOS senza rimontare le tracce di sfondo)
  const activeRouteGeom = useMemo(() => {
    return (
      routeGeometries.find((g) => g.route.id === activeRouteId) ||
      routeGeometries[0] ||
      null
    );
  }, [routeGeometries, activeRouteId]);

  const activePolylineCoords = useMemo(() => {
    if (!activeRouteGeom || activeRouteGeom.coords.length < 2) return [];
    return activeRouteGeom.coords.map((c) => ({
      latitude: c.latitude,
      longitude: c.longitude,
    }));
  }, [activeRouteGeom]);

  // Forza il ridisegno dell'overlay attivo su MKMapView iOS quando si seleziona un altro percorso dalla lista
  const prevActiveRouteIdRef = useRef<string | undefined>(activeRouteId);
  useEffect(() => {
    if (!activeRouteId || prevActiveRouteIdRef.current === activeRouteId) {
      prevActiveRouteIdRef.current = activeRouteId;
      return;
    }
    prevActiveRouteIdRef.current = activeRouteId;
    if (allFitCoords.length >= 2) {
      const rafId = requestAnimationFrame(() => {
        mapRef.current?.fitToCoordinates(allFitCoords, {
          edgePadding: { top: 48, right: 36, bottom: 36, left: 36 },
          animated: true,
        });
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [activeRouteId, allFitCoords]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
      scrollEnabled={!isMapInteracting}
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom + 28, 36),
        gap: 10,
      }}
      showsVerticalScrollIndicator={false}
    >
      {/* Mappa interattiva inquadrata in card arrotondata iOS */}
      <View
        style={styles.carMapCard}
        onTouchStart={() => setIsMapInteracting(true)}
        onTouchEnd={() => setIsMapInteracting(false)}
        onTouchCancel={() => setIsMapInteracting(false)}
      >
        {allFitCoords.length >= 2 ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={initialRegion}
            userInterfaceStyle="dark"
            scrollEnabled
            zoomEnabled
            pitchEnabled={false}
            rotateEnabled={false}
            showsCompass={false}
            onMapReady={fitMapToRoutes}
            onRegionChangeComplete={() => setIsMapInteracting(false)}
          >
            {routeGeometries.map(({ route, coords }) => {
              if (coords.length < 2) return null;
              return (
                <Polyline
                  key={`poly_base_${route.id}_${coords.length}`}
                  coordinates={coords}
                  strokeColor="rgba(148, 163, 184, 0.72)"
                  strokeWidth={4.2}
                  lineCap="round"
                  lineJoin="round"
                  tappable
                  zIndex={1}
                  onPress={() => onSelect("fixed", route.id)}
                />
              );
            })}

            {activeRouteGeom && activePolylineCoords.length >= 2 && (
              <Polyline
                key={`poly_active_${activeRouteGeom.route.id}_${activePolylineCoords.length}`}
                coordinates={activePolylineCoords}
                strokeColor={theme.primary}
                strokeWidth={6.5}
                lineCap="round"
                lineJoin="round"
                tappable
                zIndex={10}
                onPress={() => onSelect("fixed", activeRouteGeom.route.id)}
              />
            )}

            {originCoords && (
              <Marker
                coordinate={originCoords}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
              >
                <View style={styles.carMapEndpointPinHome}>
                  <Ionicons name="home" size={13} color="#ffffff" />
                </View>
              </Marker>
            )}

            {stationCoords && (
              <Marker
                coordinate={stationCoords}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
              >
                <View
                  style={[
                    styles.carMapEndpointPinStation,
                    { backgroundColor: theme.primary },
                  ]}
                >
                  <Ionicons name="train" size={13} color="#ffffff" />
                </View>
              </Marker>
            )}

            {routeGeometries.map(({ route, midpoint }) => {
              if (!midpoint) return null;
              const isActive = route.id === activeRouteId;
              return (
                <Marker
                  key={`pill_${route.id}_${isActive ? "a" : "i"}_${route.currentDurationMinutes}`}
                  coordinate={midpoint}
                  anchor={{ x: 0.5, y: 0.5 }}
                  zIndex={isActive ? 12 : 2}
                  tracksViewChanges={false}
                  onPress={() => onSelect("fixed", route.id)}
                >
                  <View
                    style={[
                      styles.carMapTimePill,
                      isActive
                        ? {
                            backgroundColor: theme.primary,
                            borderColor: "rgba(255,255,255,0.45)",
                          }
                        : styles.carMapTimePillInactive,
                    ]}
                  >
                    <Text style={styles.carMapTimePillText}>
                      {route.currentDurationMinutes}m
                    </Text>
                  </View>
                </Marker>
              );
            })}
          </MapView>
        ) : (
          <View style={styles.carMapEmptyBox}>
            {calculating ? (
              <>
                <ActivityIndicator size="small" color={theme.primary} />
                <Text style={styles.carMapEmptyText}>
                  Calcolo percorsi stradali...
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="map-outline" size={26} color="#64748b" />
                <Text style={styles.carMapEmptyText}>
                  Imposta punto di partenza e stazione per vedere i percorsi
                  sulla mappa.
                </Text>
              </>
            )}
          </View>
        )}

        {/* Badge rotta in sovrimpressione */}
        <View style={styles.carMapTopOverlay} pointerEvents="none">
          <Ionicons name="car-sport" size={12} color={theme.primary} />
          <Text style={styles.carMapTopOverlayText} numberOfLines={1}>
            {originLabel} → {stationLabel}
          </Text>
          {loadingPolylines && (
            <ActivityIndicator size="small" color={theme.primary} />
          )}
        </View>

        {/* Pulsante rapido ricentra rotta */}
        {allFitCoords.length >= 2 && (
          <TouchableOpacity
            style={styles.carMapRecenterBtn}
            activeOpacity={0.75}
            onPress={fitMapToRoutes}
            accessibilityLabel="Ricentra mappa sui percorsi"
          >
            <Ionicons name="scan-outline" size={15} color="#ffffff" />
          </TouchableOpacity>
        )}
      </View>

      {/* Selezione modalità e strade (stile Apple Maps iOS) */}
      <Text style={[styles.carPickerSectionLabel, { marginTop: 6 }]}>
        MODALITÀ DI SCELTA
      </Text>

      {/* Opzione Automatica */}
      <TouchableOpacity
        style={[
          styles.carRouteGlassCard,
          routeSelectionMode === "auto" && {
            borderColor: `${theme.primary}88`,
            backgroundColor: `${theme.primary}20`,
          },
        ]}
        activeOpacity={0.78}
        onPress={() => onSelect("auto")}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <View style={styles.carRouteGlassTopRow}>
            <Ionicons
              name="sparkles"
              size={16}
              color={routeSelectionMode === "auto" ? theme.accent : "#34d399"}
            />
            <Text style={styles.carRouteGlassHeroText}>Automatico</Text>
          </View>
          <Text style={styles.carRouteGlassMetaText} numberOfLines={1}>
            {fastestRoute
              ? `${fastestRoute.name} · ${fastestRoute.currentDurationMinutes} min · ${fastestRoute.distanceKm} km`
              : "Calcolo dinamico in base a giorno e ora"}
          </Text>
          <Text style={[styles.carRouteGlassStatusText, { color: "#34d399" }]}>
            Sceglie sempre la strada più veloce
          </Text>
        </View>
        <View
          style={[
            styles.carRouteCheckCircle,
            routeSelectionMode === "auto" && {
              borderColor: theme.primary,
              backgroundColor: theme.primary,
            },
          ]}
        >
          {routeSelectionMode === "auto" && (
            <Ionicons name="checkmark" size={14} color="#ffffff" />
          )}
        </View>
      </TouchableOpacity>

      {availableRoutes.length > 0 && (
        <>
          <Text style={[styles.carPickerSectionLabel, { marginTop: 8 }]}>
            PERCORSI DISPONIBILI ({availableRoutes.length})
          </Text>

          {availableRoutes.map((route) => {
            const isSelectedFixed =
              routeSelectionMode === "fixed" &&
              (selectedRouteId === route.id ||
                (!selectedRouteId && estimate?.activeRouteId === route.id));
            const isAutoChosen =
              routeSelectionMode === "auto" &&
              estimate?.activeRouteId === route.id;
            const isFastest =
              fastestRoute?.id === route.id && availableRoutes.length > 1;
            const delayMin = Math.max(0, route.trafficDelayMinutes);
            const returnMin =
              route.returnBaseDurationMinutes ?? route.baseDurationMinutes;

            const statusParts: string[] = [];
            if (isFastest) statusParts.push("Più veloce");
            if (isAutoChosen) statusParts.push("In uso ora");
            if (delayMin > 0) {
              statusParts.push(`+${delayMin} min traffico`);
            }
            const statusColor =
              delayMin >= 4
                ? "#f59e0b"
                : delayMin > 0
                  ? "#60a5fa"
                  : isFastest
                    ? "#34d399"
                    : "rgba(255,255,255,0.52)";

            return (
              <TouchableOpacity
                key={route.id}
                style={[
                  styles.carRouteGlassCard,
                  isSelectedFixed && {
                    borderColor: `${theme.primary}88`,
                    backgroundColor: `${theme.primary}20`,
                  },
                  isAutoChosen && {
                    borderColor: "rgba(255,255,255,0.2)",
                  },
                ]}
                activeOpacity={0.78}
                onPress={() => onSelect("fixed", route.id)}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.carRouteGlassTopRow}>
                    <Text style={styles.carRouteGlassHeroText}>
                      {route.currentDurationMinutes} min
                    </Text>
                    <Text style={styles.carRouteGlassDot}>·</Text>
                    <Text
                      style={styles.carRouteGlassRoadName}
                      numberOfLines={1}
                    >
                      {route.name}
                    </Text>
                  </View>
                  <Text style={styles.carRouteGlassMetaText} numberOfLines={1}>
                    Andata {route.currentDurationMinutes} min · Ritorno{" "}
                    {returnMin} min · {route.distanceKm} km
                  </Text>
                  {statusParts.length > 0 && (
                    <Text
                      style={[
                        styles.carRouteGlassStatusText,
                        { color: statusColor },
                      ]}
                      numberOfLines={1}
                    >
                      {statusParts.join(" · ")}
                    </Text>
                  )}
                </View>

                <View
                  style={[
                    styles.carRouteCheckCircle,
                    isSelectedFixed && {
                      borderColor: theme.primary,
                      backgroundColor: theme.primary,
                    },
                  ]}
                >
                  {isSelectedFixed && (
                    <Ionicons name="checkmark" size={14} color="#ffffff" />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

function CommuterSheetScreen({ navigation }: any) {
  const { onClose, theme, handleStationSearchChange } = useCommuterModal();

  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", () => {
      onClose();
    });
    return unsub;
  }, [navigation, onClose]);

  return (
    <View
      collapsable={false}
      style={{ flex: 1, backgroundColor: UNIFORM_MODAL_BG }}
    >
      <CommuterModalStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: UNIFORM_MODAL_BG },
          headerShadowVisible: false,
          headerTintColor: "#ffffff",
          headerBackButtonDisplayMode: "minimal",
          headerBackTitle: "",
          headerTitleStyle: {
            color: "#ffffff",
            fontSize: 17,
            fontWeight: "600",
          },
          contentStyle: { backgroundColor: UNIFORM_MODAL_BG },
          animation: "slide_from_right",
        }}
      >
        <CommuterModalStack.Screen name="MainForm" component={MainFormScreen} />
        <CommuterModalStack.Screen
          name="StationPicker"
          component={StationPickerScreen}
          options={({ route }: any) => ({
            headerShown: true,
            title:
              route?.params?.type === "arrival"
                ? "Stazione di arrivo (Roma)"
                : "Stazione di partenza",
            headerBackButtonDisplayMode: "minimal",
            headerBackTitle: "",
            headerSearchBarOptions: {
              placeholder: "Cerca tra tutte le stazioni italiane...",
              textColor: "#ffffff",
              tintColor: theme.primary,
              headerIconColor: "#8e8e93",
              hintTextColor: "#71717a",
              autoCapitalize: "words",
              placement: "stacked",
              hideWhenScrolling: false,
              onChangeText: (e: any) =>
                handleStationSearchChange(e.nativeEvent.text),
              onCancelButtonPress: () => handleStationSearchChange(""),
            },
          })}
        />
        <CommuterModalStack.Screen
          name="PreferredTrains"
          component={PreferredTrainsScreen}
        />
        <CommuterModalStack.Screen
          name="CarRoutePicker"
          component={CarRoutePickerScreen}
        />
      </CommuterModalStack.Navigator>
    </View>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  modalContainer: {
    height: "92%",
    backgroundColor: UNIFORM_MODAL_BG,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: "hidden",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  sheetHandleContainer: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 38,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  title: {
    fontSize: 16.5,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  cancelText: {
    fontSize: 15.5,
    color: "#8e8e93",
  },
  saveText: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  body: {
    flex: 1,
    padding: 16,
  },
  card: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    padding: 16,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  cardHeaderBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  cardHeaderTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#8e8e93",
    letterSpacing: 0.8,
  },
  cardDivider: {
    height: 1,
    backgroundColor: "#2c2c2e",
    marginVertical: 12,
  },
  inputGroup: {
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#d4d4d8",
    marginBottom: 8,
  },
  placeInputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#121214",
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    paddingHorizontal: 12,
    height: 44,
  },
  placeInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14.5,
  },
  suggestionsBox: {
    marginTop: 8,
    backgroundColor: "#121214",
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    overflow: "hidden",
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  suggestionRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2c2c2e",
  },
  suggestionIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionTitle: {
    color: "#ffffff",
    fontSize: 13.5,
    fontWeight: "600",
  },
  suggestionSubtitle: {
    color: "#8e8e93",
    fontSize: 11.5,
    marginTop: 1,
  },
  inputHelp: {
    fontSize: 11,
    color: "#71717a",
    marginTop: 8,
    lineHeight: 15,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
  },
  switchDesc: {
    fontSize: 12.5,
    color: "#8e8e93",
    marginTop: 2,
    lineHeight: 16,
  },
  autoCalcCard: {
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  autoCalcHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  autoCalcIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 9,
  },
  autoCalcTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#ffffff",
  },
  autoCalcRoute: {
    fontSize: 11,
    color: "#8e8e93",
    marginTop: 1,
  },
  autoCalcStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    borderRadius: CARD_RADIUS.cardInner,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  autoCalcStat: {
    flex: 1,
    alignItems: "center",
  },
  autoCalcStatValue: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  autoCalcStatLabel: {
    fontSize: 10.5,
    color: "#8e8e93",
    marginTop: 2,
    fontWeight: "600",
  },
  autoCalcStatDivider: {
    width: 1,
    height: 24,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  fluencyBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  fluencyBadgeText: {
    fontSize: 11.5,
    color: "#d4d4d8",
    fontWeight: "500",
  },
  stepperContainer: {
    marginTop: 4,
  },
  stepperHeader: {
    marginBottom: 8,
  },
  stepperLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#d4d4d8",
  },
  stepperHelp: {
    fontSize: 11,
    color: "#71717a",
    marginTop: 2,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
    marginBottom: 10,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    justifyContent: "center",
  },
  chipActive: {
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#a1a1aa",
  },
  chipTextActive: {
    fontWeight: "700",
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  stepperSubtext: {
    fontSize: 12,
    color: "#8e8e93",
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#121214",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    padding: 3,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#242426",
    justifyContent: "center",
    alignItems: "center",
  },
  stepperValue: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    paddingHorizontal: 12,
    minWidth: 55,
    textAlign: "center",
  },
  stationFieldLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#71717a",
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  urbanSelectorContainer: {
    flexDirection: "row",
    backgroundColor: "#121214",
    borderRadius: CARD_RADIUS.cardInner,
    padding: 3,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    marginTop: 6,
    marginBottom: 8,
  },
  urbanSelectorBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 9,
  },
  urbanSelectorBtnActive: {
    borderWidth: 1,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  urbanSelectorText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8e8e93",
  },
  urbanSelectorTextActive: {
    fontWeight: "700",
  },
  urbanModesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  urbanModePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#121214",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    gap: 6,
  },
  urbanModeText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#e2e8f0",
  },
  pickerHeader: {
    marginBottom: 14,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  backBtnText: {
    fontSize: 13.5,
    marginLeft: 4,
    fontWeight: "600",
  },
  pickerTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14.5,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#71717a",
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 4,
  },
  stationRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  stationIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  stationName: {
    fontSize: 14.5,
    fontWeight: "600",
    color: "#ffffff",
  },
  stationCode: {
    fontSize: 11,
    color: "#71717a",
    marginTop: 2,
  },

  /* Stili Modalità Inizializzazione Primo Avvio */
  initScrollView: {
    flex: 1,
  },
  initScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  stationGridItemDashed: {
    borderStyle: "dashed",
    borderWidth: 1.5,
    backgroundColor: "transparent",
  },
  channelHeroHeader: {
    alignItems: "center",
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  channelIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  channelHeroTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#ffffff",
    letterSpacing: 0.3,
    textAlign: "center",
    marginBottom: 6,
  },
  channelHeroSubtitle: {
    fontSize: 13,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 380,
  },
  pillSection: {
    marginBottom: 28,
    overflow: "visible",
  },
  pillSectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#71717a",
    letterSpacing: 0.8,
    marginBottom: 12,
    textAlign: "center",
  },
  iosPillInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1c1c1e",
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: "#2c2c2e",
    paddingHorizontal: 16,
    height: 44,
  },
  iosPillInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "500",
  },
  channelRowEqual: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    gap: 8,
    overflow: "visible",
    paddingVertical: 4,
  },
  chipEqual: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    paddingHorizontal: 12,
  },
  stationGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
    width: "100%",
  },
  stationGridItem: {
    width: "48.5%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    paddingHorizontal: 6,
  },
  stationActionPill: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#3f3f46",
    borderStyle: "dashed",
    paddingHorizontal: 12,
    marginTop: 8,
  },
  subPillGroup: {
    marginTop: 14,
    width: "100%",
    alignItems: "stretch",
  },
  subPillLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#71717a",
    letterSpacing: 0.7,
    marginBottom: 8,
    textAlign: "center",
  },
  chipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    overflow: "visible",
    paddingVertical: 4,
  },
  timeBufferContainer: {
    width: "100%",
    alignItems: "center",
    marginTop: 4,
    paddingBottom: 8,
  },
  zeroOptionChip: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2c2c2e",
    marginBottom: 8,
  },
  timeQuickRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    gap: 6,
  },
  timeQuickChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#2c2c2e",
  },
  preferredClearBtn: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#1c1c1e",
    borderWidth: 1,
    borderColor: "#2c2c2e",
    justifyContent: "center",
  },
  preferredClearText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#f87171",
  },
  preferredListContainer: {
    marginTop: 10,
    gap: 6,
  },
  preferredItemRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    borderRadius: CARD_RADIUS.cardInner,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  preferredItemLeft: {
    flex: 1,
    marginRight: 8,
  },
  preferredItemTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#ffffff",
  },
  preferredItemSub: {
    fontSize: 11,
    color: "#8e8e93",
    marginTop: 1,
  },
  preferredItemTrain: {
    fontSize: 12,
    fontWeight: "700",
    color: "#fbbf24",
    marginRight: 8,
  },
  trainPrefRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    width: "100%",
  },
  trainPrefChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 6,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#2c2c2e",
  },
  timeStepperCenteredRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
    width: "100%",
  },
  fineStepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginLeft: 4,
  },
  fineStepPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#27272a",
    borderWidth: 1,
    borderColor: "#3f3f46",
    justifyContent: "center",
    alignItems: "center",
  },
  fineStepValuePill: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  fineStepValueText: {
    fontSize: 12,
    fontWeight: "700",
  },
  liveRoutePreviewPill: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
  },
  liveRoutePreviewTitle: {
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: "700",
  },
  liveRoutePreviewStats: {
    fontSize: 11.5,
    fontWeight: "600",
    marginTop: 2,
  },
  initBottomButtonsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 20 : 14,
    backgroundColor: UNIFORM_MODAL_BG,
    borderTopWidth: 0,
  },
  saveBottomBar: {
    backgroundColor: UNIFORM_MODAL_BG,
    borderTopWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === "ios" ? 20 : 14,
  },
  laterBtnPill: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#1c1c1e",
    borderWidth: 1,
    borderColor: "#2c2c2e",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  laterBtnPillText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#a1a1aa",
  },
  saveBtnPill: {
    flex: 1,
    flexDirection: "row",
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  saveBtnPillDisabled: {
    backgroundColor: "#18181b",
    borderColor: "#27272a",
    opacity: 0.5,
  },
  saveBtnPillText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#ffffff",
  },
  preferredCountBadge: {
    minWidth: 24,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  preferredCountBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  preferredEmptyCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderRadius: CARD_RADIUS.card,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    gap: 8,
  },
  preferredEmptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#ffffff",
  },
  preferredEmptySub: {
    fontSize: 13,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 18,
  },
  prefEmptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 44,
    paddingHorizontal: 24,
    borderRadius: CARD_RADIUS.cardLarge,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginTop: 12,
    gap: 10,
  },
  prefEmptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.25)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  prefEmptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
  prefEmptySub: {
    fontSize: 13,
    color: "#8e8e93",
    textAlign: "center",
    lineHeight: 19,
  },
  prefDaySection: {
    gap: 8,
  },
  prefDayHeader: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: "#8e8e93",
    paddingHorizontal: 4,
  },
  prefDayCard: {
    borderRadius: CARD_RADIUS.card,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: "hidden",
  },
  prefCardRow: {
    borderRadius: CARD_RADIUS.card,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  prefCardRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  prefCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  prefDirPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  prefDirPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  prefLectureSubject: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: "#ffffff",
  },
  prefDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  prefCardBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  prefLectureTimeWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  prefLectureTimeText: {
    flex: 1,
    fontSize: 12,
    color: "#94a3b8",
    fontWeight: "500",
  },
  prefTrainPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(251, 191, 36, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.24)",
  },
  prefTrainTime: {
    fontSize: 13,
    fontWeight: "800",
    color: "#ffffff",
  },
  prefTrainMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: "#cbd5e1",
  },
  activeCarRouteBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
  },
  activeCarRouteBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#cbd5e1",
  },
  carRouteOptionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginTop: 7,
  },
  carRouteOptionIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  carRouteOptionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  carRouteOptionTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#ffffff",
    flexShrink: 1,
  },
  carRouteModeMiniPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  carRouteModeMiniPillText: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  carRouteOptionSub: {
    fontSize: 11.5,
    color: "#9ca3af",
    marginTop: 2,
  },
  carRouteOptionTimeText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#ffffff",
    fontVariant: ["tabular-nums"],
  },
  carRouteOptionDelayText: {
    fontSize: 10.5,
    fontWeight: "700",
    marginTop: 1,
    fontVariant: ["tabular-nums"],
  },
  carSummaryChevronRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  carMapOpenPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  carMapOpenPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  carThreeColStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  carCompactStatValue: {
    fontSize: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  carStatValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
    gap: 5,
  },
  carCompactStatBaseStrike: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#71717a",
    textDecorationLine: "line-through",
    fontVariant: ["tabular-nums"],
  },
  carMapCard: {
    height: 280,
    width: "100%",
    borderRadius: 22,
    backgroundColor: "#141416",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    overflow: "hidden",
  },
  carMapTopOverlay: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
    maxWidth: "88%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(20, 20, 22, 0.86)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  carMapTopOverlayText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#f4f4f5",
  },
  carMapRecenterBtn: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(20, 20, 22, 0.86)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  carMapEndpointPinHome: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#10b981",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  carMapEndpointPinStation: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#3b82f6",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  carMapTimePill: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 10,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  carMapTimePillInactive: {
    backgroundColor: "rgba(24, 24, 27, 0.9)",
    borderColor: "rgba(148, 163, 184, 0.45)",
  },
  carMapTimePillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#ffffff",
    fontVariant: ["tabular-nums"],
  },
  carPickerSectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#71717a",
    letterSpacing: 0.5,
    marginBottom: 4,
    marginLeft: 4,
  },
  carRouteColorBar: {
    width: 4,
    height: 30,
    borderRadius: 2,
    marginRight: 10,
  },
  carRouteRadio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
  carRouteGlassCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  carRouteGlassTopRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  carRouteGlassHeroText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: -0.2,
    fontVariant: ["tabular-nums"],
  },
  carRouteGlassDot: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.35)",
  },
  carRouteGlassRoadName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.88)",
  },
  carRouteGlassMetaText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.58)",
    fontVariant: ["tabular-nums"],
  },
  carRouteGlassStatusText: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 1,
  },
  carRouteCheckCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.22)",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    alignItems: "center",
    justifyContent: "center",
  },
  carMapEmptyBox: {
    flex: 1,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  carMapEmptyText: {
    fontSize: 13,
    color: "#9ca3af",
    textAlign: "center",
  },
  iosSectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 8,
  },
  iosVerifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.28)",
  },
  iosVerifiedPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#34d399",
  },
  iosPlaceSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  iosPlaceInput: {
    flex: 1,
    ...INPUT_TEXT_STYLE,
    paddingVertical: 0,
  },
  iosPlaceSuggestionsBox: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: "#252528",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  iosPlaceSuggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
  },
  iosPlaceSuggestionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.09)",
  },
  iosPlaceSuggestionPin: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  iosPlaceFootnote: {
    marginTop: 8,
    fontSize: 11.5,
    color: "#8e8e93",
    lineHeight: 15,
  },
  iosSearchStationPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  iosSearchStationPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  iosTrainRouteCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  iosTrainRouteSide: {
    flex: 1,
    minWidth: 0,
  },
  iosTrainRouteLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 3,
  },
  iosTrainRouteMicroLabel: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#8e8e93",
    letterSpacing: 0.6,
  },
  iosTrainRouteStationName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#ffffff",
  },
  iosTrainRouteArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iosPresetRowContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingRight: 4,
  },
  iosPresetPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  iosPresetSearchPill: {
    backgroundColor: "transparent",
    borderStyle: "dashed",
  },
  iosPresetPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#d1d5db",
  },
  iosStationGroupLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8e8e93",
    letterSpacing: 0.7,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  iosStationRow: {
    height: ITEM_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    gap: 12,
    position: "relative",
  },
  iosStationRowFirst: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
  },
  iosStationRowLast: {
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderBottomWidth: 1,
  },
  iosStationRowDivider: {
    position: "absolute",
    left: 58,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.09)",
  },
  iosStationIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  iosStationRowBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  iosStationRowName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#f4f4f5",
  },
  iosStationEmptyBox: {
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  iosStationEmptyText: {
    fontSize: 13.5,
    color: "#8e8e93",
    textAlign: "center",
  },
  iosTrainPrefsGroup: {
    marginTop: 14,
    paddingTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.09)",
  },
  iosTrainPrefsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 10,
  },
  iosTrainPrefsRowBlock: {
    paddingVertical: 11,
  },
  iosTrainPrefsRowInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iosTrainPrefsIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  iosTrainPrefsTextCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 4,
  },
  iosTrainPrefsTitle: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#ffffff",
  },
  iosTrainPrefsSub: {
    fontSize: 11.5,
    color: "#8e8e93",
    marginTop: 1.5,
    lineHeight: 15,
  },
  iosTrainPrefsDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.09)",
    marginLeft: 40,
  },
});
