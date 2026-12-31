import { useMemo, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, type ModalProps } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export function DismissibleModal({ children, onClose, animationType = 'fade' }: {
  children: ReactNode;
  onClose: () => void;
  animationType?: ModalProps['animationType'];
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    backdrop: { flex: 1, padding: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.scrim },
    dismissArea: { ...StyleSheet.absoluteFill, cursor: 'auto' },
  }), [colors]);

  return <Modal visible transparent animationType={animationType} onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <Pressable accessible={false} focusable={false} importantForAccessibility="no"
        style={styles.dismissArea} onPress={onClose} />
      {children}
    </View>
  </Modal>;
}
