import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { DismissibleModal } from './DismissibleModal';
import { eventTimeParts } from '../data/quote';
import { useTheme } from '../theme/ThemeContext';
import { glassPanel } from '../theme/glass';
import type { ThemeColors } from '../theme/tokens';

const timeFields = [
  { key: 'hour', label: 'Hora', limit: 23 },
  { key: 'minute', label: 'Minuto', limit: 59 },
] as const;
const padTime = (value: number) => String(value).padStart(2, '0');
const dialSize = 248;
const dialCenter = dialSize / 2;
const outerRadius = 100;
const innerRadius = 64;
const markSize = 32;
type TimePart = (typeof timeFields)[number]['key'];

function dialPoint(angle: number, radius: number) {
  const radians = angle * Math.PI / 180;
  return { x: dialCenter + Math.sin(radians) * radius, y: dialCenter - Math.cos(radians) * radius };
}

function timeNumber(value: string, limit: number): number | null {
  if (!/^\d{1,2}$/.test(value) || Number(value) > limit) return null;
  return Number(value);
}

function valueAtPoint(part: TimePart, x: number, y: number): number | null {
  const dx = x - dialCenter;
  const dy = y - dialCenter;
  const distance = Math.hypot(dx, dy);
  if (distance < 24 || distance > dialCenter) return null;
  const degrees = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  if (part === 'minute') return Math.round(degrees / 6) % 60;
  const index = Math.round(degrees / 30) % 12;
  const inner = distance < (innerRadius + outerRadius) / 2;
  if (inner) return index === 0 ? 0 : index + 12;
  return index === 0 ? 12 : index;
}

export function EventTimePicker({ value, onSelect, onClose }: {
  value: string; onSelect: (value: string) => void; onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [parts, setParts] = useState(() => {
    const time = eventTimeParts(value);
    return { hour: padTime(time?.hour ?? 12), minute: padTime(time?.minute ?? 0) };
  });
  const [activePart, setActivePart] = useState<TimePart>('hour');
  const [typing, setTyping] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const dial = useRef<ComponentRef<typeof View>>(null);
  const drag = useRef<{ origin?: { x: number; y: number }; lastValue: number | null } | null>(null);
  const suppressDialClick = useRef(false);
  const hour = timeNumber(parts.hour, 23);
  const minute = timeNumber(parts.minute, 59);
  const selected = activePart === 'hour' ? hour : minute;
  const angle = selected === null ? 0 : selected * (activePart === 'hour' ? 30 : 6);
  const radius = activePart === 'hour' && (selected === 0 || (selected ?? 0) > 12) ? innerRadius : outerRadius;
  const marks = Array.from({ length: activePart === 'hour' ? 24 : 12 }, (_, index) => activePart === 'hour' ? index : index * 5);
  const [handAngle] = useState(() => new Animated.Value(angle));
  const [handRadius] = useState(() => new Animated.Value(radius));
  const [faceOpacity] = useState(() => new Animated.Value(1));
  const previousTarget = useRef(angle);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (active) setReduceMotion(enabled); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const target = angle + 360 * Math.round((previousTarget.current - angle) / 360);
    previousTarget.current = target;
    if (reduceMotion) {
      handAngle.setValue(target);
      handRadius.setValue(radius);
      return;
    }
    const timing = { duration: drag.current ? 60 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: false };
    const movement = Animated.parallel([
      Animated.timing(handAngle, { ...timing, toValue: target }),
      Animated.timing(handRadius, { ...timing, toValue: radius }),
    ]);
    movement.start();
    return () => movement.stop();
  }, [angle, radius, handAngle, handRadius, reduceMotion]);

  useEffect(() => {
    faceOpacity.setValue(reduceMotion ? 1 : 0.45);
    if (reduceMotion) return;
    const fade = Animated.timing(faceOpacity, { toValue: 1, duration: 150, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [activePart, faceOpacity, reduceMotion]);

  const choose = useCallback((value: number, finish: boolean) => {
    const text = padTime(value);
    setParts((current) => current[activePart] === text ? current : { ...current, [activePart]: text });
    if (finish && activePart === 'hour') setActivePart('minute');
  }, [activePart]);

  function moveNativeDrag(pageX: number, pageY: number) {
    const session = drag.current;
    if (!session?.origin) return;
    const value = valueAtPoint(activePart, pageX - session.origin.x, pageY - session.origin.y);
    if (value === null || value === session.lastValue) return;
    session.lastValue = value;
    choose(value, false);
  }

  function startNativeDrag({ nativeEvent }: GestureResponderEvent) {
    const session: NonNullable<typeof drag.current> = { lastValue: null };
    drag.current = session;
    const { pageX, pageY } = nativeEvent;
    dial.current?.measure((_x, _y, _width, _height, originX, originY) => {
      if (drag.current !== session) return;
      session.origin = { x: originX, y: originY };
      moveNativeDrag(pageX, pageY);
    });
  }

  function finishNativeDrag({ nativeEvent }: GestureResponderEvent) {
    moveNativeDrag(nativeEvent.pageX, nativeEvent.pageY);
    const value = drag.current?.lastValue;
    drag.current = null;
    if (value != null) choose(value, true);
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typing || !dial.current) return;
    const element = dial.current as unknown as HTMLElement;
    let pointer: { id: number; x: number; y: number } | null = null;
    const previousTouchAction = element.style.touchAction;
    element.style.touchAction = 'none';

    function valueFromEvent(event: MouseEvent) {
      const bounds = element.getBoundingClientRect();
      return valueAtPoint(activePart, event.clientX - bounds.left, event.clientY - bounds.top);
    }

    function start(event: PointerEvent) {
      if (event.button !== 0 || pointer) return;
      suppressDialClick.current = false;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
    function move(event: PointerEvent) {
      if (!pointer || pointer.id !== event.pointerId) return;
      if (!drag.current) {
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) <= 4) return;
        drag.current = { lastValue: null };
        element.setPointerCapture(event.pointerId);
      }
      const value = valueFromEvent(event);
      if (value === null || value === drag.current.lastValue) return;
      drag.current.lastValue = value;
      choose(value, false);
    }
    function finish(event: PointerEvent) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const value = drag.current?.lastValue;
      const dragged = drag.current !== null;
      pointer = null;
      drag.current = null;
      if (!dragged) return;
      suppressDialClick.current = true;
      if (event.type === 'pointerup' && value != null) choose(value, true);
    }
    function selectFromClick(event: MouseEvent) {
      // Keyboard and assistive clicks still activate the numbered buttons.
      if (event.detail === 0) return;
      event.stopPropagation();
      const dragged = suppressDialClick.current;
      suppressDialClick.current = false;
      if (dragged) return;
      const value = valueFromEvent(event);
      if (value !== null) choose(value, true);
    }
    element.addEventListener('pointerdown', start);
    element.addEventListener('click', selectFromClick, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      drag.current = null;
      element.style.touchAction = previousTouchAction;
      element.removeEventListener('pointerdown', start);
      element.removeEventListener('click', selectFromClick, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [activePart, choose, typing]);

  function step(part: TimePart, limit: number, offset: number) {
    setParts((current) => {
      const value = timeNumber(current[part], limit);
      const next = value === null ? (offset > 0 ? 0 : limit) : (value + offset + limit + 1) % (limit + 1);
      return { ...current, [part]: padTime(next) };
    });
  }

  function select() {
    if (hour === null || minute === null) return;
    const time = `${padTime(hour)}:${padTime(minute)}`;
    if (!eventTimeParts(time)) return;
    onSelect(time);
    onClose();
  }

  return <DismissibleModal animationType={reduceMotion ? 'none' : 'fade'} onClose={onClose}>
      <View style={styles.card} accessibilityViewIsModal>
        <View style={styles.heading}>
          <Text style={styles.title}>Horário desejado</Text>
          {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Limpar horário" style={styles.clearTime}
            onPress={() => { onSelect(''); onClose(); }}>
            <Text style={styles.secondaryText}>Limpar</Text>
          </Pressable>}
        </View>
        {typing ? <View style={styles.fields}>
          {timeFields.map(({ key, label, limit }) => {
            const number = timeNumber(parts[key], limit);
            return <View key={key} style={styles.field}>
              <Text style={styles.label}>{label}</Text>
              <View style={styles.typedControls}>
                <TextInput accessibilityLabel={label} keyboardType="number-pad" selectTextOnFocus
                  value={parts[key]} onChangeText={(text) => setParts((current) => ({ ...current, [key]: text }))}
                  onBlur={() => setParts((current) => {
                    const value = timeNumber(current[key], limit);
                    return value === null ? current : { ...current, [key]: padTime(value) };
                  })}
                  style={[styles.input, number === null && styles.invalid]} />
                <Pressable accessibilityRole="button" accessibilityLabel={`Aumentar ${label.toLowerCase()}`}
                  onPress={() => step(key, limit, 1)} style={styles.stepButton}>
                  <Ionicons name="chevron-up" size={20} color={colors.primaryText} style={styles.icon} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Diminuir ${label.toLowerCase()}`}
                  onPress={() => step(key, limit, -1)} style={styles.stepButton}>
                  <Ionicons name="chevron-down" size={20} color={colors.primaryText} style={styles.icon} />
                </Pressable>
              </View>
              {number === null && <Text accessibilityLiveRegion="polite" style={styles.error}>
                Informe um número inteiro de 0 a {limit}.
              </Text>}
            </View>;
          })}
        </View> : <>
          <View style={styles.readout}>
            {timeFields.map(({ key, label, limit }) => (
              <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${label}: ${parts[key] || 'a definir'}`}
                accessibilityState={{ selected: activePart === key }} onPress={() => setActivePart(key)}
                style={[styles.readoutButton, activePart === key && styles.markSelected]}>
                <Text style={[styles.readoutText, activePart === key && styles.selectedText]}>
                  {timeNumber(parts[key], limit) === null ? '—' : padTime(Number(parts[key]))}
                </Text>
                <Text style={[styles.label, activePart === key && styles.selectedText]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View ref={dial} collapsable={false} style={styles.dial} {...(Platform.OS === 'web' ? {} : {
            onMoveShouldSetResponderCapture: () => true,
            onResponderGrant: startNativeDrag,
            onResponderMove: ({ nativeEvent }: GestureResponderEvent) => moveNativeDrag(nativeEvent.pageX, nativeEvent.pageY),
            onResponderRelease: finishNativeDrag,
            onResponderTerminate: () => { drag.current = null; },
          })}>
            {selected !== null && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
              transform: [{ rotate: handAngle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }],
            }]}>
              <Animated.View style={[styles.hand, { left: dialCenter - 2, bottom: dialCenter, height: handRadius }]} />
              {activePart === 'minute' && selected % 5 !== 0 && <Animated.View
                style={[styles.pivot, { left: dialCenter - 4, bottom: Animated.add(handRadius, dialCenter - 4) }]} />}
            </Animated.View>}
            <View pointerEvents="none" style={[styles.pivot, { left: dialCenter - 4, top: dialCenter - 4 }]} />
            {Platform.OS !== 'web' && <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill}
              onPress={({ nativeEvent }) => {
                const value = valueAtPoint(activePart, nativeEvent.locationX, nativeEvent.locationY);
                if (value !== null) choose(value, true);
              }} />}
            <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: faceOpacity }]}>
            {marks.map((mark) => {
              const inner = activePart === 'hour' && (mark === 0 || mark > 12);
              const point = dialPoint(mark * (activePart === 'hour' ? 30 : 6), inner ? innerRadius : outerRadius);
              const active = selected === mark;
              return <Pressable key={`${activePart}-${mark}`} accessibilityRole="button"
                accessibilityLabel={`${padTime(mark)} ${activePart === 'hour' ? 'horas' : 'minutos'}`}
                accessibilityState={{ selected: active }} onPress={({ nativeEvent }) => {
                  const { locationX, locationY } = nativeEvent;
                  const value = Platform.OS !== 'web' && (locationX || locationY)
                    ? valueAtPoint(activePart, point.x - markSize / 2 + locationX, point.y - markSize / 2 + locationY)
                    : mark;
                  choose(value ?? mark, true);
                }}
                style={[styles.mark, { left: point.x - markSize / 2, top: point.y - markSize / 2 }, active && styles.markSelected]}>
                <View pointerEvents="none">
                  <Text style={[styles.label, active && styles.selectedText]}>{padTime(mark)}</Text>
                </View>
              </Pressable>;
            })}
            </Animated.View>
          </View>
        </>}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={typing ? 'Usar relógio' : 'Digitar horário'}
            onPress={() => { if (typing) setActivePart('hour'); setTyping(!typing); }} style={styles.iconButton}>
            <Ionicons name={typing ? 'time-outline' : 'keypad-outline'} size={20} color={colors.primaryText} style={styles.icon} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.secondary}>
            <Text style={styles.secondaryText}>Cancelar</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={select} disabled={hour === null || minute === null}
            style={[styles.primary, (hour === null || minute === null) && styles.disabled]}>
            <Text style={styles.primaryText}>Selecionar horário</Text>
          </Pressable>
        </View>
      </View>
  </DismissibleModal>;
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  card: { ...glassPanel(colors), width: '100%', maxWidth: 432, padding: 16, gap: 16 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  clearTime: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flex: 1, minWidth: 156, gap: 8 },
  typedControls: { flexDirection: 'row', gap: 4 },
  stepButton: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontWeight: '600' },
  iconButton: { width: 44, height: 44, marginRight: 'auto', borderRadius: 8, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  icon: { lineHeight: 20 },
  input: { flex: 1, minWidth: 0, height: 44, color: colors.text, backgroundColor: colors.background, borderColor: colors.border,
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 4, textAlign: 'center', fontSize: 16 },
  invalid: { borderColor: colors.dangerText },
  error: { color: colors.dangerText, fontSize: 13 },
  readout: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  readoutButton: { minWidth: 80, padding: 8, alignItems: 'center', borderRadius: 8, backgroundColor: colors.surfaceAlt },
  readoutText: { color: colors.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dial: { alignSelf: 'center', width: dialSize, height: dialSize, borderRadius: dialCenter, backgroundColor: colors.surfaceAlt },
  hand: { position: 'absolute', width: 4, borderRadius: 4, backgroundColor: colors.primaryFill },
  pivot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primaryFill },
  mark: { position: 'absolute', width: markSize, height: markSize, borderRadius: markSize / 2,
    alignItems: 'center', justifyContent: 'center' },
  markSelected: { backgroundColor: colors.primaryFill },
  selectedText: { color: colors.onPrimary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  secondary: { backgroundColor: colors.surfaceAlt, minHeight: 44, padding: 12, borderRadius: 8, justifyContent: 'center' },
  secondaryText: { color: colors.primaryText, fontWeight: '600' },
  primary: { backgroundColor: colors.primaryFill, minHeight: 44, padding: 12, borderRadius: 8, justifyContent: 'center' },
  primaryText: { color: colors.onPrimary, fontWeight: '700' },
  disabled: { opacity: 0.45 },
}), [colors]);
