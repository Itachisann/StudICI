export interface RoomAlternativeTrain {
  trainNumber: string;
  cleanNumber: string;
  departureTime: string;
  arrivalTime: string;
  departureStation: string;
  arrivalStation: string;
  isPreferred?: boolean;
}

export interface RoomTrainSnapshot {
  trainNumber: string;
  cleanNumber: string;
  category?: string;
  departureTime: string;
  arrivalTime: string;
  departureStation: string;
  arrivalStation: string;
  isPreferred?: boolean;
  alternativeTrains?: RoomAlternativeTrain[];
}

export interface RoomLectureBlock {
  subject: string;
  startTime: string;
  endTime: string;
  room?: string;
  building?: string;
}

export interface RoomCampusWindow {
  firstStart: string;
  lastEnd: string;
  lectures: RoomLectureBlock[];
}

export interface RoomMemberDayPlan {
  dayIdx: number; // 0=Dom .. 6=Sab
  dateIso: string;
  outbound?: RoomTrainSnapshot | null;
  return?: RoomTrainSnapshot | null;
  campusWindow?: RoomCampusWindow | null;
  updatedAt: number;
}

export interface RoomMemberProfile {
  id: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  departureStationName: string;
  arrivalStationName: string;
  shareSchedule: boolean;
  joinedAt: number;
  updatedAt: number;
  days?: Record<string, RoomMemberDayPlan>;
}

/**
 * Vista aggregata (sintetica, costruita localmente) del profilo dell'utente e dei suoi amici accettati.
 * È la forma dati su cui lavora il motore di matching: `members[code]`.
 */
export interface CommuterRoomDoc {
  code: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  members: Record<string, RoomMemberProfile>;
}

/** Identità pubblica locale dell'utente nel sistema Amici (codice permanente tipo SC-4F7K9Q). */
export interface FriendIdentity {
  code: string;
  displayName: string;
  avatarColor: string;
  joinedAt: number;
}

export interface FriendEntry {
  code: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  since: number;
  /** Se true, questo amico vede anche le mie lezioni/fascia in sede (non solo il treno). */
  shareCampus: boolean;
}

export interface IncomingFriendRequest {
  fromCode: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  createdAt: number;
}

export interface OutgoingFriendRequest {
  toCode: string;
  displayName?: string;
  sentAt: number;
}

export interface FriendsSnapshot {
  identity: FriendIdentity | null;
  friends: FriendEntry[];
  incoming: IncomingFriendRequest[];
  outgoing: OutgoingFriendRequest[];
  /** Vista sintetica per il matching (include me + amici). Null se non c'è un profilo. */
  room: CommuterRoomDoc | null;
}

export interface RoomTrainMatch {
  member: RoomMemberProfile;
  direction: "outbound" | "return";
  trainNumber: string;
  cleanNumber: string;
  myDepartureTime: string;
  myArrivalTime: string;
  myDepartureStation: string;
  myArrivalStation: string;
  memberDepartureTime: string;
  memberArrivalTime: string;
  memberDepartureStation: string;
  memberArrivalStation: string;
  /** Minuti di differenza tra salita compagno e mia salita (>0: compagno sale dopo; <0: compagno è già a bordo; 0: stessa stazione/orario) */
  boardingDiffMinutes: number;
  sameBoardingStation: boolean;
  isMySelectedTrain: boolean;
  isMemberSelectedTrain: boolean;
  isMyPreferredTrain?: boolean;
  isMemberPreferredTrain?: boolean;
  /** True se il treno rientra nei treni certificati di giornata dell'utente (preferenziali XOR standard di giornata) */
  isMyCertifiedTrain?: boolean;
  /** True se l'amico prende effettivamente questo treno come proprio treno certificato di giornata (preferenziali XOR standard) */
  isMemberCertifiedTrain?: boolean;
}

export interface RoomTimeSlot {
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface RoomCampusOverlap {
  member: RoomMemberProfile;
  overlapStart: string;
  overlapEnd: string;
  overlapMinutes: number;
  memberFirstStart: string;
  memberLastEnd: string;
  commonFreeSlots: RoomTimeSlot[];
}

export interface RoomDayMatchesSummary {
  dayIdx: number;
  exactOutboundMatches: RoomTrainMatch[];
  exactReturnMatches: RoomTrainMatch[];
  alternativeOutboundMatches: RoomTrainMatch[];
  alternativeReturnMatches: RoomTrainMatch[];
  /** Mappa cleanTrainNumber -> compagni che hanno quel treno come principale nella direzione selezionata */
  sliderPrimaryMatchesByTrain: Record<string, RoomMemberProfile[]>;
  /** Mappa cleanTrainNumber -> compagni che hanno quel treno tra gli alternativi nella direzione selezionata */
  sliderAltMatchesByTrain: Record<string, RoomMemberProfile[]>;
  campusOverlaps: RoomCampusOverlap[];
}
