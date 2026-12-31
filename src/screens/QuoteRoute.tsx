import { useIsFocused } from 'expo-router';
import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { animateQuoteEntrance, QUOTE_SURFACE_ID } from '../navigation/quoteTransition';
import QuoteScreen from './QuoteScreen';

export default function QuoteRoute({ publicMode = false }: { publicMode?: boolean }) {
  const focused = useIsFocused();
  const surface = useRef<ComponentRef<typeof View>>(null);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    return animateQuoteEntrance(surface.current as unknown as HTMLElement | null);
  }, [focused]);

  return <View ref={surface} testID={QUOTE_SURFACE_ID} style={styles.surface}>
    <QuoteScreen publicMode={publicMode} />
  </View>;
}

const styles = StyleSheet.create({ surface: { flex: 1 } });
