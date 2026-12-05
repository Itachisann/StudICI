import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useState } from "react";
import {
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
import { NativeSheetModal } from "./NativeSheetModal";

interface StudentInfoModalProps {
  visible: boolean;
  onClose: () => void;
  initialMatricola: string;
  initialEmail: string;
  themePrimary: string;
  themeAccent: string;
  onSave: (data: { matricola: string; email: string }) => Promise<void> | void;
}

export const StudentInfoModal: React.FC<StudentInfoModalProps> = ({
  visible,
  onClose,
  initialMatricola,
  initialEmail,
  themePrimary,
  themeAccent,
  onSave,
}) => {
  const insets = useSafeAreaInsets();
  const [matricola, setMatricola] = useState(initialMatricola);
  const [email, setEmail] = useState(initialEmail);

  const handleSave = useCallback(async () => {
    await onSave({
      matricola: matricola.trim(),
      email: email.trim(),
    });
    onClose();
  }, [matricola, email, onSave, onClose]);

  if (!visible) return null;

  return (
    <NativeSheetModal
      visible={visible}
      onClose={onClose}
      title="Dati studenti"
      backgroundColor={UNIFORM_MODAL_BG}
      headerTransparent={false}
      rightActions={[
        {
          label: "Salva modifiche",
          sfSymbol: "checkmark",
          prominent: true,
          tintColor: themePrimary,
          onPress: handleSave,
        },
      ]}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom + 48, 68),
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.sectionHeader, { marginTop: 4 }]}>
          DATI DELLO STUDENTE
        </Text>
        <View style={styles.groupedCard}>
          <View style={styles.inputRow}>
            <View style={styles.iconBox}>
              <Ionicons name="card-outline" size={18} color={themeAccent} />
            </View>
            <TextInput
              style={styles.textInput}
              placeholder="Matricola (es. 2012345)"
              placeholderTextColor="#71717a"
              value={matricola}
              onChangeText={setMatricola}
              keyboardType="number-pad"
              autoCorrect={false}
              returnKeyType="next"
            />
            {matricola.length > 0 && (
              <TouchableOpacity
                onPress={() => setMatricola("")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={17} color="#71717a" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.separator} />

          <View style={styles.inputRow}>
            <View style={styles.iconBox}>
              <Ionicons name="mail-outline" size={18} color={themeAccent} />
            </View>
            <TextInput
              style={styles.textInput}
              placeholder="Email (es. cognome.1234567@studenti.uniroma1.it)"
              placeholderTextColor="#71717a"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleSave}
            />
            {email.length > 0 && (
              <TouchableOpacity
                onPress={() => setEmail("")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={17} color="#71717a" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </NativeSheetModal>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: UNIFORM_MODAL_BG,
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
  groupedCard: {
    backgroundColor: UNIFORM_MODAL_CARD_BG,
    borderRadius: CARD_RADIUS.card,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: UNIFORM_MODAL_CARD_BORDER,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  iconBox: {
    width: 28,
    alignItems: "center",
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: "#ffffff",
    paddingVertical: 0,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginHorizontal: 16,
  },
});
