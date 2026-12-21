import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Reanimated, {
  makeMutable,
  SharedValue,
  useAnimatedStyle,
  useFrameCallback,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { AppTheme } from '@/constants/theme';
import { DynamicBackgroundPreset, useTheme } from '@/context/ThemeContext';

/**
 * Unico SharedValue globale a livello di modulo condiviso fisicamente tra tutte le tab
 * (Orario, Viaggio, Aule, Profilo): la tab attiva lo fa avanzare sul UI thread, così
 * quando cambi tab la nuova schermata è GIÀ al millisecondo esatto al Frame 0 (zero scatti).
 */
const GLOBAL_CLOCK_SEC = makeMutable<number>(0);

/** Hash pseudo-casuale deterministico [0, 1) basato sul numero di ciclo (sincronizzato tra le tab) */
function hashCycle(n: number): number {
  'worklet';
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface PresetLayerProps {
  theme: AppTheme;
  width: number;
  height: number;
  clockSec: SharedValue<number>;
}

/**
 * 1. AURORA: 3 veli diagonali morbidi (solo 3 SVG cached in GPU, zero shadow)
 * che ondeggiano fluidamente lungo curve di Lissajous nei colori del tema.
 */
function AuroraBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const ribbonW = Math.max(width * 1.55, 540);
  const ribbonH = Math.max(height * 0.4, 280);

  const ribbon1Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const tx = Math.sin(t * 0.42) * width * 0.24;
    const ty = Math.cos(t * 0.31) * height * 0.08;
    const rot = -18 + Math.sin(t * 0.27) * 7;
    const scX = 1 + Math.sin(t * 0.36) * 0.1;
    const scY = 1 + Math.cos(t * 0.48) * 0.14;
    return {
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scaleX: scX },
        { scaleY: scY },
      ],
      opacity: 0.78 + Math.sin(t * 0.52) * 0.2,
    };
  });

  const ribbon2Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const tx = Math.cos(t * 0.35 + 1.4) * width * 0.28;
    const ty = Math.sin(t * 0.29 + 0.8) * height * 0.11;
    const rot = 14 + Math.cos(t * 0.23) * 8;
    const scX = 1 + Math.cos(t * 0.33) * 0.12;
    const scY = 1 + Math.sin(t * 0.41) * 0.14;
    return {
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scaleX: scX },
        { scaleY: scY },
      ],
      opacity: 0.7 + Math.cos(t * 0.44 + 1.0) * 0.22,
    };
  });

  const ribbon3Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const tx = Math.sin(t * 0.28 + 2.6) * width * 0.22;
    const ty = Math.cos(t * 0.38 + 2.1) * height * 0.09;
    const rot = -10 + Math.sin(t * 0.19 + 1.5) * 6;
    return {
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
      ],
      opacity: 0.62 + Math.sin(t * 0.39 + 2.0) * 0.2,
    };
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: ribbonW,
            height: ribbonH,
            top: -ribbonH * 0.16,
            left: (width - ribbonW) / 2,
          },
          ribbon1Style,
        ]}
      >
        <Svg width={ribbonW} height={ribbonH}>
          <Defs>
            <RadialGradient id="aurRib1" cx="50%" cy="50%" rx="50%" ry="46%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.32" />
              <Stop offset="48%" stopColor={theme.accent} stopOpacity="0.13" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={ribbonW / 2}
            cy={ribbonH / 2}
            rx={ribbonW * 0.48}
            ry={ribbonH * 0.42}
            fill="url(#aurRib1)"
          />
        </Svg>
      </Reanimated.View>

      <Reanimated.View
        style={[
          styles.abs,
          {
            width: ribbonW * 0.92,
            height: ribbonH * 0.92,
            top: height * 0.25,
            left: (width - ribbonW * 0.92) / 2,
          },
          ribbon2Style,
        ]}
      >
        <Svg width={ribbonW * 0.92} height={ribbonH * 0.92}>
          <Defs>
            <RadialGradient id="aurRib2" cx="50%" cy="50%" rx="50%" ry="44%">
              <Stop offset="0%" stopColor={theme.accent} stopOpacity="0.22" />
              <Stop offset="45%" stopColor={theme.routeContrast.accent} stopOpacity="0.09" />
              <Stop offset="100%" stopColor={theme.accent} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={(ribbonW * 0.92) / 2}
            cy={(ribbonH * 0.92) / 2}
            rx={ribbonW * 0.44}
            ry={ribbonH * 0.36}
            fill="url(#aurRib2)"
          />
        </Svg>
      </Reanimated.View>

      <Reanimated.View
        style={[
          styles.abs,
          {
            width: ribbonW * 0.96,
            height: ribbonH * 0.85,
            bottom: -ribbonH * 0.22,
            left: (width - ribbonW * 0.96) / 2,
          },
          ribbon3Style,
        ]}
      >
        <Svg width={ribbonW * 0.96} height={ribbonH * 0.85}>
          <Defs>
            <RadialGradient id="aurRib3" cx="50%" cy="50%" rx="50%" ry="46%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.22" />
              <Stop offset="55%" stopColor={theme.routeContrast.accent} stopOpacity="0.07" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={(ribbonW * 0.96) / 2}
            cy={(ribbonH * 0.85) / 2}
            rx={ribbonW * 0.46}
            ry={ribbonH * 0.38}
            fill="url(#aurRib3)"
          />
        </Svg>
      </Reanimated.View>
    </View>
  );
}

/**
 * 2. CIELO STELLATO: 18 stelle leggere (zero shadow GPU-heavy) che scintillano +
 * 2 stelle cadenti con posizione, direzione e angolo pseudo-casuali diversi ad ogni passaggio
 * (ma sincronizzati tra tutte le tab tramite hash del ciclo).
 */
interface StarSpec {
  id: string;
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  driftSpeed: number;
  tone: 'white' | 'light' | 'accent';
  maxOpacity: number;
}

const STARS: StarSpec[] = [
  { id: 's1', x: 0.09, y: 0.11, size: 2.5, speed: 1.4, phase: 0.2, driftSpeed: 0.007, tone: 'white', maxOpacity: 0.6 },
  { id: 's2', x: 0.24, y: 0.07, size: 3.2, speed: 1.1, phase: 1.8, driftSpeed: 0.009, tone: 'light', maxOpacity: 0.68 },
  { id: 's3', x: 0.42, y: 0.15, size: 2.2, speed: 1.7, phase: 3.1, driftSpeed: 0.006, tone: 'white', maxOpacity: 0.5 },
  { id: 's4', x: 0.59, y: 0.09, size: 3.5, speed: 0.95, phase: 0.9, driftSpeed: 0.01, tone: 'accent', maxOpacity: 0.72 },
  { id: 's5', x: 0.78, y: 0.13, size: 2.4, speed: 1.55, phase: 2.4, driftSpeed: 0.008, tone: 'white', maxOpacity: 0.55 },
  { id: 's6', x: 0.91, y: 0.08, size: 2.8, speed: 1.3, phase: 4.2, driftSpeed: 0.009, tone: 'light', maxOpacity: 0.65 },
  { id: 's7', x: 0.14, y: 0.30, size: 3.0, speed: 1.2, phase: 2.9, driftSpeed: 0.009, tone: 'accent', maxOpacity: 0.62 },
  { id: 's8', x: 0.34, y: 0.37, size: 2.2, speed: 1.85, phase: 0.6, driftSpeed: 0.007, tone: 'white', maxOpacity: 0.48 },
  { id: 's9', x: 0.55, y: 0.29, size: 2.8, speed: 1.35, phase: 5.1, driftSpeed: 0.008, tone: 'light', maxOpacity: 0.58 },
  { id: 's10', x: 0.74, y: 0.35, size: 3.2, speed: 1.05, phase: 1.4, driftSpeed: 0.01, tone: 'accent', maxOpacity: 0.66 },
  { id: 's11', x: 0.87, y: 0.27, size: 2.4, speed: 1.65, phase: 3.7, driftSpeed: 0.007, tone: 'white', maxOpacity: 0.52 },
  { id: 's12', x: 0.08, y: 0.54, size: 2.6, speed: 1.45, phase: 4.5, driftSpeed: 0.008, tone: 'light', maxOpacity: 0.58 },
  { id: 's13', x: 0.28, y: 0.60, size: 3.2, speed: 1.15, phase: 2.1, driftSpeed: 0.01, tone: 'accent', maxOpacity: 0.64 },
  { id: 's14', x: 0.51, y: 0.51, size: 2.2, speed: 1.75, phase: 0.4, driftSpeed: 0.006, tone: 'white', maxOpacity: 0.48 },
  { id: 's15', x: 0.70, y: 0.57, size: 2.8, speed: 1.25, phase: 3.4, driftSpeed: 0.009, tone: 'light', maxOpacity: 0.6 },
  { id: 's16', x: 0.89, y: 0.62, size: 3.0, speed: 1.1, phase: 1.2, driftSpeed: 0.009, tone: 'accent', maxOpacity: 0.62 },
  { id: 's17', x: 0.19, y: 0.79, size: 2.5, speed: 1.6, phase: 2.7, driftSpeed: 0.007, tone: 'white', maxOpacity: 0.52 },
  { id: 's18', x: 0.64, y: 0.82, size: 3.2, speed: 1.0, phase: 3.9, driftSpeed: 0.01, tone: 'light', maxOpacity: 0.64 },
];

function TwinklingStar({
  spec,
  color,
  width,
  height,
  clockSec,
}: {
  spec: StarSpec;
  color: string;
  width: number;
  height: number;
  clockSec: SharedValue<number>;
}) {
  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const twinkle = 0.5 + 0.5 * Math.sin(t * spec.speed + spec.phase);
    const yNorm = (((spec.y - t * spec.driftSpeed) % 1) + 1) % 1;
    const xOffset = Math.sin(t * 0.42 + spec.phase) * 6;
    return {
      transform: [
        { translateX: width * spec.x + xOffset },
        { translateY: height * yNorm },
        { scale: 0.65 + twinkle * 0.55 },
      ],
      opacity: spec.maxOpacity * (0.18 + twinkle * 0.82),
    };
  });

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

function RandomShootingStar({
  periodSec,
  offsetSec,
  seedOffset,
  color,
  width,
  height,
  clockSec,
  gradId,
}: {
  periodSec: number;
  offsetSec: number;
  seedOffset: number;
  color: string;
  width: number;
  height: number;
  clockSec: SharedValue<number>;
  gradId: string;
}) {
  const trailLen = 82;

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const shifted = clockSec.value + offsetSec;
    const cycleIdx = Math.floor(shifted / periodSec);
    const inCycle = shifted - cycleIdx * periodSec;
    const seed = cycleIdx * 13 + seedOffset;

    // Istante di avvio casuale dentro il ciclo (evita cadenza robotica)
    const startDelay = 0.4 + hashCycle(seed + 1) * (periodSec - 2.0);
    const activeDur = 0.95 + hashCycle(seed + 2) * 0.45;
    const localT = inCycle - startDelay;

    if (localT < 0 || localT > activeDur) {
      return {
        opacity: 0,
        transform: [{ translateX: -200 }, { translateY: -200 }],
      };
    }

    // Punto di partenza e direzione pseudo-casuali diversi ad ogni ciclo
    const goRight = hashCycle(seed + 3) > 0.5;
    const startXRatio = goRight
      ? 0.05 + hashCycle(seed + 4) * 0.45
      : 0.5 + hashCycle(seed + 4) * 0.45;
    const startYRatio = 0.06 + hashCycle(seed + 5) * 0.58;
    const travelDistX = (0.42 + hashCycle(seed + 6) * 0.34) * width * (goRight ? 1 : -1);
    const travelDistY = (0.14 + hashCycle(seed + 7) * 0.22) * height;
    const angleDeg = (Math.atan2(travelDistY, travelDistX) * 180) / Math.PI;

    const p = localT / activeDur;
    const ease = 1 - (1 - p) * (1 - p);
    const fade = p < 0.2 ? p / 0.2 : p > 0.7 ? (1 - p) / 0.3 : 1;
    const x = width * startXRatio + travelDistX * ease;
    const y = height * startYRatio + travelDistY * ease;

    return {
      opacity: fade * 0.8,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${angleDeg}deg` },
      ],
    };
  });

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: trailLen,
          height: 4,
        },
        animStyle,
      ]}
    >
      <Svg width={trailLen} height={4}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={color} stopOpacity="0" />
            <Stop offset="75%" stopColor={color} stopOpacity="0.68" />
            <Stop offset="100%" stopColor="#ffffff" stopOpacity="0.95" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="1" width={trailLen} height="2" rx="1" fill={`url(#${gradId})`} />
      </Svg>
    </Reanimated.View>
  );
}

function StardustBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const glowSize = Math.max(width * 1.05, 380);
  const resolveTone = (tone: StarSpec['tone']) => {
    if (tone === 'accent') return theme.accent;
    if (tone === 'light') return theme.light;
    return '#e2e8f0';
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        style={{
          position: 'absolute',
          top: -glowSize * 0.48,
          left: (width - glowSize) / 2,
          width: glowSize,
          height: glowSize,
        }}
      >
        <Svg width={glowSize} height={glowSize}>
          <Defs>
            <RadialGradient id="starTopGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.2" />
              <Stop offset="65%" stopColor={theme.accent} stopOpacity="0.05" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={glowSize / 2} cy={glowSize / 2} r={glowSize / 2} fill="url(#starTopGlow)" />
        </Svg>
      </View>

      {STARS.map((spec) => (
        <TwinklingStar
          key={spec.id}
          spec={spec}
          color={resolveTone(spec.tone)}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      ))}

      <RandomShootingStar
        periodSec={5.6}
        offsetSec={0.8}
        seedOffset={17}
        color={theme.light}
        width={width}
        height={height}
        clockSec={clockSec}
        gradId="shootGrad1"
      />
      <RandomShootingStar
        periodSec={7.9}
        offsetSec={3.9}
        seedOffset={53}
        color={theme.accent}
        width={width}
        height={height}
        clockSec={clockSec}
        gradId="shootGrad2"
      />
    </View>
  );
}

/**
 * 3. LUCCIOLE: 10 delicate luci organiche a tema (cerchi a doppio strato piatto,
 * zero shadow GPU) che danzano lentamente salendo lungo curve sinuose.
 */
interface FireflySpec {
  id: string;
  baseX: number;
  size: number;
  riseSpeed: number;
  swayFreq: number;
  swayAmp: number;
  pulseFreq: number;
  phase: number;
  colorKey: 'accent' | 'light' | 'contrast';
}

const FIREFLIES: FireflySpec[] = [
  { id: 'ff1', baseX: 0.12, size: 14, riseSpeed: 0.042, swayFreq: 0.65, swayAmp: 28, pulseFreq: 1.15, phase: 0.3, colorKey: 'accent' },
  { id: 'ff2', baseX: 0.28, size: 10, riseSpeed: 0.052, swayFreq: 0.8, swayAmp: 22, pulseFreq: 1.4, phase: 1.9, colorKey: 'light' },
  { id: 'ff3', baseX: 0.44, size: 16, riseSpeed: 0.036, swayFreq: 0.55, swayAmp: 34, pulseFreq: 0.95, phase: 3.4, colorKey: 'accent' },
  { id: 'ff4', baseX: 0.61, size: 11, riseSpeed: 0.048, swayFreq: 0.72, swayAmp: 26, pulseFreq: 1.3, phase: 4.8, colorKey: 'contrast' },
  { id: 'ff5', baseX: 0.78, size: 15, riseSpeed: 0.039, swayFreq: 0.6, swayAmp: 30, pulseFreq: 1.05, phase: 2.2, colorKey: 'light' },
  { id: 'ff6', baseX: 0.89, size: 10, riseSpeed: 0.055, swayFreq: 0.85, swayAmp: 20, pulseFreq: 1.5, phase: 5.5, colorKey: 'accent' },
  { id: 'ff7', baseX: 0.21, size: 12, riseSpeed: 0.045, swayFreq: 0.7, swayAmp: 24, pulseFreq: 1.2, phase: 6.1, colorKey: 'contrast' },
  { id: 'ff8', baseX: 0.52, size: 13, riseSpeed: 0.041, swayFreq: 0.62, swayAmp: 28, pulseFreq: 1.1, phase: 0.9, colorKey: 'light' },
  { id: 'ff9', baseX: 0.70, size: 11, riseSpeed: 0.05, swayFreq: 0.76, swayAmp: 25, pulseFreq: 1.35, phase: 4.1, colorKey: 'accent' },
  { id: 'ff10', baseX: 0.36, size: 9, riseSpeed: 0.058, swayFreq: 0.9, swayAmp: 18, pulseFreq: 1.6, phase: 2.8, colorKey: 'light' },
];

function DancingFirefly({
  spec,
  color,
  width,
  height,
  clockSec,
}: {
  spec: FireflySpec;
  color: string;
  width: number;
  height: number;
  clockSec: SharedValue<number>;
}) {
  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const cycleY = (((t * spec.riseSpeed + spec.phase * 0.16) % 1) + 1) % 1;
    const y = height * (1.06 - cycleY * 1.12);
    const x =
      width * spec.baseX +
      Math.sin(t * spec.swayFreq + spec.phase) * spec.swayAmp +
      Math.cos(t * spec.swayFreq * 0.5 + spec.phase) * (spec.swayAmp * 0.4);
    const edgeFade =
      cycleY < 0.12 ? cycleY / 0.12 : cycleY > 0.86 ? (1 - cycleY) / 0.14 : 1;
    const glow = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * spec.pulseFreq + spec.phase));
    return {
      transform: [
        { translateX: x - spec.size / 2 },
        { translateY: y - spec.size / 2 },
        { scale: 0.8 + glow * 0.35 },
      ],
      opacity: edgeFade * glow * 0.72,
    };
  });

  const coreSize = Math.max(3, Math.round(spec.size * 0.32));

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: `${color}26`,
          alignItems: 'center',
          justifyContent: 'center',
        },
        animStyle,
      ]}
    >
      <View
        style={{
          width: coreSize,
          height: coreSize,
          borderRadius: coreSize / 2,
          backgroundColor: color,
        }}
      />
    </Reanimated.View>
  );
}

function FirefliesBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const bottomGlowW = Math.max(width * 1.25, 440);
  const bottomGlowH = Math.max(height * 0.34, 240);
  const resolveColor = (k: FireflySpec['colorKey']) => {
    if (k === 'accent') return theme.accent;
    if (k === 'light') return theme.light;
    return theme.routeContrast.accent;
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Lieve bagliore caldo dal basso da cui salgono le lucciole */}
      <View
        style={{
          position: 'absolute',
          bottom: -bottomGlowH * 0.45,
          left: (width - bottomGlowW) / 2,
          width: bottomGlowW,
          height: bottomGlowH,
        }}
      >
        <Svg width={bottomGlowW} height={bottomGlowH}>
          <Defs>
            <RadialGradient id="fireflyBottomGlow" cx="50%" cy="60%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.24" />
              <Stop offset="60%" stopColor={theme.accent} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={bottomGlowW / 2}
            cy={bottomGlowH / 2}
            rx={bottomGlowW * 0.5}
            ry={bottomGlowH * 0.5}
            fill="url(#fireflyBottomGlow)"
          />
        </Svg>
      </View>

      {FIREFLIES.map((spec) => (
        <DancingFirefly
          key={spec.id}
          spec={spec}
          color={resolveColor(spec.colorKey)}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      ))}
    </View>
  );
}

/**
 * 4. BUCO NERO (Gargantua / Singolarità realistica):
 * - Lente gravitazionale doppia (arco superiore + arco inferiore piegato dalla gravità)
 * - Disco di accrescimento multi-banda inclinato con asimmetria Doppler relativistica
 * - Orizzonte degli eventi nero puro (#040508) con sottile anello fotonico
 * - Fascia anteriore del disco che passa DAVANTI alla sfera nera (vero effetto 3D)
 * - 8 particelle di materia in orbita ellittica + 8 stelle lontane (zero shadow GPU-heavy)
 */
interface OrbitParticleSpec {
  id: string;
  radiusXFactor: number;
  radiusYFactor: number;
  speed: number;
  phase: number;
  size: number;
  tone: 'light' | 'accent' | 'white';
}

const ORBIT_PARTICLES: OrbitParticleSpec[] = [
  { id: 'op1', radiusXFactor: 0.42, radiusYFactor: 0.14, speed: 0.65, phase: 0.0, size: 3.5, tone: 'light' },
  { id: 'op2', radiusXFactor: 0.36, radiusYFactor: 0.12, speed: 0.85, phase: 1.1, size: 2.8, tone: 'white' },
  { id: 'op3', radiusXFactor: 0.48, radiusYFactor: 0.16, speed: 0.52, phase: 2.2, size: 3.2, tone: 'accent' },
  { id: 'op4', radiusXFactor: 0.31, radiusYFactor: 0.10, speed: 1.05, phase: 3.4, size: 2.5, tone: 'light' },
  { id: 'op5', radiusXFactor: 0.44, radiusYFactor: 0.15, speed: 0.6, phase: 4.3, size: 3.0, tone: 'white' },
  { id: 'op6', radiusXFactor: 0.38, radiusYFactor: 0.13, speed: 0.78, phase: 5.2, size: 3.4, tone: 'accent' },
  { id: 'op7', radiusXFactor: 0.52, radiusYFactor: 0.18, speed: 0.44, phase: 1.8, size: 2.6, tone: 'light' },
  { id: 'op8', radiusXFactor: 0.34, radiusYFactor: 0.11, speed: 0.92, phase: 3.9, size: 2.8, tone: 'accent' },
];

function OrbitingMatterParticle({
  spec,
  color,
  cx,
  cy,
  diskW,
  tiltRad,
  clockSec,
}: {
  spec: OrbitParticleSpec;
  color: string;
  cx: number;
  cy: number;
  diskW: number;
  tiltRad: number;
  clockSec: SharedValue<number>;
}) {
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);

  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const angle = clockSec.value * spec.speed + spec.phase;
    const lx = Math.cos(angle) * diskW * spec.radiusXFactor;
    const ly = Math.sin(angle) * diskW * spec.radiusYFactor;
    const rx = lx * cosTilt - ly * sinTilt;
    const ry = lx * sinTilt + ly * cosTilt;
    // Le particelle davanti al disco (sin > 0) sono più luminose, dietro più attenuate
    const depth = 0.5 + 0.5 * Math.sin(angle);
    return {
      transform: [
        { translateX: cx + rx - spec.size / 2 },
        { translateY: cy + ry - spec.size / 2 },
        { scale: 0.7 + depth * 0.5 },
      ],
      opacity: 0.18 + depth * 0.68,
    };
  });

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

const BH_BG_STARS = [
  { x: 0.10, y: 0.14, r: 1.4, o: 0.45 },
  { x: 0.84, y: 0.16, r: 1.6, o: 0.5 },
  { x: 0.18, y: 0.68, r: 1.3, o: 0.4 },
  { x: 0.88, y: 0.62, r: 1.5, o: 0.45 },
  { x: 0.28, y: 0.22, r: 1.1, o: 0.35 },
  { x: 0.76, y: 0.78, r: 1.4, o: 0.4 },
  { x: 0.08, y: 0.44, r: 1.2, o: 0.36 },
  { x: 0.92, y: 0.36, r: 1.3, o: 0.42 },
];

function BlackHoleBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const cx = width * 0.5;
  const cy = height * 0.42;
  const stageSize = Math.min(width * 1.16, 460);
  const half = stageSize / 2;
  const diskW = stageSize * 0.98;
  const tiltDeg = -16;
  const tiltRad = (tiltDeg * Math.PI) / 180;

  // Lente gravitazionale (arco di Einstein superiore + inferiore) con leggero respiro
  const lensingStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const pulse = 0.97 + Math.sin(t * 0.55) * 0.035;
    const wobble = tiltDeg + Math.sin(t * 0.36) * 2.2;
    return {
      transform: [{ rotate: `${wobble}deg` }, { scale: pulse }],
      opacity: 0.84 + Math.sin(t * 0.55) * 0.14,
    };
  });

  // Banda interna di plasma che ruota più velocemente sul piano del disco (effetto Doppler)
  const plasmaSwirlStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const wobble = tiltDeg + Math.sin(t * 0.36) * 2.2;
    const shiftX = Math.sin(t * 0.75) * 6;
    const scX = 1 + Math.sin(t * 0.6) * 0.035;
    return {
      transform: [
        { rotate: `${wobble}deg` },
        { translateX: shiftX },
        { scaleX: scX },
      ],
      opacity: 0.8 + Math.cos(t * 0.75) * 0.16,
    };
  });

  const resolveTone = (tone: OrbitParticleSpec['tone']) => {
    if (tone === 'light') return theme.light;
    if (tone === 'accent') return theme.accent;
    return '#f8fafc';
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Campo stellare remoto statico (1 solo SVG, costo GPU zero) */}
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {BH_BG_STARS.map((st, idx) => (
          <Circle
            key={`bhs_${idx}`}
            cx={width * st.x}
            cy={height * st.y}
            r={st.r}
            fill={idx % 3 === 0 ? theme.light : '#e2e8f0'}
            fillOpacity={st.o}
          />
        ))}
      </Svg>

      {/* Strato 1: Lente gravitazionale doppia (arco superiore + inferiore) + disco posteriore */}
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: stageSize,
            height: stageSize,
            left: cx - half,
            top: cy - half,
          },
          lensingStyle,
        ]}
      >
        <Svg width={stageSize} height={stageSize} viewBox="0 0 400 400">
          <Defs>
            {/* Bagliore gravitazionale diffuso */}
            <RadialGradient id="bhOuterGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#000000" stopOpacity="0" />
              <Stop offset="26%" stopColor={theme.light} stopOpacity="0.28" />
              <Stop offset="40%" stopColor={theme.accent} stopOpacity="0.16" />
              <Stop offset="68%" stopColor={theme.primary} stopOpacity="0.07" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
            {/* Arco gravitazionale superiore (luce del lato posteriore piegata sopra l'ombra) */}
            <LinearGradient id="bhLensArcTop" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0" />
              <Stop offset="24%" stopColor={theme.light} stopOpacity="0.48" />
              <Stop offset="50%" stopColor="#ffffff" stopOpacity="0.52" />
              <Stop offset="76%" stopColor={theme.accent} stopOpacity="0.3" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </LinearGradient>
            {/* Arco gravitazionale inferiore (immagine secondaria piegata sotto) */}
            <LinearGradient id="bhLensArcBot" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0" />
              <Stop offset="30%" stopColor={theme.accent} stopOpacity="0.26" />
              <Stop offset="50%" stopColor={theme.light} stopOpacity="0.32" />
              <Stop offset="75%" stopColor={theme.primary} stopOpacity="0.18" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </LinearGradient>
            {/* Disco posteriore con asimmetria Doppler (sinistra più luminosa) */}
            <LinearGradient id="bhBackDisk" x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0" />
              <Stop offset="22%" stopColor={theme.light} stopOpacity="0.45" />
              <Stop offset="48%" stopColor={theme.accent} stopOpacity="0.24" />
              <Stop offset="80%" stopColor={theme.primary} stopOpacity="0.16" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {/* Alone diffuso */}
          <Circle cx="200" cy="200" r="196" fill="url(#bhOuterGlow)" />

          {/* Arco di Einstein superiore (lensing gravitazionale sopra l'orizzonte) */}
          <Path
            d="M 118,200 A 82,82 0 0 1 282,200"
            fill="none"
            stroke="url(#bhLensArcTop)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <Path
            d="M 130,200 A 70,70 0 0 1 270,200"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.26"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Arco di Einstein inferiore (lensing secondario sotto l'orizzonte) */}
          <Path
            d="M 124,202 A 76,74 0 0 0 276,202"
            fill="none"
            stroke="url(#bhLensArcBot)"
            strokeWidth="8"
            strokeLinecap="round"
          />

          {/* Metà posteriore del disco di accrescimento */}
          <Path
            d="M 24,200 A 176,38 0 0 1 376,200"
            fill="none"
            stroke="url(#bhBackDisk)"
            strokeWidth="18"
            strokeLinecap="round"
          />

          {/* Orizzonte degli eventi (sfera d'ombra nera pura con sottile anello fotonico) */}
          <Circle cx="200" cy="200" r="64" fill="#040508" />
          <Circle
            cx="200"
            cy="200"
            r="64.8"
            fill="none"
            stroke={theme.light}
            strokeOpacity="0.48"
            strokeWidth="1.4"
          />
          <Circle
            cx="200"
            cy="200"
            r="68"
            fill="none"
            stroke={theme.accent}
            strokeOpacity="0.18"
            strokeWidth="2.5"
          />
        </Svg>
      </Reanimated.View>

      {/* Strato 2: Fascia anteriore del disco di accrescimento (passa DAVANTI alla sfera nera -> vero 3D!) */}
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: stageSize,
            height: stageSize,
            left: cx - half,
            top: cy - half,
          },
          plasmaSwirlStyle,
        ]}
      >
        <Svg width={stageSize} height={stageSize} viewBox="0 0 400 400">
          <Defs>
            {/* Doppler relativistico: lato sinistro caldo/brillante verso l'osservatore, destro più rosso/scuro */}
            <LinearGradient id="bhFrontDiskOuter" x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0" />
              <Stop offset="20%" stopColor={theme.light} stopOpacity="0.55" />
              <Stop offset="42%" stopColor="#ffffff" stopOpacity="0.45" />
              <Stop offset="68%" stopColor={theme.accent} stopOpacity="0.28" />
              <Stop offset="90%" stopColor={theme.primary} stopOpacity="0.1" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="bhFrontDiskCore" x1="0" y1="0.5" x2="1" y2="0.5">
              <Stop offset="0%" stopColor={theme.light} stopOpacity="0" />
              <Stop offset="28%" stopColor="#ffffff" stopOpacity="0.62" />
              <Stop offset="55%" stopColor={theme.light} stopOpacity="0.42" />
              <Stop offset="85%" stopColor={theme.accent} stopOpacity="0.12" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {/* Fascia ampia anteriore */}
          <Path
            d="M 22,199 A 178,42 0 0 0 378,199"
            fill="none"
            stroke="url(#bhFrontDiskOuter)"
            strokeWidth="16"
            strokeLinecap="round"
          />
          {/* Filamento luminoso centrale che taglia davanti all'ombra nera */}
          <Path
            d="M 48,199 A 152,32 0 0 0 352,199"
            fill="none"
            stroke="url(#bhFrontDiskCore)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Striature sottili di plasma */}
          <Path
            d="M 74,200 A 126,24 0 0 0 326,200"
            fill="none"
            stroke={theme.light}
            strokeOpacity="0.3"
            strokeWidth="1.4"
            strokeDasharray="18 10 8 14"
            strokeLinecap="round"
          />
        </Svg>
      </Reanimated.View>

      {/* Particelle di materia in orbita ellittica davanti/dietro l'orizzonte degli eventi */}
      {ORBIT_PARTICLES.map((spec) => (
        <OrbitingMatterParticle
          key={spec.id}
          spec={spec}
          color={resolveTone(spec.tone)}
          cx={cx}
          cy={cy}
          diskW={diskW}
          tiltRad={tiltRad}
          clockSec={clockSec}
        />
      ))}
    </View>
  );
}

/**
 * 6. ASTROLABIO / COSTELLAZIONI: geometria celeste artistica in doppia rotazione lenta
 * (solo 2 SVG vettoriali ruotati su GPU, leggerissimo ed elegante).
 */
function ConstellationBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const wheelSize = Math.min(width * 1.18, 520);
  const cx = width * 0.5;
  const cy = height * 0.44;
  const half = wheelSize / 2;

  const outerStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    return {
      transform: [
        { rotate: `${(t * 3.2) % 360}deg` },
        { scale: 0.98 + Math.sin(t * 0.35) * 0.03 },
      ],
      opacity: 0.72 + Math.sin(t * 0.4) * 0.14,
    };
  });

  const innerStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    return {
      transform: [{ rotate: `${(-(t * 5.4)) % 360}deg` }],
      opacity: 0.68 + Math.cos(t * 0.45) * 0.16,
    };
  });

  // Coordinate fisse su canvas 400x400 per linee e nodi della costellazione esterna
  const outerNodes = [
    [200, 32],
    [322, 86],
    [364, 204],
    [312, 324],
    [194, 368],
    [78, 314],
    [38, 192],
    [92, 76],
  ];

  const innerNodes = [
    [200, 96],
    [286, 152],
    [274, 258],
    [186, 304],
    [114, 242],
    [128, 140],
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Alone celeste soffuso al centro */}
      <View
        style={{
          position: 'absolute',
          width: wheelSize,
          height: wheelSize,
          left: cx - half,
          top: cy - half,
        }}
      >
        <Svg width={wheelSize} height={wheelSize}>
          <Defs>
            <RadialGradient id="astroGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.18" />
              <Stop offset="65%" stopColor={theme.accent} stopOpacity="0.04" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={half} cy={half} r={half} fill="url(#astroGlow)" />
        </Svg>
      </View>

      {/* Anello astrolabio esterno */}
      <Reanimated.View
        style={[
          styles.abs,
          { width: wheelSize, height: wheelSize, left: cx - half, top: cy - half },
          outerStyle,
        ]}
      >
        <Svg width={wheelSize} height={wheelSize} viewBox="0 0 400 400">
          <Circle
            cx="200"
            cy="200"
            r="168"
            fill="none"
            stroke={theme.accent}
            strokeOpacity="0.18"
            strokeWidth="1"
            strokeDasharray="4 8"
          />
          <Circle
            cx="200"
            cy="200"
            r="134"
            fill="none"
            stroke={theme.primary}
            strokeOpacity="0.22"
            strokeWidth="0.9"
          />
          {outerNodes.map(([x1, y1], idx) => {
            const [x2, y2] = outerNodes[(idx + 1) % outerNodes.length];
            const [x3, y3] = outerNodes[(idx + 3) % outerNodes.length];
            return (
              <React.Fragment key={`on_${idx}`}>
                <Line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={theme.light}
                  strokeOpacity="0.14"
                  strokeWidth="0.8"
                />
                {idx % 2 === 0 && (
                  <Line
                    x1={x1}
                    y1={y1}
                    x2={x3}
                    y2={y3}
                    stroke={theme.accent}
                    strokeOpacity="0.1"
                    strokeWidth="0.7"
                  />
                )}
                <Circle cx={x1} cy={y1} r={idx % 2 === 0 ? 3 : 2.1} fill={theme.light} fillOpacity="0.55" />
              </React.Fragment>
            );
          })}
        </Svg>
      </Reanimated.View>

      {/* Anello interno contro-rotante */}
      <Reanimated.View
        style={[
          styles.abs,
          { width: wheelSize, height: wheelSize, left: cx - half, top: cy - half },
          innerStyle,
        ]}
      >
        <Svg width={wheelSize} height={wheelSize} viewBox="0 0 400 400">
          <Circle
            cx="200"
            cy="200"
            r="96"
            fill="none"
            stroke={theme.routeContrast.accent}
            strokeOpacity="0.16"
            strokeWidth="1"
            strokeDasharray="2 6"
          />
          {innerNodes.map(([x1, y1], idx) => {
            const [x2, y2] = innerNodes[(idx + 1) % innerNodes.length];
            return (
              <React.Fragment key={`in_${idx}`}>
                <Line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={theme.accent}
                  strokeOpacity="0.18"
                  strokeWidth="0.85"
                />
                <Circle cx={x1} cy={y1} r="2.4" fill={theme.accent} fillOpacity="0.6" />
              </React.Fragment>
            );
          })}
        </Svg>
      </Reanimated.View>
    </View>
  );
}

/**
 * 7. PETALI (Arte giapponese / Ukiyo-e): 12 petali stilizzati che scendono portati
 * dolcemente dal vento con oscillazione sinusoidale e rotazione morbida.
 */
interface PetalSpec {
  id: string;
  startX: number;
  size: number;
  fallSpeed: number;
  windDrift: number;
  swayFreq: number;
  swayAmp: number;
  spinSpeed: number;
  phase: number;
  tone: 'light' | 'accent' | 'soft';
}

const PETALS: PetalSpec[] = [
  { id: 'pk1', startX: 0.12, size: 13, fallSpeed: 0.048, windDrift: 0.24, swayFreq: 1.1, swayAmp: 22, spinSpeed: 28, phase: 0.2, tone: 'light' },
  { id: 'pk2', startX: 0.30, size: 10, fallSpeed: 0.058, windDrift: 0.20, swayFreq: 1.35, swayAmp: 18, spinSpeed: -36, phase: 1.4, tone: 'soft' },
  { id: 'pk3', startX: 0.48, size: 14, fallSpeed: 0.042, windDrift: 0.28, swayFreq: 0.95, swayAmp: 26, spinSpeed: 22, phase: 2.7, tone: 'accent' },
  { id: 'pk4', startX: 0.66, size: 11, fallSpeed: 0.052, windDrift: 0.22, swayFreq: 1.2, swayAmp: 20, spinSpeed: -30, phase: 3.9, tone: 'light' },
  { id: 'pk5', startX: 0.84, size: 12, fallSpeed: 0.046, windDrift: 0.26, swayFreq: 1.05, swayAmp: 24, spinSpeed: 32, phase: 5.1, tone: 'soft' },
  { id: 'pk6', startX: 0.04, size: 9, fallSpeed: 0.062, windDrift: 0.18, swayFreq: 1.45, swayAmp: 16, spinSpeed: -40, phase: 6.2, tone: 'accent' },
  { id: 'pk7', startX: 0.22, size: 13, fallSpeed: 0.044, windDrift: 0.25, swayFreq: 1.0, swayAmp: 24, spinSpeed: 26, phase: 7.4, tone: 'soft' },
  { id: 'pk8', startX: 0.40, size: 10, fallSpeed: 0.055, windDrift: 0.21, swayFreq: 1.3, swayAmp: 19, spinSpeed: -34, phase: 8.6, tone: 'light' },
  { id: 'pk9', startX: 0.58, size: 12, fallSpeed: 0.05, windDrift: 0.23, swayFreq: 1.15, swayAmp: 21, spinSpeed: 30, phase: 4.5, tone: 'accent' },
  { id: 'pk10', startX: 0.76, size: 14, fallSpeed: 0.04, windDrift: 0.27, swayFreq: 0.9, swayAmp: 27, spinSpeed: -24, phase: 0.9, tone: 'light' },
  { id: 'pk11', startX: 0.92, size: 10, fallSpeed: 0.057, windDrift: 0.19, swayFreq: 1.25, swayAmp: 18, spinSpeed: 35, phase: 2.1, tone: 'soft' },
  { id: 'pk12', startX: 0.50, size: 11, fallSpeed: 0.049, windDrift: 0.22, swayFreq: 1.12, swayAmp: 22, spinSpeed: -28, phase: 5.8, tone: 'accent' },
];

function DriftingPetal({
  spec,
  color,
  width,
  height,
  clockSec,
}: {
  spec: PetalSpec;
  color: string;
  width: number;
  height: number;
  clockSec: SharedValue<number>;
}) {
  const animStyle = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    const progress = (((t * spec.fallSpeed + spec.phase * 0.13) % 1) + 1) % 1;
    const y = -28 + progress * (height + 56);
    const xBase = (((spec.startX + progress * spec.windDrift) % 1.15) - 0.07) * width;
    const x = xBase + Math.sin(t * spec.swayFreq + spec.phase) * spec.swayAmp;
    const rot = (t * spec.spinSpeed + spec.phase * 45) % 360;
    const flutter = 0.55 + 0.45 * Math.abs(Math.cos(t * (spec.swayFreq * 0.8) + spec.phase));
    const fade =
      progress < 0.08 ? progress / 0.08 : progress > 0.88 ? (1 - progress) / 0.12 : 1;
    return {
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${rot}deg` },
        { scaleX: flutter },
      ],
      opacity: fade * 0.42,
    };
  });

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: spec.size,
          height: spec.size * 1.35,
        },
        animStyle,
      ]}
    >
      <Svg width={spec.size} height={spec.size * 1.35} viewBox="0 0 20 27">
        <Path
          d="M10,1 C16,7 19,16 10,26 C1,16 4,7 10,1 Z"
          fill={color}
        />
      </Svg>
    </Reanimated.View>
  );
}

function SakuraBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const glowSize = Math.max(width * 1.1, 400);
  const resolveTone = (tone: PetalSpec['tone']) => {
    if (tone === 'light') return theme.light;
    if (tone === 'accent') return theme.accent;
    return '#f1f5f9';
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        style={{
          position: 'absolute',
          top: -glowSize * 0.46,
          right: -glowSize * 0.2,
          width: glowSize,
          height: glowSize,
        }}
      >
        <Svg width={glowSize} height={glowSize}>
          <Defs>
            <RadialGradient id="sakuraMoonGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.24" />
              <Stop offset="60%" stopColor={theme.light} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={glowSize / 2} cy={glowSize / 2} r={glowSize / 2} fill="url(#sakuraMoonGlow)" />
        </Svg>
      </View>

      {PETALS.map((spec) => (
        <DriftingPetal
          key={spec.id}
          spec={spec}
          color={resolveTone(spec.tone)}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      ))}
    </View>
  );
}

/**
 * 8. PRISMA (Arte astratta / Bauhaus): 3 grandi sfaccettature geometriche traslucide
 * che slittano e ruotano lentamente creando rifrazioni cromatiche eleganti.
 */
function PrismBackground({ theme, width, height, clockSec }: PresetLayerProps) {
  const facetSize = Math.max(width * 0.95, 360);

  const f1Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    return {
      transform: [
        { translateX: Math.sin(t * 0.28) * width * 0.14 },
        { translateY: Math.cos(t * 0.22) * height * 0.06 },
        { rotate: `${12 + Math.sin(t * 0.18) * 14}deg` },
      ],
      opacity: 0.72 + Math.sin(t * 0.36) * 0.2,
    };
  });

  const f2Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    return {
      transform: [
        { translateX: Math.cos(t * 0.25 + 1.5) * width * 0.16 },
        { translateY: Math.sin(t * 0.3 + 0.7) * height * 0.08 },
        { rotate: `${-24 + Math.cos(t * 0.21) * 16}deg` },
      ],
      opacity: 0.65 + Math.cos(t * 0.32 + 1.1) * 0.22,
    };
  });

  const f3Style = useAnimatedStyle(() => {
    'worklet';
    const t = clockSec.value;
    return {
      transform: [
        { translateX: Math.sin(t * 0.21 + 2.8) * width * 0.12 },
        { translateY: Math.cos(t * 0.26 + 2.0) * height * 0.07 },
        { rotate: `${38 + Math.sin(t * 0.16 + 1.2) * 12}deg` },
      ],
      opacity: 0.6 + Math.sin(t * 0.29 + 2.2) * 0.2,
    };
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Sfaccettatura triangolare superiore */}
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: facetSize,
            height: facetSize,
            top: -facetSize * 0.2,
            left: -facetSize * 0.2,
          },
          f1Style,
        ]}
      >
        <Svg width={facetSize} height={facetSize} viewBox="0 0 300 300">
          <Defs>
            <LinearGradient id="prismG1" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.28" />
              <Stop offset="100%" stopColor={theme.accent} stopOpacity="0.02" />
            </LinearGradient>
          </Defs>
          <Polygon
            points="150,15 285,245 15,245"
            fill="url(#prismG1)"
            stroke={theme.light}
            strokeOpacity="0.12"
            strokeWidth="1"
          />
        </Svg>
      </Reanimated.View>

      {/* Sfaccettatura romboidale centrale */}
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: facetSize * 0.88,
            height: facetSize * 0.88,
            top: height * 0.28,
            right: -facetSize * 0.26,
          },
          f2Style,
        ]}
      >
        <Svg width={facetSize * 0.88} height={facetSize * 0.88} viewBox="0 0 300 300">
          <Defs>
            <LinearGradient id="prismG2" x1="1" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={theme.accent} stopOpacity="0.22" />
              <Stop offset="100%" stopColor={theme.routeContrast.accent} stopOpacity="0.03" />
            </LinearGradient>
          </Defs>
          <Polygon
            points="150,12 288,150 150,288 12,150"
            fill="url(#prismG2)"
            stroke={theme.accent}
            strokeOpacity="0.14"
            strokeWidth="1"
          />
        </Svg>
      </Reanimated.View>

      {/* Sfaccettatura inferiore */}
      <Reanimated.View
        style={[
          styles.abs,
          {
            width: facetSize * 0.9,
            height: facetSize * 0.9,
            bottom: -facetSize * 0.25,
            left: width * 0.08,
          },
          f3Style,
        ]}
      >
        <Svg width={facetSize * 0.9} height={facetSize * 0.9} viewBox="0 0 300 300">
          <Defs>
            <LinearGradient id="prismG3" x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0%" stopColor={theme.routeContrast.accent} stopOpacity="0.18" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0.02" />
            </LinearGradient>
          </Defs>
          <Polygon
            points="150,20 278,112 230,268 70,268 22,112"
            fill="url(#prismG3)"
            stroke={theme.routeContrast.accent}
            strokeOpacity="0.12"
            strokeWidth="1"
          />
        </Svg>
      </Reanimated.View>
    </View>
  );
}

export const DynamicThemedBackground: React.FC<{
  overridePreset?: DynamicBackgroundPreset;
}> = ({ overridePreset }) => {
  const { theme, dynamicBackground } = useTheme();
  const preset = overridePreset ?? dynamicBackground;
  const isFocused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const [isAppActive, setIsAppActive] = useState(
    () => AppState.currentState === 'active',
  );
  const [reduceMotion, setReduceMotion] = useState(false);

  const clockSec = GLOBAL_CLOCK_SEC;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setIsAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  const shouldAnimate = preset !== 'off' && isFocused && isAppActive && !reduceMotion;

  // Solo la tab focalizzata fa avanzare l'unico SharedValue globale sul UI thread;
  // tutte le altre tab lo condividono fisicamente in memoria e si ritrovano già sincronizzate al Frame 0.
  const frameCallback = useFrameCallback((frameInfo) => {
    'worklet';
    const dt = frameInfo.timeSincePreviousFrame;
    if (dt !== null && dt > 0 && dt < 200) {
      GLOBAL_CLOCK_SEC.set((prev) => prev + dt / 1000);
    }
  }, false);

  useEffect(() => {
    frameCallback.setActive(shouldAnimate);
  }, [shouldAnimate, frameCallback]);

  if (preset === 'off') {
    return null;
  }

  return (
    <View style={styles.root} pointerEvents="none">
      {preset === 'aurora' && (
        <AuroraBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'stardust' && (
        <StardustBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'fireflies' && (
        <FirefliesBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'blackhole' && (
        <BlackHoleBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'constellation' && (
        <ConstellationBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'sakura' && (
        <SakuraBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
      {preset === 'prism' && (
        <PrismBackground
          theme={theme}
          width={width}
          height={height}
          clockSec={clockSec}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    zIndex: 0,
  },
  abs: {
    position: 'absolute',
  },
});
