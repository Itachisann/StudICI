import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeSheetModal } from './NativeSheetModal';
import { NoteEditModal } from './NoteEditModal';
import { SwipeActionsRow } from './SwipeActionsRow';
import { NoteItemContextMenu } from './NoteItemContextMenu';
import { NativeActionButton } from './NativeActionButton';
import { useTheme } from '../context/ThemeContext';
import { CARD_RADIUS, UNIFORM_MODAL_BG, UNIFORM_MODAL_CARD_BG, UNIFORM_MODAL_CARD_BORDER } from '../constants/theme';
import { INPUT_PLACEHOLDER_COLOR, INPUT_TEXT_STYLE } from '../constants/inputField';
import {
  AppNote,
  deleteNote,
  getNotes,
  subscribeToNotesChanges,
  syncAppleRemindersWithNotes,
  toggleNoteCompleted,
} from '../utils/notesStorage';

export interface NotesRegistryModalProps {
  visible: boolean;
  onClose: () => void;
  theme?: {
    primary: string;
    accent: string;
    cardTint: string;
    border: string;
    subtle: string;
    bg?: string;
  };
}

type FilterTab = 'all' | 'lessons' | 'days';

const DAYS_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

const formatShortDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  try {
    const [, m, d] = dateStr.split('-').map(Number);
    const months = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
    return `${d} ${months[m - 1]}`;
  } catch {
    return dateStr;
  }
};

const formatDayTitle = (dayIndex?: number, dateStr?: string): string => {
  if (dateStr) {
    try {
      const [, m, d] = dateStr.split('-').map(Number);
      const months = [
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
      const dayName = typeof dayIndex === 'number' && DAYS_NAMES[dayIndex] ? DAYS_NAMES[dayIndex] : '';
      return `${dayName ? `${dayName} ` : ''}${d} ${months[m - 1]}`;
    } catch {}
  }
  return typeof dayIndex === 'number' ? DAYS_NAMES[dayIndex] : 'Giorno';
};

const getNoteDayIndex = (note: AppNote): number => {
  if (typeof note.dayIndex === 'number' && note.dayIndex >= 0 && note.dayIndex < 7) {
    return note.dayIndex;
  }
  if (note.dateStr) {
    try {
      const [y, m, d] = note.dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return (dt.getDay() + 6) % 7;
    } catch {}
  }
  return 0;
};

interface DayLessonGroup {
  key: string;
  subject: string;
  time?: string;
  room?: string;
  notes: AppNote[];
}

interface DayGroup {
  dayIndex: number;
  dayName: string;
  dateStr?: string;
  totalNotesCount: number;
  lessonGroups: DayLessonGroup[];
  dayNotes: AppNote[];
}

const NotesRegistryModalContent: React.FC<NotesRegistryModalProps> = ({
  visible,
  onClose,
  theme,
}) => {
  const { theme: ctxTheme } = useTheme();
  const activeTheme = theme || ctxTheme;
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.max(260, screenWidth - 32);
  const groupedCardWidth = Math.max(240, screenWidth - 52);

  const [notes, setNotes] = useState<AppNote[]>([]);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [nowTs] = useState(() => Date.now());

  // Modal di modifica / creazione
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedNoteToEdit, setSelectedNoteToEdit] = useState<AppNote | null>(null);

  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    syncAppleRemindersWithNotes().then((list) => {
      if (isMounted) setNotes(list);
    });
    const unsub = subscribeToNotesChanges(() => {
      getNotes().then((list) => {
        if (isMounted) setNotes(list);
      });
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [visible]);

  const handleDelete = (note: AppNote) => {
    Alert.alert(
      'Elimina nota',
      'Vuoi davvero eliminare questa nota e l\'eventuale promemoria associato?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: async () => {
            await deleteNote(note.id);
          },
        },
      ]
    );
  };

  const handleDeleteDirectly = async (noteId: string) => {
    await deleteNote(noteId);
  };

  const handleToggleComplete = async (noteId: string) => {
    await toggleNoteCompleted(noteId);
  };

  const handleOpenNewNote = () => {
    setSelectedNoteToEdit(null);
    setEditModalVisible(true);
  };

  const handleOpenEditNote = (note: AppNote) => {
    setSelectedNoteToEdit(note);
    setEditModalVisible(true);
  };

  // Filtraggio memoizzato
  const filteredNotes = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return notes.filter((n) => {
      if (activeTab === 'lessons' && n.targetType !== 'lesson') return false;
      if (activeTab === 'days' && n.targetType !== 'day') return false;

      if (q) {
        const matchTitle = (n.title || '').toLowerCase().includes(q);
        const matchContent = n.content.toLowerCase().includes(q);
        const matchSubject = (n.lessonSubject || '').toLowerCase().includes(q);
        const matchRoom = (n.lessonRoom || '').toLowerCase().includes(q);
        return matchTitle || matchContent || matchSubject || matchRoom;
      }
      return true;
    });
  }, [notes, activeTab, searchQuery]);

  const { totalNotes, activeReminders, completedNotes } = useMemo(() => {
    let rem = 0;
    let comp = 0;
    for (const n of notes) {
      if (n.reminderEnabled) rem++;
      if (n.isCompleted) comp++;
    }
    return { totalNotes: notes.length, activeReminders: rem, completedNotes: comp };
  }, [notes]);

  const groupedDays = useMemo<DayGroup[]>(() => {
    const map = new Map<number, {
      dayIndex: number;
      dayName: string;
      dateStr?: string;
      notes: AppNote[];
    }>();

    for (const note of filteredNotes) {
      const dIdx = getNoteDayIndex(note);
      if (!map.has(dIdx)) {
        map.set(dIdx, {
          dayIndex: dIdx,
          dayName: DAYS_NAMES[dIdx] || 'Altro',
          dateStr: note.dateStr,
          notes: [],
        });
      }
      const entry = map.get(dIdx)!;
      if (!entry.dateStr && note.dateStr) {
        entry.dateStr = note.dateStr;
      }
      entry.notes.push(note);
    }

    const sortedDays = Array.from(map.values()).sort((a, b) => a.dayIndex - b.dayIndex);

    return sortedDays.map((day) => {
      const lessonGroupsMap = new Map<string, DayLessonGroup>();
      const dayNotes: AppNote[] = [];

      for (const note of day.notes) {
        if (note.targetType === 'lesson' && note.lessonSubject) {
          const key = `${note.lessonSubject.trim().toLowerCase()}:::${(note.lessonTime || '').trim()}`;
          if (!lessonGroupsMap.has(key)) {
            lessonGroupsMap.set(key, {
              key,
              subject: note.lessonSubject.trim(),
              time: note.lessonTime?.trim(),
              room: note.lessonRoom?.trim(),
              notes: [],
            });
          }
          lessonGroupsMap.get(key)!.notes.push(note);
        } else {
          dayNotes.push(note);
        }
      }

      return {
        dayIndex: day.dayIndex,
        dayName: day.dayName,
        dateStr: day.dateStr,
        totalNotesCount: day.notes.length,
        lessonGroups: Array.from(lessonGroupsMap.values()),
        dayNotes,
      };
    });
  }, [filteredNotes]);

  const formatReminder = (item: AppNote) => {
    if (!item.reminderEnabled || !item.reminderDate) return null;
    try {
      const d = new Date(item.reminderDate);
      const isPast = d.getTime() <= nowTs;
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const dayNum = d.getDate();
      const monthShort = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'][d.getMonth()];
      return {
        text: `${dayNum} ${monthShort} • ${timeStr}`,
        isPast,
      };
    } catch {
      return null;
    }
  };

  const renderSingleNoteCard = (item: AppNote) => {
    const isLesson = item.targetType === 'lesson';
    const reminderInfo = formatReminder(item);

    return (
      <SwipeActionsRow
        key={item.id}
        marginBottom={10}
        borderRadius={CARD_RADIUS.cardLarge}
        style={{ width: cardWidth }}
        resetSignal={`${visible ? 1 : 0}_${activeTab}`}
        autoCloseDelayMs={4000}
        onPressComplete={() => handleToggleComplete(item.id)}
        isCompleted={item.isCompleted}
        onPressEdit={() => handleOpenEditNote(item)}
        onPressDelete={() => handleDeleteDirectly(item.id)}
      >
        <NoteItemContextMenu
          title={item.title || (isLesson ? item.lessonSubject || 'Lezione' : 'Giorno')}
          onEdit={() => handleOpenEditNote(item)}
          onDelete={() => handleDelete(item)}
          onToggleComplete={() => handleToggleComplete(item.id)}
          isCompleted={item.isCompleted}
          cornerRadius={CARD_RADIUS.cardLarge}
          style={{ width: cardWidth }}
        >
          <View
            style={[
              styles.noteCard,
              { width: cardWidth },
              item.isCompleted && styles.noteCardCompleted,
            ]}
          >
            {/* Intestazione target della nota */}
            <View style={styles.cardHeaderRow}>
              <View style={styles.targetBadgeRow}>
                <View
                  style={[
                    styles.targetIconCircle,
                    { backgroundColor: activeTheme.subtle },
                  ]}
                >
                  <Ionicons
                    name={isLesson ? 'book' : 'calendar'}
                    size={13}
                    color={activeTheme.accent}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.targetTitle} numberOfLines={1}>
                    {isLesson
                      ? item.lessonSubject || 'Lezione'
                      : formatDayTitle(item.dayIndex, item.dateStr)}
                  </Text>
                  {(item.lessonTime || item.lessonRoom || item.dateStr) && (
                    <Text style={styles.targetSub} numberOfLines={1}>
                      {isLesson
                        ? `${item.lessonTime ? `${item.lessonTime} • ` : ''}${item.lessonRoom ? (item.lessonRoom.toLowerCase().startsWith('aula') ? item.lessonRoom : `Aula ${item.lessonRoom}`) : ''}`
                        : 'Tutto il giorno'}
                    </Text>
                  )}
                </View>
              </View>

              {/* Azione rapida Modifica */}
              <View style={styles.cardActionsRow}>
                <TouchableOpacity
                  style={styles.iconActionBtn}
                  onPress={() => handleOpenEditNote(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="pencil-outline" size={15} color="#94a3b8" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Titolo e Contenuto della nota */}
            <View style={styles.cardBody}>
              {item.title ? (
                <Text
                  style={[styles.noteTitle, item.isCompleted && styles.textCompleted]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
              ) : null}

              <Text
                style={[styles.noteContent, item.isCompleted && styles.textCompleted]}
                numberOfLines={5}
              >
                {item.content}
              </Text>
            </View>

            {/* Footer: Promemoria e Checkbox di completamento */}
            <View style={styles.cardFooterRow}>
              {reminderInfo ? (
                <View style={styles.reminderInlineRow}>
                  <Ionicons
                    name={reminderInfo.isPast ? 'alarm-outline' : 'notifications'}
                    size={13}
                    color={reminderInfo.isPast ? '#94a3b8' : activeTheme.accent}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.reminderInlineText,
                      reminderInfo.isPast ? { color: '#94a3b8' } : { color: activeTheme.accent },
                    ]}
                    numberOfLines={1}
                  >
                    {reminderInfo.text}
                  </Text>
                </View>
              ) : (
                <View />
              )}

              <TouchableOpacity
                style={[
                  styles.checkboxRow,
                  item.isCompleted && styles.checkboxRowCompleted,
                ]}
                onPress={() => handleToggleComplete(item.id)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={item.isCompleted ? 'checkmark-circle' : 'ellipse-outline'}
                  size={15}
                  color={item.isCompleted ? '#10b981' : '#64748b'}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.checkboxText,
                    item.isCompleted && { color: '#10b981', fontWeight: '700' },
                  ]}
                >
                  {item.isCompleted ? 'Completata' : 'Da fare'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </NoteItemContextMenu>
      </SwipeActionsRow>
    );
  };

  const renderGroupedNoteRow = (item: AppNote, lessonSubject: string) => {
    const reminderInfo = formatReminder(item);

    return (
      <SwipeActionsRow
        key={item.id}
        marginBottom={8}
        borderRadius={CARD_RADIUS.card}
        style={{ width: groupedCardWidth }}
        resetSignal={`${visible ? 1 : 0}_${activeTab}`}
        autoCloseDelayMs={4000}
        onPressComplete={() => handleToggleComplete(item.id)}
        isCompleted={item.isCompleted}
        onPressEdit={() => handleOpenEditNote(item)}
        onPressDelete={() => handleDeleteDirectly(item.id)}
      >
        <NoteItemContextMenu
          title={item.title || lessonSubject || 'Nota'}
          onEdit={() => handleOpenEditNote(item)}
          onDelete={() => handleDelete(item)}
          onToggleComplete={() => handleToggleComplete(item.id)}
          isCompleted={item.isCompleted}
          cornerRadius={CARD_RADIUS.card}
          style={{ width: groupedCardWidth }}
        >
          <View
            style={[
              styles.groupedNoteCard,
              { width: groupedCardWidth },
              item.isCompleted && styles.noteCardCompleted,
            ]}
          >
            <View style={styles.groupedCardHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                {item.title ? (
                  <Text
                    style={[styles.noteTitle, item.isCompleted && styles.textCompleted]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                ) : (
                  <Text style={styles.noteTitleDefault}>Appunto</Text>
                )}
              </View>

              <TouchableOpacity
                style={styles.iconActionBtn}
                onPress={() => handleOpenEditNote(item)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="pencil-outline" size={14} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <View>
              <Text
                style={[styles.noteContent, item.isCompleted && styles.textCompleted]}
                numberOfLines={4}
              >
                {item.content}
              </Text>
            </View>

            <View style={styles.cardFooterRow}>
              {reminderInfo ? (
                <View style={styles.reminderInlineRow}>
                  <Ionicons
                    name={reminderInfo.isPast ? 'alarm-outline' : 'notifications'}
                    size={13}
                    color={reminderInfo.isPast ? '#94a3b8' : activeTheme.accent}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.reminderInlineText,
                      reminderInfo.isPast ? { color: '#94a3b8' } : { color: activeTheme.accent },
                    ]}
                    numberOfLines={1}
                  >
                    {reminderInfo.text}
                  </Text>
                </View>
              ) : (
                <View />
              )}

              <TouchableOpacity
                style={[
                  styles.checkboxRow,
                  item.isCompleted && styles.checkboxRowCompleted,
                ]}
                onPress={() => handleToggleComplete(item.id)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={item.isCompleted ? 'checkmark-circle' : 'ellipse-outline'}
                  size={15}
                  color={item.isCompleted ? '#10b981' : '#64748b'}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.checkboxText,
                    item.isCompleted && { color: '#10b981', fontWeight: '700' },
                  ]}
                >
                  {item.isCompleted ? 'Completata' : 'Da fare'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </NoteItemContextMenu>
      </SwipeActionsRow>
    );
  };

  const renderDaySection = ({ item: day }: { item: DayGroup }) => {
    return (
      <View style={styles.daySectionBox} key={`day_${day.dayIndex}`}>
        <View style={styles.daySectionHeader}>
          <View style={styles.daySectionLeft}>
            <View style={[styles.dayDot, { backgroundColor: activeTheme.primary }]} />
            <Text style={styles.daySectionTitle}>{day.dayName.toUpperCase()}</Text>
            {day.dateStr ? (
              <Text style={styles.daySectionDate}>• {formatShortDate(day.dateStr)}</Text>
            ) : null}
          </View>
          <View style={[styles.dayCountBadge, { backgroundColor: activeTheme.subtle }]}>
            <Text style={[styles.dayCountText, { color: activeTheme.accent }]}>
              {day.totalNotesCount} {day.totalNotesCount === 1 ? 'nota' : 'note'}
            </Text>
          </View>
        </View>

        {day.lessonGroups.map((lg) => {
          if (lg.notes.length > 1) {
            return (
              <View style={styles.lessonGroupContainer} key={lg.key}>
                <View style={styles.lessonGroupHeader}>
                  <View
                    style={[
                      styles.targetIconCircle,
                      { backgroundColor: activeTheme.subtle },
                    ]}
                  >
                    <Ionicons
                      name="book"
                      size={13}
                      color={activeTheme.accent}
                    />
                  </View>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.lessonGroupTitle} numberOfLines={1}>
                      {lg.subject}
                    </Text>
                    <Text style={styles.lessonGroupSubtitle} numberOfLines={1}>
                      {lg.time ? `${lg.time}` : ''}
                      {lg.room
                        ? ` • ${lg.room.toLowerCase().startsWith('aula') ? lg.room : `Aula ${lg.room}`}`
                        : ''}
                    </Text>
                  </View>
                  <View style={[styles.lessonNotesCountPill, { backgroundColor: activeTheme.subtle }]}>
                    <Text style={[styles.lessonNotesCountText, { color: activeTheme.accent }]}>
                      {lg.notes.length} note
                    </Text>
                  </View>
                </View>
                <View style={styles.lessonGroupBody}>
                  {lg.notes.map((n) => renderGroupedNoteRow(n, lg.subject))}
                </View>
              </View>
            );
          } else {
            return renderSingleNoteCard(lg.notes[0]);
          }
        })}

        {day.dayNotes.map((dn) => renderSingleNoteCard(dn))}
      </View>
    );
  };

  return (
    <NativeSheetModal
      visible={visible}
      onClose={onClose}
      title="Promemoria"
      backgroundColor={UNIFORM_MODAL_BG}
      rightActions={[
        {
          label: '',
          sfSymbol: 'plus',
          prominent: true,
          tintColor: activeTheme.primary,
          accessibilityLabel: 'Nuova nota',
          onPress: handleOpenNewNote,
        },
      ]}
    >
      <View style={styles.modalRoot}>
        <View style={styles.topHeaderArea}>
          {/* Banner Statistiche Rapide */}
          <View style={styles.statsBanner}>
            <View style={styles.statBox}>
              <Text style={styles.statNumber}>{totalNotes}</Text>
              <Text style={styles.statLabel}>Note totali</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={[styles.statNumber, { color: '#10b981' }]}>{activeReminders}</Text>
              <Text style={styles.statLabel}>Promemoria attivi</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={[styles.statNumber, { color: activeTheme.accent }]}>{completedNotes}</Text>
              <Text style={styles.statLabel}>Completate</Text>
            </View>
          </View>

          {/* Barra di ricerca */}
          <View style={styles.searchBarBox}>
            <Ionicons name="search-outline" size={15} color="#64748b" style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Cerca tra appunti, lezioni o compiti..."
              placeholderTextColor={INPUT_PLACEHOLDER_COLOR}
              value={searchQuery}
              onChangeText={setSearchQuery}
              clearButtonMode="while-editing"
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={15} color="#94a3b8" />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Tab di Filtraggio: pill arrotondate con stesso effetto glowing dei preset orari */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabsScroll}
            contentContainerStyle={styles.tabsRow}
          >
            {(
              [
                { id: 'all' as FilterTab, label: `Tutte (${notes.length})` },
                { id: 'lessons' as FilterTab, label: 'Lezioni' },
                { id: 'days' as FilterTab, label: 'Giorni' },
              ]
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[
                    styles.tabBtn,
                    isActive && [
                      styles.tabBtnGlowing,
                      {
                        backgroundColor: `${activeTheme.primary}25`,
                        borderColor: activeTheme.primary,
                        shadowColor: activeTheme.primary,
                      },
                    ],
                  ]}
                  onPress={() => setActiveTab(tab.id)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.tabBtnText,
                      isActive && styles.tabBtnTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Elenco Note */}
        {filteredNotes.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={[styles.emptyIconCircle, { backgroundColor: activeTheme.subtle }]}>
              <Ionicons name="document-text-outline" size={32} color={activeTheme.accent} />
            </View>
            <Text style={styles.emptyTitle}>
              {searchQuery
                ? 'Nessuna nota corrisponde alla ricerca'
                : 'Nessuna nota salvata'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery
                ? 'Prova a cercare un\'altra parola chiave o cancella il filtro'
                : 'Puoi aggiungere note e promemoria per singole lezioni o per intere giornate.'}
            </Text>
            <NativeActionButton
              label="Crea una nuova nota"
              icon={<Ionicons name="add" size={17} color="#ffffff" style={{ marginRight: 6 }} />}
              onPress={handleOpenNewNote}
              accentColor={activeTheme.primary}
              glow={true}
              style={{ minWidth: 210, height: 46, marginTop: 16 }}
            />
          </View>
        ) : (
          <FlatList
            data={groupedDays}
            keyExtractor={(item) => `day_${item.dayIndex}`}
            renderItem={renderDaySection}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        )}

        {/* Modal Modifica/Creazione (montato solo se aperto) */}
        {editModalVisible && (
          <NoteEditModal
            visible={editModalVisible}
            onClose={() => setEditModalVisible(false)}
            noteToEdit={selectedNoteToEdit}
            theme={activeTheme}
          />
        )}
      </View>
    </NativeSheetModal>
  );
};

export const NotesRegistryModal: React.FC<NotesRegistryModalProps> = (props) => {
  if (!props.visible) return null;
  return <NotesRegistryModalContent {...props} />;
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
    paddingTop: 8,
  },
  topHeaderArea: {
    paddingHorizontal: 16,
  },
  statsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginBottom: 10,
  },
  statBox: {
    alignItems: 'center',
    flex: 1,
  },
  statNumber: {
    color: '#ffffff',
    fontSize: 16.5,
    fontWeight: '700',
  },
  statLabel: {
    color: '#94a3b8',
    fontSize: 10.5,
    marginTop: 2,
    fontWeight: '500',
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  searchBarBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    ...INPUT_TEXT_STYLE,
    padding: 0,
  },
  tabsScroll: {
    flexGrow: 0,
    marginBottom: 10,
    overflow: 'visible',
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1c1c1e',
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: '#2c2c2e',
  },
  tabBtnGlowing: {
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 4,
  },
  tabBtnText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  tabBtnTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 30,
    gap: 10,
  },
  noteCard: {
    backgroundColor: '#1c1c1e',
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  noteCardCompleted: {
    opacity: 0.65,
    backgroundColor: '#16171a',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  targetBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  targetIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginRight: 10,
  },
  targetTitle: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '700',
  },
  targetSub: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 1,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconActionBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  cardBody: {
    gap: 3,
  },
  noteTitle: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '700',
  },
  noteContent: {
    color: '#e4e4e7',
    fontSize: 13.5,
    lineHeight: 19.5,
  },
  textCompleted: {
    textDecorationLine: 'line-through',
    color: '#71717a',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  reminderInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    marginRight: 8,
  },
  reminderInlineText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  checkboxRowCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  checkboxText: {
    color: '#94a3b8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 45,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#161b26',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    color: '#94a3b8',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563eb',
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 6,
  },
  emptyAddBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  daySectionBox: {
    marginBottom: 16,
  },
  daySectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
    marginBottom: 8,
  },
  daySectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dayDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  daySectionTitle: {
    color: '#f8fafc',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  daySectionDate: {
    color: '#94a3b8',
    fontSize: 11.5,
    fontWeight: '500',
  },
  dayCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 10,
  },
  dayCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lessonGroupContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: CARD_RADIUS.cardLarge,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  lessonGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  lessonGroupTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  lessonGroupSubtitle: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 1.5,
  },
  lessonNotesCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  lessonNotesCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lessonGroupBody: {
    gap: 4,
  },
  groupedNoteCard: {
    backgroundColor: '#1c1c1e',
    borderRadius: CARD_RADIUS.card,
    borderCurve: 'continuous',
    padding: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    gap: 6,
  },
  groupedCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  noteTitleDefault: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
});
