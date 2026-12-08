import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar/legacy';
import { Platform } from 'react-native';

import { ensureManagedStrikeCalendar } from './appleCalendar';

export const NOTES_STORAGE_KEY = 'studici_app_notes_v1';
export const NOTES_TOMBSTONES_KEY = 'studici_app_notes_tombstones_v1';
export const NOTES_MODIFIED_KEY = 'studici_app_notes_modified_at_v1';

export type NoteTargetType = 'lesson' | 'day';

export interface AppNote {
  id: string;
  targetType: NoteTargetType;
  title?: string;
  content: string;
  lessonSubject?: string;
  lessonTime?: string;
  lessonRoom?: string;
  lessonTeacher?: string;
  dayIndex?: number; // 0 = Lun .. 6 = Dom
  dayName?: string; // Es. "Venerdì"
  dateStr?: string; // YYYY-MM-DD
  isCompleted?: boolean;
  createdAt: string;
  updatedAt: string;
  reminderEnabled: boolean;
  reminderDate?: string; // ISO String principale (primo avviso, retrocompatibilità)
  reminderDates?: string[]; // Tutte le date ISO degli avvisi (multi-avviso)
  reminderTargetDateStr?: string; // YYYY-MM-DD del giorno evento su calendario Avvisi
  reminderPreset?: string; // legacy/principale
  reminderPresets?: string[]; // multi-avviso: es. ['0d', '1d'] o ['15m', '1h']
  notificationId?: string;
  calendarEventId?: string; // ID evento nel calendario nativo "StudICI - Avvisi"
  appleReminderId?: string; // Legacy: vecchio ID promemoria Apple
}

const notesListeners = new Set<() => void>();
let notesMemoryCache: AppNote[] | null = null;

export function clearNotesMemoryCache(): void {
  notesMemoryCache = null;
}

export function getCachedNotes(): AppNote[] | null {
  return notesMemoryCache;
}

function sortNotesDesc(list: AppNote[]): AppNote[] {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function subscribeToNotesChanges(cb: () => void): () => void {
  notesListeners.add(cb);
  return () => {
    notesListeners.delete(cb);
  };
}

function notifyNotesChanged(): void {
  for (const cb of notesListeners) {
    try {
      cb();
    } catch (e) {
      console.warn('Errore listener note:', e);
    }
  }
}

export function generateNoteId(): string {
  return 'note_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
}

export async function requestAppleRemindersPermissions(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return false;
    const { status } = await Calendar.getRemindersPermissionsAsync();
    if (status === 'granted') return true;
    const req = await Calendar.requestRemindersPermissionsAsync();
    return req.status === 'granted';
  } catch (err) {
    console.warn('Errore permessi Apple Reminders:', err);
    return false;
  }
}

export async function scheduleAppleReminder(note: AppNote): Promise<string | undefined> {
  if (Platform.OS !== 'ios') return undefined;
  if (!note.reminderEnabled || !note.reminderDate) return undefined;

  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return undefined;

    const granted = await requestAppleRemindersPermissions();
    if (!granted) return undefined;

    const dueDate = new Date(note.reminderDate);
    if (isNaN(dueDate.getTime()) || dueDate.getTime() <= Date.now() - 60 * 1000) {
      return undefined;
    }

    // Inserimento nell'elenco di default di Apple Promemoria
    let targetCalId: string | null = null;
    try {
      const reminderCalendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER);
      if (reminderCalendars && reminderCalendars.length > 0) {
        const primary = reminderCalendars.find((c) => c.isPrimary);
        if (primary) {
          targetCalId = primary.id;
        } else {
          const defaultList = reminderCalendars.find(
            (c) =>
              c.title === 'Promemoria' ||
              c.name === 'Promemoria' ||
              c.title === 'Reminders' ||
              c.name === 'Reminders'
          );
          if (defaultList) {
            targetCalId = defaultList.id;
          }
        }
      }
    } catch {}

    const title = note.title?.trim()
      ? note.title.trim()
      : note.targetType === 'lesson'
      ? `Lezione: ${note.lessonSubject || 'Lezione'}`
      : 'Promemoria StudICI';

    let notesText = note.content || '';
    if (note.targetType === 'lesson') {
      const meta: string[] = [];
      if (note.lessonSubject) meta.push(note.lessonSubject);
      if (note.lessonTime) meta.push(note.lessonTime);
      if (note.lessonRoom) {
        meta.push(note.lessonRoom.toLowerCase().startsWith('aula') ? note.lessonRoom : `Aula ${note.lessonRoom}`);
      }
      notesText = `${meta.join(' • ')}${note.content ? `\n\n${note.content}` : ''}`;
    }

    // Se esiste già un promemoria nativo per questa nota, rimuovilo prima per evitare duplicati
    if (note.appleReminderId) {
      try {
        await Calendar.deleteReminderAsync(note.appleReminderId);
      } catch {}
    }

    const reminderId = await Calendar.createReminderAsync(targetCalId, {
      title,
      notes: notesText,
      startDate: dueDate,
      dueDate,
      alarms: [
        {
          absoluteDate: dueDate.toISOString(),
        },
      ],
      completed: Boolean(note.isCompleted),
    });

    return reminderId;
  } catch (err) {
    console.warn('Errore programmazione Apple Reminder:', err);
    return undefined;
  }
}

export async function deleteNoteCalendarEvent(calendarEventId?: string): Promise<void> {
  if (!calendarEventId) return;
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return;
    await Calendar.deleteEventAsync(calendarEventId, { futureEvents: false });
  } catch {}
}

export async function getNoteCalendarEventStatus(
  calendarEventId?: string
): Promise<{ exists: boolean }> {
  if (!calendarEventId) return { exists: false };
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return { exists: false };
    const perms = await Calendar.getCalendarPermissionsAsync();
    if (perms.status !== 'granted') return { exists: true };
    const ev = await Calendar.getEventAsync(calendarEventId);
    return { exists: Boolean(ev) };
  } catch {
    return { exists: false };
  }
}

export async function scheduleNoteCalendarEvent(
  note: AppNote
): Promise<string | undefined> {
  if (!note.reminderEnabled || !note.reminderDate) return undefined;

  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return undefined;

    let granted =
      (await Calendar.getCalendarPermissionsAsync()).status === 'granted';
    if (!granted) {
      const req = await Calendar.requestCalendarPermissionsAsync();
      granted = req.status === 'granted';
    }
    if (!granted) return undefined;

    const rawIsos =
      Array.isArray(note.reminderDates) && note.reminderDates.length > 0
        ? note.reminderDates
        : note.reminderDate
        ? [note.reminderDate]
        : [];
    const validAlertDates = rawIsos
      .map((iso) => new Date(iso))
      .filter((d) => !isNaN(d.getTime()) && d.getTime() > Date.now() - 60 * 1000)
      .sort((a, b) => a.getTime() - b.getTime());

    if (validAlertDates.length === 0) {
      return undefined;
    }
    const alertDate = validAlertDates[0];

    const { targetCalendarId } = await ensureManagedStrikeCalendar();
    if (!targetCalendarId) return undefined;

    // Rimuovi eventuale evento precedente o vecchio Apple Reminder legacy
    if (note.calendarEventId) {
      await deleteNoteCalendarEvent(note.calendarEventId);
    }
    if (note.appleReminderId) {
      await deleteAppleReminder(note.appleReminderId);
    }

    const title = note.title?.trim()
      ? note.title.trim()
      : note.targetType === 'lesson'
      ? `Lezione: ${note.lessonSubject || 'Lezione'}`
      : 'Nota StudICI';

    let notesText = note.content || '';
    if (note.targetType === 'lesson') {
      const meta: string[] = [];
      if (note.lessonSubject) meta.push(note.lessonSubject);
      if (note.lessonTime) meta.push(note.lessonTime);
      if (note.lessonRoom) {
        meta.push(
          note.lessonRoom.toLowerCase().startsWith('aula')
            ? note.lessonRoom
            : `Aula ${note.lessonRoom}`
        );
      }
      notesText = `${meta.join(' • ')}${note.content ? `\n\n${note.content}` : ''}`;
    }

    const tz =
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome';
    const anchorStr = note.reminderTargetDateStr || note.dateStr;

    if (note.targetType === 'day') {
      const [y, m, d] = anchorStr
        ? anchorStr.split('-').map(Number)
        : [alertDate.getFullYear(), alertDate.getMonth() + 1, alertDate.getDate()];
      const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0);
      const endOfDay = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
      const uniqueOffsets = Array.from(
        new Set(
          validAlertDates.map((dt) =>
            Math.round((dt.getTime() - startOfDay.getTime()) / 60_000)
          )
        )
      ).sort((a, b) => a - b);

      const eventId = await Calendar.createEventAsync(targetCalendarId, {
        title,
        notes: notesText,
        startDate: startOfDay,
        endDate: endOfDay,
        allDay: true,
        timeZone: tz,
        alarms: uniqueOffsets.map((relativeOffset) => ({ relativeOffset })),
      });
      return eventId;
    }

    // Nota associata a una lezione: evento orario ancorato alla lezione con avviso anticipato
    const [y, m, d] = anchorStr
      ? anchorStr.split('-').map(Number)
      : [alertDate.getFullYear(), alertDate.getMonth() + 1, alertDate.getDate()];

    let lessonStart = new Date(alertDate.getTime());
    let lessonEnd = new Date(alertDate.getTime() + 60 * 60 * 1000);
    if (note.lessonTime) {
      const parts = note.lessonTime.split('-').map((s) => s.trim());
      const startMatch = (parts[0] || '').match(/(\d{1,2}):(\d{2})/);
      if (startMatch) {
        lessonStart = new Date(
          y,
          m - 1,
          d,
          parseInt(startMatch[1], 10),
          parseInt(startMatch[2], 10),
          0,
          0
        );
        const endMatch = (parts[1] || '').match(/(\d{1,2}):(\d{2})/);
        if (endMatch) {
          lessonEnd = new Date(
            y,
            m - 1,
            d,
            parseInt(endMatch[1], 10),
            parseInt(endMatch[2], 10),
            0,
            0
          );
          if (lessonEnd.getTime() <= lessonStart.getTime()) {
            lessonEnd = new Date(lessonStart.getTime() + 60 * 60 * 1000);
          }
        } else {
          lessonEnd = new Date(lessonStart.getTime() + 60 * 60 * 1000);
        }
      }
    }

    const alarms: Calendar.Alarm[] = [];
    const seenAlarmKeys = new Set<string>();
    for (const dt of validAlertDates) {
      const relMin = Math.round((dt.getTime() - lessonStart.getTime()) / 60_000);
      if (relMin <= 0) {
        const key = `rel_${relMin}`;
        if (!seenAlarmKeys.has(key)) {
          seenAlarmKeys.add(key);
          alarms.push({ relativeOffset: relMin });
        }
      } else {
        const iso = dt.toISOString();
        const key = `abs_${iso}`;
        if (!seenAlarmKeys.has(key)) {
          seenAlarmKeys.add(key);
          alarms.push({ absoluteDate: iso });
        }
      }
    }

    const eventId = await Calendar.createEventAsync(targetCalendarId, {
      title,
      notes: notesText,
      location: note.lessonRoom || undefined,
      startDate: lessonStart,
      endDate: lessonEnd,
      allDay: false,
      timeZone: tz,
      alarms,
    });
    return eventId;
  } catch (err) {
    console.warn('Errore programmazione evento calendario Avvisi per nota:', err);
    return undefined;
  }
}

export async function deleteAppleReminder(appleReminderId?: string): Promise<void> {
  if (Platform.OS !== 'ios' || !appleReminderId) return;
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return;
    await Calendar.deleteReminderAsync(appleReminderId);
  } catch (err) {
    console.warn('Errore cancellazione Apple Reminder:', err);
  }
}

/**
 * Verifica se un Apple Reminder associato esiste ancora sul dispositivo.
 * Restituisce l'oggetto Reminder se valido, altrimenti null se eliminato o inaccessibile.
 */
export async function getAppleReminderStatus(
  appleReminderId: string
): Promise<{ exists: boolean; completed: boolean }> {
  if (Platform.OS !== 'ios' || !appleReminderId) {
    return { exists: false, completed: false };
  }
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return { exists: false, completed: false };
    const granted = await requestAppleRemindersPermissions();
    if (!granted) return { exists: false, completed: false };

    const reminder = await Calendar.getReminderAsync(appleReminderId);
    if (!reminder) {
      return { exists: false, completed: false };
    }
    return { exists: true, completed: Boolean(reminder.completed) };
  } catch {
    return { exists: false, completed: false };
  }
}

/**
 * Sincronizzazione bidirezionale note ↔ Apple Reminders:
 * - Se un promemoria è stato eliminato dall'app nativa Apple Promemoria, disattiva il promemoria nella nota.
 * - Se è stato segnato come completato dall'app nativa, aggiorna lo stato di completamento in StudICI.
 */
export async function syncAppleRemindersWithNotes(): Promise<AppNote[]> {
  if (Platform.OS !== 'ios') return getNotes();
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (!isAvailable) return getNotes();
    const granted = await requestAppleRemindersPermissions();
    if (!granted) return getNotes();

    const allNotes = (await getNotes()).map((n) => ({ ...n }));
    let hasChanges = false;

    const notesWithAppleIds = allNotes.filter((n) => Boolean(n.appleReminderId));
    if (notesWithAppleIds.length > 0) {
      await Promise.all(
        notesWithAppleIds.map(async (note) => {
          try {
            const reminder = await Calendar.getReminderAsync(note.appleReminderId!);
            if (!reminder) {
              note.reminderEnabled = false;
              note.reminderDate = undefined;
              note.appleReminderId = undefined;
              hasChanges = true;
            } else if (Boolean(reminder.completed) !== Boolean(note.isCompleted)) {
              note.isCompleted = Boolean(reminder.completed);
              hasChanges = true;
            }
          } catch {
            // L'ID del promemoria non esiste più in Apple Reminders (eliminato dall'utente)
            note.reminderEnabled = false;
            note.reminderDate = undefined;
            note.appleReminderId = undefined;
            hasChanges = true;
          }
        })
      );
    }

    if (hasChanges) {
      notesMemoryCache = sortNotesDesc(allNotes);
      await Promise.all([
        AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(allNotes)),
        AsyncStorage.setItem(NOTES_MODIFIED_KEY, String(Date.now())),
      ]);
      notifyNotesChanged();
    }

    return allNotes;
  } catch (err) {
    console.warn('Errore syncAppleRemindersWithNotes:', err);
    return getNotes();
  }
}

export async function getNotes(): Promise<AppNote[]> {
  if (notesMemoryCache !== null) {
    return notesMemoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) {
      notesMemoryCache = [];
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      notesMemoryCache = [];
      return [];
    }
    notesMemoryCache = sortNotesDesc(parsed);
    return notesMemoryCache;
  } catch (err) {
    console.warn('Errore caricamento note:', err);
    return [];
  }
}

export async function getNotesTombstones(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(NOTES_TOMBSTONES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function setNotesTombstones(
  tombstones: Record<string, number>
): Promise<void> {
  try {
    await AsyncStorage.setItem(NOTES_TOMBSTONES_KEY, JSON.stringify(tombstones));
  } catch {}
}

export async function getNotesModifiedAt(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(NOTES_MODIFIED_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function setAllNotes(
  notes: AppNote[],
  tombstones?: Record<string, number>,
  modifiedAt?: number,
  silent: boolean = false
): Promise<void> {
  const now = modifiedAt || Date.now();
  notesMemoryCache = sortNotesDesc(notes);
  const ops: Promise<void>[] = [
    AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes)),
    AsyncStorage.setItem(NOTES_MODIFIED_KEY, String(now)),
  ];
  if (tombstones) {
    ops.push(AsyncStorage.setItem(NOTES_TOMBSTONES_KEY, JSON.stringify(tombstones)));
  }
  await Promise.all(ops);
  if (!silent) {
    notifyNotesChanged();
  }
}

const DAYS_LIST = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export async function saveNote(
  noteData: Omit<AppNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<AppNote> {
  const allNotes = [...(await getNotes())];
  const nowIso = new Date().toISOString();

  let computedDayIndex = noteData.dayIndex;
  const dateStr = noteData.dateStr || nowIso.split('T')[0];
  if (typeof computedDayIndex !== 'number' && dateStr) {
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      computedDayIndex = (dt.getDay() + 6) % 7;
    } catch {}
  }
  const dayName = noteData.dayName || (typeof computedDayIndex === 'number' && DAYS_LIST[computedDayIndex] ? DAYS_LIST[computedDayIndex] : undefined);

  const enrichedData = {
    ...noteData,
    dayIndex: computedDayIndex,
    dayName,
    dateStr,
  };

  let finalNote: AppNote;
  if (noteData.id) {
    const existingIndex = allNotes.findIndex((n) => n.id === noteData.id);
    if (existingIndex >= 0) {
      const existing = allNotes[existingIndex];
      // Se c'era un evento calendario o vecchio promemoria Apple e qualcosa è cambiato, rimuovilo prima
      if (
        existing.calendarEventId &&
        (!noteData.reminderEnabled ||
          existing.reminderDate !== noteData.reminderDate ||
          JSON.stringify(existing.reminderDates || []) !==
            JSON.stringify(noteData.reminderDates || []) ||
          existing.reminderTargetDateStr !== noteData.reminderTargetDateStr ||
          existing.title !== noteData.title ||
          existing.content !== noteData.content)
      ) {
        await deleteNoteCalendarEvent(existing.calendarEventId);
      }
      if (existing.appleReminderId) {
        await deleteAppleReminder(existing.appleReminderId);
      }
      finalNote = {
        ...existing,
        ...enrichedData,
        id: existing.id,
        updatedAt: nowIso,
        appleReminderId: undefined,
      };
      // Programma evento nel calendario "StudICI - Avvisi" se attivo
      if (finalNote.reminderEnabled && finalNote.reminderDate) {
        finalNote.calendarEventId = await scheduleNoteCalendarEvent(finalNote);
      } else {
        finalNote.calendarEventId = undefined;
      }
      allNotes[existingIndex] = finalNote;
    } else {
      finalNote = {
        ...enrichedData,
        id: noteData.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (finalNote.reminderEnabled && finalNote.reminderDate) {
        finalNote.calendarEventId = await scheduleNoteCalendarEvent(finalNote);
      }
      allNotes.unshift(finalNote);
    }
  } else {
    finalNote = {
      ...enrichedData,
      id: generateNoteId(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (finalNote.reminderEnabled && finalNote.reminderDate) {
      finalNote.calendarEventId = await scheduleNoteCalendarEvent(finalNote);
    }
    allNotes.unshift(finalNote);
  }

  notesMemoryCache = sortNotesDesc(allNotes);
  await Promise.all([
    AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(allNotes)),
    AsyncStorage.setItem(NOTES_MODIFIED_KEY, String(Date.now())),
  ]);
  notifyNotesChanged();
  return finalNote;
}

export async function deleteNote(noteId: string): Promise<boolean> {
  try {
    const allNotes = await getNotes();
    const target = allNotes.find((n) => n.id === noteId);
    if (target?.calendarEventId) {
      await deleteNoteCalendarEvent(target.calendarEventId);
    }
    if (target?.appleReminderId) {
      await deleteAppleReminder(target.appleReminderId);
    }
    const filtered = allNotes.filter((n) => n.id !== noteId);
    const tombstones = await getNotesTombstones();
    const now = Date.now();
    tombstones[noteId] = now;

    notesMemoryCache = sortNotesDesc(filtered);
    await Promise.all([
      AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(filtered)),
      AsyncStorage.setItem(NOTES_TOMBSTONES_KEY, JSON.stringify(tombstones)),
      AsyncStorage.setItem(NOTES_MODIFIED_KEY, String(now)),
    ]);
    notifyNotesChanged();
    return true;
  } catch (err) {
    console.warn('Errore eliminazione nota:', err);
    return false;
  }
}

export async function toggleNoteCompleted(noteId: string): Promise<boolean> {
  try {
    const allNotes = (await getNotes()).map((n) => ({ ...n }));
    const index = allNotes.findIndex((n) => n.id === noteId);
    if (index === -1) return false;
    allNotes[index].isCompleted = !allNotes[index].isCompleted;
    allNotes[index].updatedAt = new Date().toISOString();
    const target = allNotes[index];

    if (target.isCompleted) {
      if (target.calendarEventId) {
        await deleteNoteCalendarEvent(target.calendarEventId);
        target.calendarEventId = undefined;
      }
    } else if (target.reminderEnabled && target.reminderDate) {
      const dt = new Date(target.reminderDate);
      if (!isNaN(dt.getTime()) && dt.getTime() > Date.now()) {
        target.calendarEventId = await scheduleNoteCalendarEvent(target);
      }
    }

    if (Platform.OS === 'ios' && target.appleReminderId) {
      try {
        await Calendar.updateReminderAsync(target.appleReminderId, {
          completed: target.isCompleted,
          completionDate: target.isCompleted ? new Date() : undefined,
        });
      } catch (calErr) {
        console.warn('Errore aggiornamento completamento Apple Reminder:', calErr);
      }
    }

    notesMemoryCache = sortNotesDesc(allNotes);
    await Promise.all([
      AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(allNotes)),
      AsyncStorage.setItem(NOTES_MODIFIED_KEY, String(Date.now())),
    ]);
    notifyNotesChanged();
    return true;
  } catch (err) {
    console.warn('Errore toggle completamento nota:', err);
    return false;
  }
}

export function filterNotesForLesson(
  notes: AppNote[],
  subject: string,
  startTime?: string,
  dateStr?: string,
  dayIndex?: number
): AppNote[] {
  const normSubject = subject.trim().toLowerCase();
  return notes.filter((n) => {
    if (n.targetType !== 'lesson') return false;
    if (!n.lessonSubject) return false;
    const matchSubj = n.lessonSubject.trim().toLowerCase() === normSubject;
    if (!matchSubj) return false;

    // Se entrambi hanno il dayIndex specificato e sono diversi, non corrisponde
    if (typeof n.dayIndex === 'number' && typeof dayIndex === 'number' && n.dayIndex !== dayIndex) {
      return false;
    }

    // Se entrambi hanno dateStr specificato e sono diversi, non corrisponde
    if (n.dateStr && dateStr && n.dateStr !== dateStr) {
      return false;
    }

    // Se c'è filtro su orario e la nota specifica un orario
    if (startTime && n.lessonTime) {
      const cleanStart = startTime.trim();
      if (!n.lessonTime.includes(cleanStart)) {
        return false;
      }
    }

    return true;
  });
}

export function filterNotesForDay(
  notes: AppNote[],
  dayIndex: number,
  dateStr?: string
): AppNote[] {
  return notes.filter((n) => {
    if (n.targetType === 'day') {
      if (n.dateStr && dateStr && n.dateStr === dateStr) return true;
      if (typeof n.dayIndex === 'number' && n.dayIndex === dayIndex) return true;
    }
    return false;
  });
}
