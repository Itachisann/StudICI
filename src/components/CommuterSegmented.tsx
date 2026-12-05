import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';

const isNativeIos =
  Platform.OS === 'ios' &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

interface CommuterSegmentedProps {
  /** Etichette dei due segmenti */
  values: [string, string];
  /** Icone (solo fallback non-iOS) */
  icons: [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap];
  /** -1 = nessuna selezione */
  selectedIndex: number;
  onChange: (index: number) => void;
  theme: { primary: string; accent: string };
  /** Chiave stabile per forzare il rimontaggio al cambio tema */
  keyId: string;
}

/**
 * Segmented control unificato per le scelte binarie del viaggio
 * (es. Auto / No mezzi). Su iOS nativo usa UISegmentedControl,
 * altrove un fallback con lo stesso aspetto compatto.
 */
export function CommuterSegmented({
  values,
  icons,
  selectedIndex,
  onChange,
  theme,
  keyId,
}: CommuterSegmentedProps) {
  if (isNativeIos) {
    return (
      <SegmentedControl
        key={`${keyId}-${theme.primary}`}
        values={values}
        selectedIndex={selectedIndex}
        onChange={(event) => onChange(event.nativeEvent.selectedSegmentIndex)}
        appearance="dark"
        tintColor={theme.primary}
        fontStyle={{ fontSize: 13, fontWeight: '600', color: '#a1a1aa' }}
        activeFontStyle={{ fontSize: 13, fontWeight: '700', color: '#ffffff' }}
        style={{ height: 36, width: '100%' }}
      />
    );
  }

  return (
    <View style={styles.container}>
      {values.map((label, idx) => {
        const active = selectedIndex === idx;
        return (
          <TouchableOpacity
            key={label}
            style={[
              styles.btn,
              active && {
                backgroundColor: `${theme.primary}25`,
                borderColor: theme.primary,
                borderWidth: 1,
              },
            ]}
            activeOpacity={0.7}
            onPress={() => onChange(idx)}
          >
            <Ionicons
              name={icons[idx]}
              size={15}
              color={active ? theme.accent : '#8e8e93'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.text,
                active && { color: theme.accent, fontWeight: '700' },
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#121214',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 9,
  },
  text: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8e8e93',
  },
});
