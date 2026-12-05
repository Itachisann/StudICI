import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CARD_RADIUS,
  UNIFORM_MODAL_BG,
  UNIFORM_MODAL_CARD_BG,
  UNIFORM_MODAL_CARD_BORDER,
} from "@/constants/theme";
import { INPUT_TEXT_STYLE } from "@/constants/inputField";
import { useTheme } from "@/context/ThemeContext";
import { CommuterConfig } from "../types/commuter";
import { FriendsSnapshot } from "../types/commuterRoom";
import {
  acceptFriendRequest,
  cancelOutgoingFriendRequest,
  declineFriendRequest,
  ensureMyFriendProfile,
  refreshFriends,
  removeFriend,
  sendFriendRequest,
  updateMyFriendProfile,
} from "../utils/commuterFriendsService";
import { NativeActionButton } from "./NativeActionButton";
import { NativeSheetModal } from "./NativeSheetModal";

interface FriendsProfileModalProps {
  visible: boolean;
  onClose: () => void;
  snapshot: FriendsSnapshot;
  themeColor: string;
  config: CommuterConfig | null;
}

export const FriendsProfileModal: React.FC<FriendsProfileModalProps> = ({
  visible,
  onClose,
  snapshot,
  themeColor,
  config,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const identity = snapshot.identity;
  const myCode = identity?.code ?? null;
  const identityName = identity?.displayName ?? "";

  const [nameInput, setNameInput] = useState(identityName);
  const [codeInput, setCodeInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedCodeRef = useRef<string | null>(myCode);
  const nameInputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!visible) return;
    if (!myCode) {
      ensureMyFriendProfile({ avatarColor: themeColor, config }).catch(
        () => {},
      );
    } else {
      refreshFriends(false).catch(() => {});
    }
  }, [visible, myCode, themeColor, config]);

  useEffect(() => {
    if (!myCode) {
      lastSyncedCodeRef.current = null;
      return;
    }
    if (lastSyncedCodeRef.current !== myCode) {
      lastSyncedCodeRef.current = myCode;
      setNameInput(identityName);
    }
  }, [myCode, identityName]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistNameNow = useCallback(
    (raw?: string) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const nextName = (raw ?? nameInput).trim();
      if (nextName.length < 2 || nextName === identityName) return;
      updateMyFriendProfile({
        displayName: nextName,
        avatarColor: themeColor,
      }).catch(() => {});
    },
    [identityName, nameInput, themeColor],
  );

  const handleNameChange = useCallback(
    (nextText: string) => {
      setNameInput(nextText);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      const trimmed = nextText.trim();
      if (trimmed.length < 2) return;
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        updateMyFriendProfile({
          displayName: trimmed,
          avatarColor: themeColor,
        }).catch(() => {});
      }, 750);
    },
    [themeColor],
  );

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCodeSilently = useCallback(() => {
    if (!myCode) return;
    Clipboard.setStringAsync(myCode).catch(() => {});
  }, [myCode]);

  const handleSendRequest = () =>
    run(async () => {
      setRequestFeedback(null);
      const res = await sendFriendRequest(codeInput);
      if (res.success) {
        setCodeInput("");
        setRequestFeedback({
          text: res.autoAccepted
            ? "Amicizia confermata."
            : "Richiesta inviata.",
          ok: true,
        });
      } else {
        setRequestFeedback({ text: res.message || "Errore.", ok: false });
      }
    });

  const confirmRemove = (code: string, name: string) => {
    Alert.alert(
      "Rimuovere amico?",
      `${name} non vedrà più i tuoi treni e tu non vedrai i suoi.`,
      [
        { text: "Annulla", style: "cancel" },
        {
          text: "Rimuovi",
          style: "destructive",
          onPress: () => {
            removeFriend(code).catch(() => {});
          },
        },
      ],
    );
  };

  const handleClose = useCallback(() => {
    persistNameNow();
    onClose();
  }, [persistNameNow, onClose]);

  if (!visible) return null;

  const canSend = codeInput.trim().length > 0 && !busy;
  const friendsCountLabel =
    snapshot.friends.length === 0
      ? "Nessun amico collegato"
      : `${snapshot.friends.length} ${
          snapshot.friends.length === 1 ? "amico collegato" : "amici collegati"
        }`;

  return (
    <NativeSheetModal
      visible={visible}
      onClose={handleClose}
      title="Amici di viaggio"
      backgroundColor={UNIFORM_MODAL_BG}
      headerTransparent={false}
      rightActions={
        myCode
          ? [
              {
                label: "Copia",
                sfSymbol: "doc.on.doc",
                onPress: handleCopyCodeSilently,
                tintColor: "#ffffff",
                accessibilityLabel: "Copia codice amico",
              },
            ]
          : undefined
      }
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: Math.max(insets.bottom + 56, 76),
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!identity ? (
          <View style={styles.groupedCard}>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={themeColor} />
              <Text style={styles.secondaryText}>Preparazione profilo...</Text>
            </View>
            <View style={styles.separator} />
            <TouchableOpacity
              style={styles.actionRow}
              activeOpacity={0.7}
              disabled={busy}
              onPress={() => {
                run(async () => {
                  await ensureMyFriendProfile({
                    avatarColor: themeColor,
                    config,
                  });
                });
              }}
            >
              <Text style={[styles.actionRowText, { color: themeColor }]}>
                Riprova
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Hero Card Profilo (stile Cloud) */}
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View
                  style={[
                    styles.heroIconBadge,
                    {
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                      shadowOpacity: 0.4,
                      shadowRadius: 8,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 4,
                    },
                  ]}
                >
                  <Ionicons name="people" size={25} color="#ffffff" />
                </View>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <View style={styles.heroNameRow}>
                    <TextInput
                      ref={nameInputRef}
                      style={styles.heroTitleInput}
                      placeholder="Il tuo nome"
                      placeholderTextColor="#71717a"
                      value={nameInput}
                      onChangeText={handleNameChange}
                      onBlur={() => persistNameNow()}
                      onSubmitEditing={() => persistNameNow()}
                      autoCapitalize="words"
                      autoCorrect={false}
                      returnKeyType="done"
                    />
                    <TouchableOpacity
                      onPress={() => nameInputRef.current?.focus()}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons
                        name="pencil"
                        size={13}
                        color="#8e8e93"
                        style={{ marginLeft: 6 }}
                      />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.heroSub}>{friendsCountLabel}</Text>
                  <TouchableOpacity
                    style={[
                      styles.codeBadge,
                      {
                        backgroundColor: theme.subtle,
                        borderColor: theme.border,
                      },
                    ]}
                    activeOpacity={0.7}
                    onPress={handleCopyCodeSilently}
                  >
                    <Ionicons
                      name="finger-print"
                      size={13}
                      color={theme.primary}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[styles.codeBadgeText, { color: theme.primary }]}
                      selectable
                    >
                      {identity.code}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <Text style={styles.sectionFooter}>
              Tocca il nome per modificarlo. Usa il pulsante in alto a destra
              per copiare il tuo codice amico.
            </Text>

            {/* AGGIUNGI AMICO */}
            <Text style={styles.sectionHeader}>AGGIUNGI AMICO</Text>
            <View style={styles.groupedCard}>
              <View style={styles.codeBarRow}>
                <TextInput
                  style={styles.codeBarInput}
                  placeholder="Codice amico (es. SC-4F7K9Q)"
                  placeholderTextColor="#71717a"
                  value={codeInput}
                  onChangeText={setCodeInput}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="send"
                  onSubmitEditing={handleSendRequest}
                />
                {codeInput.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setCodeInput("")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ marginRight: 8 }}
                  >
                    <Ionicons name="close-circle" size={16} color="#71717a" />
                  </TouchableOpacity>
                )}
                <NativeActionButton
                  label=""
                  onPress={handleSendRequest}
                  disabled={!canSend}
                  variant={canSend ? "filled" : "glass"}
                  glow={canSend}
                  glowColor={themeColor}
                  accentColor={themeColor}
                  icon={
                    <Ionicons
                      name="paper-plane"
                      size={16}
                      color={canSend ? "#ffffff" : "#8e8e93"}
                    />
                  }
                  style={styles.circleActionBtn}
                  pillStyle={[
                    styles.circleActionPill,
                    !canSend && styles.circleActionPillDisabled,
                  ]}
                />
              </View>
            </View>
            {requestFeedback ? (
              <Text
                style={[
                  styles.feedbackText,
                  { color: requestFeedback.ok ? "#34d399" : "#ff453a" },
                ]}
              >
                {requestFeedback.text}
              </Text>
            ) : null}

            {/* RICHIESTE RICEVUTE */}
            {snapshot.incoming.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>RICHIESTE RICEVUTE</Text>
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
                          <Text style={styles.avatarText}>
                            {r.avatarInitials}
                          </Text>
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
                            run(async () => {
                              await acceptFriendRequest(r.fromCode);
                            });
                          }}
                        >
                          <Text style={styles.acceptBtnText}>Accetta</Text>
                        </TouchableOpacity>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              </>
            )}

            {/* IN ATTESA DI RISPOSTA */}
            {snapshot.outgoing.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>IN ATTESA DI RISPOSTA</Text>
                <View style={styles.groupedCard}>
                  {snapshot.outgoing.map((o, idx) => (
                    <React.Fragment key={o.toCode}>
                      {idx > 0 && <View style={styles.separator} />}
                      <View style={styles.requestRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName} numberOfLines={1}>
                            {o.displayName || o.toCode}
                          </Text>
                          <Text style={styles.memberSub}>{o.toCode}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.declineBtn}
                          activeOpacity={0.7}
                          onPress={() => {
                            cancelOutgoingFriendRequest(o.toCode).catch(
                              () => {},
                            );
                          }}
                        >
                          <Text style={styles.declineBtnText}>Annulla</Text>
                        </TouchableOpacity>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              </>
            )}

            {/* I TUOI AMICI (lista compatta: avatar iniziali + nome/tratta + rimuovi) */}
            {snapshot.friends.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>I TUOI AMICI</Text>
                <View style={styles.groupedCard}>
                  {snapshot.friends.map((f, idx) => {
                    const prof = snapshot.room?.members[f.code];
                    const routeLabel = prof
                      ? `${prof.departureStationName} → ${prof.arrivalStationName}`
                      : f.code;
                    return (
                      <React.Fragment key={f.code}>
                        {idx > 0 && <View style={styles.separator} />}
                        <View style={styles.friendCompactRow}>
                          <View
                            style={[
                              styles.avatarCircle,
                              { backgroundColor: f.avatarColor },
                            ]}
                          >
                            <Text style={styles.avatarText}>
                              {f.avatarInitials}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.memberName} numberOfLines={1}>
                              {f.displayName}
                            </Text>
                            <Text style={styles.memberSub} numberOfLines={1}>
                              {routeLabel}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={styles.removeFriendIconBtn}
                            activeOpacity={0.7}
                            onPress={() => confirmRemove(f.code, f.displayName)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityLabel={`Rimuovi ${f.displayName}`}
                          >
                            <Ionicons
                              name="person-remove-outline"
                              size={18}
                              color="#ef4444"
                            />
                          </TouchableOpacity>
                        </View>
                      </React.Fragment>
                    );
                  })}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </NativeSheetModal>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
  },
  heroCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.cardLarge,
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
    overflow: "hidden",
    marginBottom: 4,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 16,
  },
  heroIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  heroNameRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2,
  },
  heroTitleInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.3,
    paddingVertical: 0,
  },
  heroSub: {
    color: "#8e8e93",
    fontSize: 12.5,
    lineHeight: 16,
    marginBottom: 8,
  },
  codeBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    borderWidth: 1,
    marginTop: 2,
  },
  codeBadgeText: {
    fontSize: 11.5,
    fontWeight: "600",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: "500",
    color: "#8e8e93",
    textTransform: "uppercase",
    letterSpacing: -0.08,
    marginLeft: 16,
    marginBottom: 6,
    marginTop: 22,
  },
  sectionFooter: {
    fontSize: 13,
    color: "#636366",
    marginHorizontal: 16,
    marginTop: 6,
    lineHeight: 18,
  },
  groupedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 46,
  },
  codeBarRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 7,
    minHeight: 52,
  },
  codeBarInput: {
    flex: 1,
    ...INPUT_TEXT_STYLE,
    paddingVertical: 4,
    marginRight: 6,
  },
  circleActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    flexShrink: 0,
  },
  circleActionPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 0,
  },
  circleActionPillDisabled: {
    backgroundColor: "#2c2c2e",
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  rowTitle: {
    fontSize: 15,
    color: "#ffffff",
    fontWeight: "400",
  },
  rowDetail: {
    fontSize: 14,
    color: "#8e8e93",
    maxWidth: "60%",
    textAlign: "right",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginHorizontal: 16,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  secondaryText: {
    fontSize: 14,
    color: "#8e8e93",
  },
  actionRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  actionRowText: {
    fontSize: 15,
    fontWeight: "600",
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: "500",
    marginHorizontal: 16,
    marginTop: 7,
  },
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
  friendCompactRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 11,
  },
  removeFriendIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
});
