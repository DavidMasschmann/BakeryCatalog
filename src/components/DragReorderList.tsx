import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/tokens';

const GAP = 8;
type Drag = { id: string; from: number; to: number; delta: number; startScroll: number; motion: number };
type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  labelOf: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  onSelect?: (index: number) => void;
  horizontal?: boolean;
  size: number;
  disabled?: boolean;
};

/** Fixed-size rows or tiles keep the drop target stable during a mouse or touch drag. */
export function DragReorderList<T>({
  items, keyOf, labelOf, renderItem, onMove, onSelect, horizontal = false, size, disabled = false,
}: Props<T>) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const step = size + GAP;
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const scroll = useRef(0);
  const viewport = useRef(0);
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragging = drag !== null;

  const update = useCallback((motion: number) => {
    const active = dragRef.current;
    if (!active) return;
    const delta = Math.max(-active.from * step, Math.min((items.length - 1 - active.from) * step,
      motion + scroll.current - active.startScroll));
    const next = { ...active, motion, delta, to: active.from + Math.round(delta / step) };
    dragRef.current = next;
    setDrag(next);
  }, [items.length, step]);

  const start = useCallback((id: string, from: number) => {
    const next = { id, from, to: from, delta: 0, motion: 0, startScroll: scroll.current };
    dragRef.current = next;
    setDrag(next);
  }, []);

  const finish = useCallback((commit: boolean) => {
    const active = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (commit && active && active.from !== active.to && keyOf(items[active.from]) === active.id) {
      onMove(active.from, active.to);
    } else if (commit && active && Math.abs(active.motion) < 4) {
      onSelect?.(active.from);
    }
  }, [items, keyOf, onMove, onSelect]);

  // Keep the dragged item under the pointer while scrolling near either edge.
  useEffect(() => {
    if (!dragging) return;
    const timer = setInterval(() => {
      const current = dragRef.current;
      if (!current || viewport.current <= 0) return;
      const center = current.from * step + current.delta + size / 2 - scroll.current;
      const edge = Math.min(48, viewport.current / 4);
      const speed = center < edge ? -12 : center > viewport.current - edge ? 12 : 0;
      const limit = Math.max(0, items.length * step - GAP - viewport.current);
      const target = Math.max(0, Math.min(limit, scroll.current + speed));
      if (target === scroll.current) return;
      scroll.current = target;
      scroller.current?.scrollTo({ [horizontal ? 'x' : 'y']: target, animated: false });
      update(current.motion);
    }, 32);
    return () => clearInterval(timer);
  }, [dragging, horizontal, items.length, size, step, update]);

  return (
    <ScrollView
      ref={scroller}
      horizontal={horizontal}
      style={horizontal ? styles.horizontal : styles.vertical}
      contentContainerStyle={styles.content}
      onLayout={(event) => { viewport.current = horizontal ? event.nativeEvent.layout.width : event.nativeEvent.layout.height; }}
      scrollEventThrottle={16}
      onScroll={(event) => {
        scroll.current = horizontal ? event.nativeEvent.contentOffset.x : event.nativeEvent.contentOffset.y;
        if (dragRef.current) update(dragRef.current.motion);
      }}
      scrollEnabled={!drag}
    >
      {items.map((item, index) => {
        const id = keyOf(item);
        const active = drag?.id === id;
        let offset = active ? drag.delta : 0;
        if (drag && !active) {
          if (drag.from < index && index <= drag.to) offset = -step;
          if (drag.to <= index && index < drag.from) offset = step;
        }
        return (
          <View key={id} style={[
            styles.item,
            horizontal ? { width: size } : { height: size },
            active && styles.active,
            { transform: [horizontal ? { translateX: offset } : { translateY: offset }] },
          ]}>
            <View style={[styles.body, !horizontal && Platform.OS === 'web' && styles.webRowBody]}>{renderItem(item, index)}</View>
            <Grip
              id={id} index={index} label={labelOf(item)} horizontal={horizontal}
              disabled={disabled} onStart={start} onMove={update} onFinish={finish}
              onAccessibleMove={(direction) => {
                const target = index + direction;
                if (target >= 0 && target < items.length) onMove(index, target);
              }}
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

type GripProps = {
  id: string; index: number; label: string; horizontal: boolean; disabled: boolean;
  onStart: (id: string, index: number) => void; onMove: (motion: number) => void;
  onFinish: (commit: boolean) => void; onAccessibleMove: (direction: -1 | 1) => void;
};

function Grip(props: GripProps) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const { id, index, disabled, horizontal, onStart, onMove, onFinish } = props;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: () => onStart(id, index),
    onPanResponderMove: (_, gesture) => onMove(horizontal ? gesture.dx : gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      onMove(horizontal ? gesture.dx : gesture.dy);
      onFinish(true);
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderTerminate: () => onFinish(false),
  }), [id, index, disabled, horizontal, onStart, onMove, onFinish]);

  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel={`Arrastar ${props.label}`}
      accessibilityState={{ disabled: props.disabled }}
      accessibilityActions={[{ name: 'decrement', label: 'Mover antes' }, { name: 'increment', label: 'Mover depois' }]}
      onAccessibilityAction={(event) => {
        if (!props.disabled) props.onAccessibleMove(event.nativeEvent.actionName === 'decrement' ? -1 : 1);
      }}
      style={[styles.grip, props.horizontal && styles.gripHorizontal,
        Platform.OS === 'web' && (props.horizontal ? styles.fullTileGrip : styles.fullRowGrip),
        props.disabled && styles.disabled]}
    >
      <Ionicons name="reorder-three-outline" size={28} color={colors.primaryText} style={styles.icon} />
    </View>
  );
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  vertical: { flex: 1 },
  horizontal: { flexGrow: 0 },
  content: { gap: GAP, padding: 4 },
  item: { position: 'relative', flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface,
    borderColor: colors.border, borderWidth: 1, borderRadius: 8 },
  active: { zIndex: 20, elevation: 8, borderColor: colors.primary, shadowColor: colors.shadow,
    shadowOpacity: 0.24, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  body: { flex: 1, minWidth: 0 },
  webRowBody: { paddingRight: 48 },
  grip: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'grab', touchAction: 'none', userSelect: 'none' } : null) },
  gripHorizontal: { position: 'absolute', right: 0, bottom: 0, backgroundColor: colors.surface,
    borderRadius: 8, width: 40, height: 40 },
  fullRowGrip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: 'auto', height: 'auto', alignItems: 'flex-end', paddingRight: 12, backgroundColor: 'transparent' },
  fullTileGrip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: 'auto', height: 'auto', alignItems: 'flex-end', justifyContent: 'flex-end', padding: 4, backgroundColor: 'transparent' },
  icon: { lineHeight: 28 },
  disabled: { opacity: 0.4 },
}), [colors]);
