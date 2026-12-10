import React from 'react';
import { Alert, TouchableOpacity } from 'react-native';
import {
  ContextMenu,
  Host,
  RNHostView,
  Section,
  Button,
} from '@expo/ui/swift-ui';
import {
  clipShape,
  contentShape,
  shapes,
  tint as tintModifier,
} from '@expo/ui/swift-ui/modifiers';

interface CardContextMenuProps {
  title: string;
  isAttended?: boolean;
  isExcluded?: boolean;
  isManual?: boolean;
  isNativeAvailable: boolean;
  cornerRadius?: number;
  onTogglePresence?: () => void;
  onToggleExclude?: () => void;
  onEditManual?: () => void;
  onDeleteManual?: () => void;
  onAddOrViewNote?: () => void;
  children: React.ReactNode;
  style?: any;
}

export function CardContextMenu({
  title,
  isAttended = false,
  isExcluded = false,
  isManual,
  isNativeAvailable,
  cornerRadius = 18,
  onTogglePresence,
  onToggleExclude,
  onEditManual,
  onDeleteManual,
  onAddOrViewNote,
  children,
  style,
}: CardContextMenuProps) {
  // Standalone iOS: UIContextMenuInteraction SwiftUI nativo con colori vividi ad alto contrasto
  if (isNativeAvailable) {
    return (
      <Host matchContents={{ vertical: true }} style={style} ignoreSafeArea="all">
        <ContextMenu
          modifiers={[
            clipShape('roundedRectangle', cornerRadius),
            contentShape(
              shapes.roundedRectangle({ cornerRadius }),
              'contextMenuPreview'
            ),
          ]}
        >
          <ContextMenu.Trigger>
            <RNHostView matchContents={{ vertical: true }}>
              <>{children}</>
            </RNHostView>
          </ContextMenu.Trigger>
          <ContextMenu.Items>
            <Section title={title}>
              {/* Presenza: se fornita, icona piena bold con rosso sistema vivido (#ff453a) per rimozione, verde smeraldo (#34d399) per segnatura */}
              {onTogglePresence ? (
                <Button
                  label={isAttended ? 'Rimuovi presenza' : 'Segna presenza'}
                  systemImage={isAttended ? 'xmark.circle.fill' : 'checkmark.circle.fill'}
                  role={isAttended ? 'destructive' : undefined}
                  modifiers={[tintModifier(isAttended ? '#ff453a' : '#34d399')]}
                  onPress={onTogglePresence}
                />
              ) : null}

              {/* Escludi / Ripristina lezione (esclude dal calcolo target standard e dal calendario) */}
              {onToggleExclude ? (
                <Button
                  label={isExcluded ? 'Ripristina lezione' : 'Escludi lezione'}
                  systemImage={isExcluded ? 'arrow.uturn.backward.circle.fill' : 'nosign'}
                  modifiers={[tintModifier(isExcluded ? '#38bdf8' : '#fb923c')]}
                  onPress={onToggleExclude}
                />
              ) : null}

              {/* Modifica lezione manuale: icona matita bianca pura (#ffffff) per risaltare chiaramente */}
              {isManual && onEditManual ? (
                <Button
                  label="Modifica lezione"
                  systemImage="pencil"
                  modifiers={[tintModifier('#ffffff')]}
                  onPress={() => {
                    setTimeout(() => {
                      onEditManual?.();
                    }, 180);
                  }}
                />
              ) : null}

              {/* Elimina lezione manuale: icona cestino piena (trash.fill) con rosso sistema vivido (#ff453a) */}
              {isManual && onDeleteManual ? (
                <Button
                  label="Elimina lezione"
                  systemImage="trash.fill"
                  role="destructive"
                  modifiers={[tintModifier('#ff453a')]}
                  onPress={() => {
                    setTimeout(() => {
                      onDeleteManual?.();
                    }, 180);
                  }}
                />
              ) : null}
            </Section>
          </ContextMenu.Items>
        </ContextMenu>
      </Host>
    );
  }

  // Fallback per Expo Go o piattaforme non-iOS
  return (
    <TouchableOpacity
      style={style}
      activeOpacity={0.85}
      delayLongPress={400}
      onLongPress={() => {
        const buttons: any[] = [];
        if (onTogglePresence) {
          buttons.push({
            text: isAttended ? 'Rimuovi presenza' : 'Segna presenza',
            onPress: onTogglePresence,
          });
        }
        if (onToggleExclude) {
          buttons.push({
            text: isExcluded ? 'Ripristina lezione' : 'Escludi lezione',
            onPress: onToggleExclude,
          });
        }
        if (isManual && onEditManual) {
          buttons.push({
            text: 'Modifica lezione',
            onPress: onEditManual,
          });
        }
        if (isManual && onDeleteManual) {
          buttons.push({
            text: 'Elimina lezione',
            style: 'destructive' as const,
            onPress: onDeleteManual,
          });
        }
        buttons.push({ text: 'Annulla', style: 'cancel' as const });
        Alert.alert(title, 'Gestisci lezione', buttons);
      }}
    >
      {children}
    </TouchableOpacity>
  );
}
