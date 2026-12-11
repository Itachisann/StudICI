import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

interface SwipeActionsRowProps {
  children: React.ReactNode;
  onPressMore?: () => void;
  onPressComplete?: () => void;
  isCompleted?: boolean;
  onPressEdit?: () => void;
  onPressDelete?: () => void;
  onPressCard?: () => void;
  enabled?: boolean;
  marginBottom?: number;
  borderRadius?: number;
  actionWidth?: number;
  /** Quando cambia (es. cambio tab, filtro o chiusura modale), richiude immediatamente la card. */
  resetSignal?: number | string;
  /** Dopo quanti ms di inattività una card aperta si ritira automaticamente (default 4000ms). */
  autoCloseDelayMs?: number;
  /** Notifica l'inizio/fine di un trascinamento orizzontale sulla card per bloccare il pager orizzontale. */
  onHorizontalGestureActiveChange?: (active: boolean) => void;
  style?: StyleProp<ViewStyle>;
}

const CIRCLE_BUTTON_SIZE = 48;
const CIRCLE_BUTTON_GAP = 8;
const ACTIONS_LEADING_GAP = 12;

const SPRING_OPEN_CONFIG = {
  damping: 24,
  stiffness: 280,
  mass: 0.7,
};
const SPRING_CLOSE_CONFIG = {
  damping: 26,
  stiffness: 300,
  mass: 0.7,
};
const SPRING_PILL_EXPAND_CONFIG = {
  damping: 20,
  stiffness: 320,
  mass: 0.65,
};

function triggerHapticFeedback(kind: 'arm' | 'disarm'): void {
  try {
    if (kind === 'arm') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Fallback silenzioso se il modulo nativo non è presente nella build corrente
  }
}

/**
 * Riga con swipe progressivo stile Apple Mail iOS:
 * - I pulsanti circolari compaiono progressivamente uno per uno man mano che trascini la card.
 * - Uno swipe parziale si blocca aperto rivelando i pulsanti circolari.
 * - Tirando oltre la soglia di full-swipe, scatta il feedback aptico, l'azione primaria sul bordo
 *   (Cestino per lezioni manuali, ⋯ per lezioni del corso) si allunga a pillola assorbendo lo spazio
 *   e viene eseguita al rilascio.
 */
export function SwipeActionsRow({
  children,
  onPressMore,
  onPressComplete,
  isCompleted = false,
  onPressEdit,
  onPressDelete,
  onPressCard,
  enabled = true,
  marginBottom = 12,
  borderRadius = 16,
  actionWidth = CIRCLE_BUTTON_SIZE,
  resetSignal = 0,
  autoCloseDelayMs = 4000,
  onHorizontalGestureActiveChange,
  style,
}: SwipeActionsRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const lastResetSignalRef = useRef(resetSignal);

  const hasMore = Boolean(onPressMore);
  const hasComplete = Boolean(onPressComplete);
  const hasEdit = Boolean(onPressEdit);
  const hasDelete = Boolean(onPressDelete);

  const actionCount =
    (hasMore ? 1 : 0) +
    (hasComplete ? 1 : 0) +
    (hasEdit ? 1 : 0) +
    (hasDelete ? 1 : 0);
  const totalActionsWidth =
    actionCount > 0
      ? actionCount * actionWidth +
        Math.max(0, actionCount - 1) * CIRCLE_BUTTON_GAP +
        ACTIONS_LEADING_GAP
      : actionWidth;

  // L'azione primaria (che si allunga al full-swipe) è sempre l'ultima a destra:
  // Cestino (se presente), altrimenti Matita, altrimenti Spunta, altrimenti ⋯
  const primaryActionKind: 'delete' | 'edit' | 'complete' | 'more' | null = hasDelete
    ? 'delete'
    : hasEdit
      ? 'edit'
      : hasComplete
        ? 'complete'
        : hasMore
          ? 'more'
          : null;

  // Indici inversi dal bordo destro (0 = più vicino al bordo destro, compare per primo)
  const editRevIdx = hasDelete ? 1 : 0;
  const completeRevIdx = (hasDelete ? 1 : 0) + (hasEdit ? 1 : 0);
  const moreRevIdx =
    (hasDelete ? 1 : 0) + (hasEdit ? 1 : 0) + (hasComplete ? 1 : 0);

  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);
  const measuredWidth = useSharedValue(360);
  const measuredHeight = useSharedValue(0);

  const isFullSwipeArmed = useSharedValue(false);
  const fullSwipeProgress = useSharedValue(0);

  const isCollapsing = useSharedValue(false);
  const rowHeight = useSharedValue(0);
  const rowMarginBottom = useSharedValue(marginBottom);
  const rowOpacity = useSharedValue(1);

  const handleCardLayout = useCallback(
    (e: LayoutChangeEvent) => {
      if (isCollapsing.get()) return;
      const { width, height } = e.nativeEvent.layout;
      if (width > 0) measuredWidth.set(width);
      if (height > 0) {
        measuredHeight.set(height);
        rowHeight.set(height);
      }
    },
    [isCollapsing, measuredHeight, measuredWidth, rowHeight]
  );

  const closeRow = useCallback(() => {
    setIsOpen(false);
    isFullSwipeArmed.set(false);
    fullSwipeProgress.set(withSpring(0, SPRING_CLOSE_CONFIG));
    translateX.set(withSpring(0, SPRING_CLOSE_CONFIG));
  }, [fullSwipeProgress, isFullSwipeArmed, translateX]);

  // Notifica al pager orizzontale quando un trascinamento orizzontale sulla card è attivo
  useEffect(() => {
    onHorizontalGestureActiveChange?.(isDragging);
    return () => {
      if (isDragging) {
        onHorizontalGestureActiveChange?.(false);
      }
    };
  }, [isDragging, onHorizontalGestureActiveChange]);

  // Chiusura immediata senza animazione residua al cambio tab o giorno
  useEffect(() => {
    if (resetSignal !== lastResetSignalRef.current) {
      lastResetSignalRef.current = resetSignal;
      setIsOpen(false);
      setIsDragging(false);
      isFullSwipeArmed.set(false);
      fullSwipeProgress.set(0);
      if (!isCollapsing.get()) {
        translateX.set(0);
      }
    }
  }, [fullSwipeProgress, isCollapsing, isFullSwipeArmed, resetSignal, translateX]);

  // Chiusura automatica dopo inattività quando la card resta aperta e non è in trascinamento
  useEffect(() => {
    if (!isOpen || isDragging || autoCloseDelayMs <= 0) return;
    const timer = setTimeout(() => {
      if (!isCollapsing.get()) {
        setIsOpen(false);
        isFullSwipeArmed.set(false);
        fullSwipeProgress.set(withSpring(0, SPRING_CLOSE_CONFIG));
        translateX.set(withSpring(0, SPRING_CLOSE_CONFIG));
      }
    }, autoCloseDelayMs);
    return () => clearTimeout(timer);
  }, [
    autoCloseDelayMs,
    fullSwipeProgress,
    isCollapsing,
    isDragging,
    isFullSwipeArmed,
    isOpen,
    translateX,
  ]);

  const triggerDestructiveCollapse = useCallback(
    (callback: () => void) => {
      if (isCollapsing.get()) return;
      isCollapsing.set(true);
      setIsOpen(false);
      isFullSwipeArmed.set(false);

      if (measuredHeight.get() <= 0) {
        callback();
        return;
      }

      translateX.set(
        withTiming(-measuredWidth.get() - 24, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        })
      );
      rowOpacity.set(
        withTiming(0, {
          duration: 180,
          easing: Easing.out(Easing.quad),
        })
      );
      rowMarginBottom.set(
        withTiming(0, {
          duration: 200,
          easing: Easing.out(Easing.cubic),
        })
      );
      rowHeight.set(
        withTiming(
          0,
          {
            duration: 200,
            easing: Easing.out(Easing.cubic),
          },
          (finished) => {
            if (finished) {
              runOnJS(callback)();
            }
          }
        )
      );
    },
    [
      isCollapsing,
      isFullSwipeArmed,
      measuredHeight,
      measuredWidth,
      rowHeight,
      rowMarginBottom,
      rowOpacity,
      translateX,
    ]
  );

  const executePrimaryActionOnJS = useCallback(() => {
    if (primaryActionKind === 'delete' && onPressDelete) {
      triggerDestructiveCollapse(onPressDelete);
      return;
    }
    if (primaryActionKind === 'edit' && onPressEdit) {
      onPressEdit();
      setTimeout(() => {
        closeRow();
      }, 220);
      return;
    }
    if (primaryActionKind === 'complete' && onPressComplete) {
      closeRow();
      onPressComplete();
      return;
    }
    if (primaryActionKind === 'more' && onPressMore) {
      closeRow();
      onPressMore();
    }
  }, [
    closeRow,
    onPressComplete,
    onPressDelete,
    onPressEdit,
    onPressMore,
    primaryActionKind,
    triggerDestructiveCollapse,
  ]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled && actionCount > 0)
        // Cattura qualsiasi trascinamento orizzontale sopra la card (sia sinistra che destra)
        // in modo che il pager orizzontale della pagina scorra solo trascinando aree senza card.
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onStart(() => {
          if (isCollapsing.get()) return;
          startX.set(translateX.get());
          runOnJS(setIsDragging)(true);
        })
        .onUpdate((e) => {
          if (isCollapsing.get()) return;
          const rawX = startX.get() + e.translationX;
          const cardW = Math.max(260, measuredWidth.get());
          const fullThreshold = Math.max(totalActionsWidth + 52, cardW * 0.56);
          const maxDrag = Math.min(cardW * 0.88, fullThreshold + 84);

          let clampedX: number;
          if (rawX > 0) {
            clampedX = rawX * 0.12;
          } else if (-rawX > maxDrag) {
            const extra = -rawX - maxDrag;
            clampedX = -(maxDrag + extra * 0.18);
          } else {
            clampedX = rawX;
          }
          translateX.set(clampedX);

          const dragAmount = Math.max(0, -clampedX);
          if (!isFullSwipeArmed.get() && dragAmount >= fullThreshold) {
            isFullSwipeArmed.set(true);
            fullSwipeProgress.set(withSpring(1, SPRING_PILL_EXPAND_CONFIG));
            runOnJS(triggerHapticFeedback)('arm');
          } else if (isFullSwipeArmed.get() && dragAmount < fullThreshold - 14) {
            isFullSwipeArmed.set(false);
            fullSwipeProgress.set(withSpring(0, SPRING_PILL_EXPAND_CONFIG));
            runOnJS(triggerHapticFeedback)('disarm');
          }
        })
        .onEnd((e) => {
          if (isCollapsing.get()) return;

          if (isFullSwipeArmed.get()) {
            runOnJS(executePrimaryActionOnJS)();
            return;
          }

          const currentX = translateX.get();
          const shouldOpen =
            (currentX <= -totalActionsWidth * 0.4 && e.velocityX <= 220) ||
            (e.velocityX <= -350 && currentX <= -20);

          if (shouldOpen) {
            translateX.set(withSpring(-totalActionsWidth, SPRING_OPEN_CONFIG));
            runOnJS(setIsOpen)(true);
          } else {
            translateX.set(withSpring(0, SPRING_CLOSE_CONFIG));
            runOnJS(setIsOpen)(false);
          }
        })
        .onFinalize(() => {
          runOnJS(setIsDragging)(false);
        }),
    [
      enabled,
      actionCount,
      isCollapsing,
      startX,
      translateX,
      measuredWidth,
      totalActionsWidth,
      isFullSwipeArmed,
      fullSwipeProgress,
      executePrimaryActionOnJS,
    ]
  );

  const outerAnimatedStyle = useAnimatedStyle(() => {
    if (!isCollapsing.get()) {
      return {
        marginBottom,
        opacity: 1,
        overflow: 'visible' as const,
      };
    }
    return {
      height: rowHeight.get(),
      marginBottom: rowMarginBottom.get(),
      opacity: rowOpacity.get(),
      overflow: 'hidden' as const,
    };
  }, [marginBottom]);

  const foregroundAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const actionsBackdropStyle = useAnimatedStyle(() => {
    const dragAmount = Math.max(0, -translateX.get());
    return {
      width: dragAmount,
      opacity: dragAmount > 0.5 ? 1 : 0,
    };
  });

  // Stili animati progressivi per pulsanti secondari (compaiono man mano che scorri, svaniscono al full-swipe)
  const moreSecondaryStyle = useAnimatedStyle(() => {
    const dragAmount = Math.max(0, -translateX.get());
    const startReveal = moreRevIdx * (actionWidth + CIRCLE_BUTTON_GAP) * 0.78 + 8;
    const endReveal = startReveal + actionWidth + 10;

    const revealScale = interpolate(
      dragAmount,
      [startReveal, endReveal],
      [0.25, 1],
      Extrapolation.CLAMP
    );
    const revealOpacity = interpolate(
      dragAmount,
      [startReveal, startReveal + (endReveal - startReveal) * 0.65],
      [0, 1],
      Extrapolation.CLAMP
    );

    const fp = fullSwipeProgress.get();
    const width = interpolate(fp, [0, 1], [actionWidth, 0], Extrapolation.CLAMP);
    const marginRight = interpolate(
      fp,
      [0, 1],
      [CIRCLE_BUTTON_GAP, 0],
      Extrapolation.CLAMP
    );
    const collapseScale = interpolate(fp, [0, 1], [1, 0.35], Extrapolation.CLAMP);
    const collapseOpacity = interpolate(fp, [0, 0.6], [1, 0], Extrapolation.CLAMP);

    return {
      width,
      height: actionWidth,
      marginRight,
      opacity: revealOpacity * collapseOpacity,
      transform: [{ scale: revealScale * collapseScale }],
    };
  }, [actionWidth, moreRevIdx]);

  const completeSecondaryStyle = useAnimatedStyle(() => {
    const dragAmount = Math.max(0, -translateX.get());
    const startReveal = completeRevIdx * (actionWidth + CIRCLE_BUTTON_GAP) * 0.78 + 8;
    const endReveal = startReveal + actionWidth + 10;

    const revealScale = interpolate(
      dragAmount,
      [startReveal, endReveal],
      [0.25, 1],
      Extrapolation.CLAMP
    );
    const revealOpacity = interpolate(
      dragAmount,
      [startReveal, startReveal + (endReveal - startReveal) * 0.65],
      [0, 1],
      Extrapolation.CLAMP
    );

    const fp = fullSwipeProgress.get();
    const width = interpolate(fp, [0, 1], [actionWidth, 0], Extrapolation.CLAMP);
    const marginRight = interpolate(
      fp,
      [0, 1],
      [CIRCLE_BUTTON_GAP, 0],
      Extrapolation.CLAMP
    );
    const collapseScale = interpolate(fp, [0, 1], [1, 0.35], Extrapolation.CLAMP);
    const collapseOpacity = interpolate(fp, [0, 0.6], [1, 0], Extrapolation.CLAMP);

    return {
      width,
      height: actionWidth,
      marginRight,
      opacity: revealOpacity * collapseOpacity,
      transform: [{ scale: revealScale * collapseScale }],
    };
  }, [actionWidth, completeRevIdx]);

  const editSecondaryStyle = useAnimatedStyle(() => {
    const dragAmount = Math.max(0, -translateX.get());
    const startReveal = editRevIdx * (actionWidth + CIRCLE_BUTTON_GAP) * 0.78 + 8;
    const endReveal = startReveal + actionWidth + 10;

    const revealScale = interpolate(
      dragAmount,
      [startReveal, endReveal],
      [0.25, 1],
      Extrapolation.CLAMP
    );
    const revealOpacity = interpolate(
      dragAmount,
      [startReveal, startReveal + (endReveal - startReveal) * 0.65],
      [0, 1],
      Extrapolation.CLAMP
    );

    const fp = fullSwipeProgress.get();
    const width = interpolate(fp, [0, 1], [actionWidth, 0], Extrapolation.CLAMP);
    const marginRight = interpolate(
      fp,
      [0, 1],
      [CIRCLE_BUTTON_GAP, 0],
      Extrapolation.CLAMP
    );
    const collapseScale = interpolate(fp, [0, 1], [1, 0.35], Extrapolation.CLAMP);
    const collapseOpacity = interpolate(fp, [0, 0.6], [1, 0], Extrapolation.CLAMP);

    return {
      width,
      height: actionWidth,
      marginRight,
      opacity: revealOpacity * collapseOpacity,
      transform: [{ scale: revealScale * collapseScale }],
    };
  }, [actionWidth, editRevIdx]);

  // Stile animato per l'azione primaria (compare per prima dal bordo, si allunga a pillola oltre soglia)
  const primaryAnimatedStyle = useAnimatedStyle(() => {
    const dragAmount = Math.max(0, -translateX.get());
    const revealScale = interpolate(
      dragAmount,
      [6, actionWidth + 8],
      [0.25, 1],
      Extrapolation.CLAMP
    );
    const revealOpacity = interpolate(
      dragAmount,
      [6, actionWidth * 0.7],
      [0, 1],
      Extrapolation.CLAMP
    );

    const fp = fullSwipeProgress.get();
    const expandedWidth = Math.max(actionWidth, dragAmount - ACTIONS_LEADING_GAP);
    const width = interpolate(
      fp,
      [0, 1],
      [actionWidth, expandedWidth],
      Extrapolation.CLAMP
    );

    return {
      width,
      height: actionWidth,
      opacity: revealOpacity,
      transform: [{ scale: revealScale }],
    };
  }, [actionWidth]);

  const primaryIconStyle = useAnimatedStyle(() => {
    const fp = fullSwipeProgress.get();
    const iconScale = interpolate(fp, [0, 1], [1, 1.15], Extrapolation.CLAMP);
    return {
      transform: [{ scale: iconScale }],
    };
  });

  return (
    <Animated.View style={[styles.outerContainer, style, outerAnimatedStyle]}>
      {/* Area azioni circolari progressive stile Apple Mail: ritagliata esattamente allo spazio liberato a destra della card */}
      <Animated.View
        style={[
          styles.actionsBackdrop,
          actionsBackdropStyle,
        ]}
        pointerEvents={isOpen ? 'auto' : 'none'}
      >
        <View style={styles.actionsRow}>
          {hasMore ? (
            <Animated.View
              style={
                primaryActionKind === 'more'
                  ? primaryAnimatedStyle
                  : moreSecondaryStyle
              }
            >
              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  {
                    borderRadius: actionWidth / 2,
                    backgroundColor: '#48484a',
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
                onPress={() => {
                  closeRow();
                  onPressMore?.();
                }}
                accessibilityRole="button"
                accessibilityLabel="Altre azioni lezione (presenza ed esclusione)"
              >
                <Animated.View
                  style={primaryActionKind === 'more' ? primaryIconStyle : undefined}
                >
                  <Ionicons name="ellipsis-horizontal" size={20} color="#ffffff" />
                </Animated.View>
              </Pressable>
            </Animated.View>
          ) : null}

          {hasComplete ? (
            <Animated.View
              style={
                primaryActionKind === 'complete'
                  ? primaryAnimatedStyle
                  : completeSecondaryStyle
              }
            >
              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  {
                    borderRadius: actionWidth / 2,
                    backgroundColor: isCompleted ? '#10b981' : '#22c55e',
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
                onPress={() => {
                  closeRow();
                  onPressComplete?.();
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  isCompleted ? 'Segna come da fare' : 'Segna come completato'
                }
              >
                <Animated.View
                  style={primaryActionKind === 'complete' ? primaryIconStyle : undefined}
                >
                  <Ionicons name="checkmark" size={21} color="#ffffff" />
                </Animated.View>
              </Pressable>
            </Animated.View>
          ) : null}

          {hasEdit ? (
            <Animated.View
              style={
                primaryActionKind === 'edit'
                  ? primaryAnimatedStyle
                  : editSecondaryStyle
              }
            >
              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  {
                    borderRadius: actionWidth / 2,
                    backgroundColor: '#f59e0b',
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
                onPress={() => {
                  onPressEdit?.();
                  setTimeout(() => {
                    closeRow();
                  }, 220);
                }}
                accessibilityRole="button"
                accessibilityLabel="Modifica lezione"
              >
                <Animated.View
                  style={primaryActionKind === 'edit' ? primaryIconStyle : undefined}
                >
                  <Ionicons name="pencil" size={19} color="#ffffff" />
                </Animated.View>
              </Pressable>
            </Animated.View>
          ) : null}

          {hasDelete ? (
            <Animated.View style={primaryAnimatedStyle}>
              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  {
                    borderRadius: actionWidth / 2,
                    backgroundColor: '#ff3b30',
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
                onPress={() => {
                  if (onPressDelete) {
                    triggerDestructiveCollapse(onPressDelete);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Elimina lezione"
              >
                <Animated.View style={primaryIconStyle}>
                  <Ionicons name="trash" size={19} color="#ffffff" />
                </Animated.View>
              </Pressable>
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>

      {/* Card scorrevole in primo piano */}
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={foregroundAnimatedStyle}
          onLayout={handleCardLayout}
        >
          {onPressCard ? (
            <Pressable
              onPress={() => {
                if (isOpen) {
                  closeRow();
                } else {
                  onPressCard();
                }
              }}
            >
              <View pointerEvents={isOpen ? 'none' : 'auto'}>{children}</View>
            </Pressable>
          ) : (
            <>
              <View pointerEvents={isOpen ? 'none' : 'auto'}>{children}</View>
              {isOpen && (
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={closeRow}
                  accessibilityRole="button"
                  accessibilityLabel="Chiudi azioni"
                />
              )}
            </>
          )}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    overflow: 'visible',
  },
  actionsBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingLeft: ACTIONS_LEADING_GAP,
    paddingRight: 2,
  },
  actionButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
});
