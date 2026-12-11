import { requireOptionalNativeModule } from 'expo-modules-core';

export interface StructuredLocationEntry {
  eventId: string;
  title: string;
  latitude: number;
  longitude: number;
}

export interface FreshEventCalendar {
  id: string;
  title: string;
  allowsModifications: boolean;
  color?: string;
  source?: {
    id?: string;
    name?: string;
    type?: string;
  };
}

export interface StrikeReminderInput {
  existingId?: string;
  calendarId: string;
  title: string;
  notes?: string;
  url?: string;
  dueDateMs: number;
  timeZoneId?: string;
  priority: number;
  alarmRelativeOffsetsMinutes?: number[];
}

export interface NativeStrikeReminder {
  id: string;
  calendarId: string;
  title: string;
  notes: string;
  url: string;
  completed: boolean;
  priority: number;
  dueDateMs: number;
  alarmOffsetsMinutes: number[];
}

export interface DrivingTrafficETAResult {
  expectedTravelTimeSeconds: number;
  distanceMeters: number;
  isLive: boolean;
}

export interface NativeRouteWaypoint {
  latitude: number;
  longitude: number;
}

export interface NativeDiscoveredCarRoute {
  id: string;
  name: string;
  roadsDetail: string;
  distanceMeters: number;
  baseTravelTimeSeconds: number;
  waypoints: NativeRouteWaypoint[];
  polylineCoords?: NativeRouteWaypoint[];
  returnDistanceMeters?: number;
  returnBaseTravelTimeSeconds?: number;
  returnWaypoints?: NativeRouteWaypoint[];
}

export interface NativeSavedRouteEvalInput {
  id: string;
  name?: string;
  distanceMeters: number;
  waypoints: NativeRouteWaypoint[];
}

export interface NativeEvaluatedRouteTraffic {
  id: string;
  expectedTravelTimeSeconds: number;
  matchedDistanceMeters: number;
  usedWaypointsFallback: boolean;
}

export interface StudICIAlarmsNativeModule {
  isAlarmKitSupported(): Promise<boolean>;
  requestAuthorization(): Promise<boolean>;
  cancelAllAlarms(): Promise<{ success: boolean; cancelledCount: number }>;
  scheduleWeeklyAlarm(
    weekday: number,
    hour: number,
    minute: number,
    title: string,
    subtitle: string,
    tintColorHex: string
  ): Promise<{ id: string; engine: 'alarmkit' | 'usernotifications' }>;
  attachStructuredLocations?(entries: StructuredLocationEntry[]): Promise<number>;
  getFreshEventCalendars?(): Promise<FreshEventCalendar[]>;
  updateEventCalendarMetadata?(
    calendarId: string,
    title: string | null,
    colorHex: string | null
  ): Promise<boolean>;
  getStrikeReminders?(): Promise<NativeStrikeReminder[]>;
  upsertStrikeReminder?(input: StrikeReminderInput): Promise<string | null>;
  deleteStrikeReminder?(reminderId: string): Promise<boolean>;
  getDrivingTrafficETA?(
    originLat: number,
    originLon: number,
    destLat: number,
    destLon: number,
    departureDateMs?: number | null
  ): Promise<DrivingTrafficETAResult | null>;
  discoverBaseDrivingRoutes?(
    originLat: number,
    originLon: number,
    destLat: number,
    destLon: number,
    nightDepartureDateMs: number
  ): Promise<NativeDiscoveredCarRoute[]>;
  evaluateSavedRoutesTraffic?(
    originLat: number,
    originLon: number,
    destLat: number,
    destLon: number,
    routes: NativeSavedRouteEvalInput[],
    departureDateMs?: number | null
  ): Promise<NativeEvaluatedRouteTraffic[]>;
  /**
   * Presenta il calendario mensile nativo iOS 16+ (UICalendarView) consentendo di selezionare
   * esclusivamente i giorni della settimana in `allowedWeekdays` (0 = Lun .. 6 = Dom);
   * iOS opacizza e disabilita automaticamente tutti gli altri giorni.
   */
  presentCalendarDatePicker?(
    selectedDateMs: number,
    allowedWeekdays: number[],
    accentColorHex: string,
    title?: string | null,
    anchorX?: number | null,
    anchorY?: number | null,
    anchorWidth?: number | null,
    anchorHeight?: number | null
  ): Promise<string | null>;
}

export const StudICIAlarms =
  requireOptionalNativeModule<StudICIAlarmsNativeModule>('StudICIAlarms');
