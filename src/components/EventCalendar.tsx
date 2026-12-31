import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DismissibleModal } from './DismissibleModal';
import { eventDateParts } from '../data/quote';
import { useTheme } from '../theme/ThemeContext';
import { glassPanel } from '../theme/glass';
import type { ThemeColors } from '../theme/tokens';

const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function calendarDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

export function EventCalendar({ value, onSelect, onClose }: {
  value: string; onSelect: (value: string) => void; onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const selected = eventDateParts(value);
  const today = new Date();
  const [month, setMonth] = useState(() => ({
    year: selected?.year ?? today.getFullYear(),
    number: selected?.month ?? today.getMonth() + 1,
  }));
  const [choosingYear, setChoosingYear] = useState(false);
  const [yearStart, setYearStart] = useState(month.year);
  const firstDay = calendarDate(month.year, month.number, 1).getDay();
  const days = calendarDate(month.year, month.number + 1, 0).getDate();
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1;
    return day >= 1 && day <= days ? day : null;
  });
  function move(offset: number) {
    if (choosingYear) {
      setYearStart((current) => Math.max(1, Math.min(9988, current + offset * 12)));
      return;
    }
    const next = calendarDate(month.year, month.number + offset, 1);
    const year = next.getFullYear();
    if (year >= 1 && year <= 9999) setMonth({ year, number: next.getMonth() + 1 });
  }
  function toggleYear() {
    if (!choosingYear) setYearStart(Math.max(1, Math.min(9988, month.year - 5)));
    setChoosingYear(!choosingYear);
  }
  function choose(day: number) {
    onSelect(`${String(day).padStart(2, '0')}/${String(month.number).padStart(2, '0')}/${String(month.year).padStart(4, '0')}`);
    onClose();
  }
  return <DismissibleModal onClose={onClose}>
      <View style={styles.card} accessibilityViewIsModal>
        <View style={styles.heading}>
          <Text style={styles.title}>Data do evento</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar calendário" onPress={onClose} style={styles.iconButton}>
            <Ionicons name="close" size={24} color={colors.primaryText} style={styles.icon} />
          </Pressable>
        </View>
        <View style={styles.heading}>
          <Pressable accessibilityRole="button" accessibilityLabel={choosingYear ? 'Anos anteriores' : 'Mês anterior'} onPress={() => move(-1)}
            disabled={choosingYear ? yearStart === 1 : month.year === 1 && month.number === 1} style={styles.iconButton}>
            <Ionicons name="chevron-back" size={24} color={colors.primaryText} style={styles.icon} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={choosingYear ? 'Voltar ao calendário' : `Selecionar ano, ${month.year}`}
            onPress={toggleYear} style={styles.monthButton}>
            <Text style={styles.month}>{choosingYear ? `${yearStart} – ${yearStart + 11}` : `${months[month.number - 1]} ${month.year}`}</Text>
            <Ionicons name={choosingYear ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primaryText} style={styles.monthIcon} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={choosingYear ? 'Próximos anos' : 'Próximo mês'} onPress={() => move(1)}
            disabled={choosingYear ? yearStart === 9988 : month.year === 9999 && month.number === 12} style={styles.iconButton}>
            <Ionicons name="chevron-forward" size={24} color={colors.primaryText} style={styles.icon} />
          </Pressable>
        </View>
        <View style={styles.calendarBody}>
        {choosingYear ? Array.from({ length: 4 }, (_, row) => <View key={row} style={styles.week}>
          {Array.from({ length: 3 }, (_, index) => yearStart + row * 3 + index).map((year) => (
            <Pressable key={year} accessibilityRole="button" accessibilityLabel={`Ano ${year}`}
              accessibilityState={{ selected: month.year === year }}
              onPress={() => { setMonth((current) => ({ ...current, year })); setChoosingYear(false); }}
              style={[styles.year, month.year === year && styles.selected]}>
              <Text style={[styles.dayText, month.year === year && styles.selectedText]}>{year}</Text>
            </Pressable>
          ))}
        </View>) : <>
        <View style={styles.week}>
          {weekdays.map((day, index) => <Text key={index} style={styles.weekday}>{day}</Text>)}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, row) => <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((day, index) => {
            if (day === null) return <View key={index} style={styles.day} />;
            const active = selected?.year === month.year && selected.month === month.number && selected.day === day;
            return <Pressable key={index} accessibilityRole="button" accessibilityLabel={`${day} de ${months[month.number - 1]} de ${month.year}`}
              accessibilityState={{ selected: active }} onPress={() => choose(day)} style={[styles.day, active && styles.selected]}>
              <Text style={[styles.dayText, active && styles.selectedText]}>{day}</Text>
            </Pressable>;
          })}
        </View>)}
        </>}
        </View>
      </View>
  </DismissibleModal>;
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  card: { ...glassPanel(colors), width: '100%', maxWidth: 400, padding: 16, gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  monthButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  month: { textAlign: 'center', color: colors.primaryText, fontSize: 16, fontWeight: '700' },
  monthIcon: { lineHeight: 16 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: colors.surfaceAlt },
  icon: { lineHeight: 24 },
  week: { flexDirection: 'row', gap: 4 },
  calendarBody: { minHeight: 308, gap: 8 },
  weekday: { flex: 1, textAlign: 'center', color: colors.textMuted, fontWeight: '600', lineHeight: 20 },
  day: { flex: 1, minWidth: 0, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  year: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dayText: { color: colors.text, fontWeight: '500' },
  selected: { backgroundColor: colors.primaryFill },
  selectedText: { color: colors.onPrimary },
}), [colors]);
