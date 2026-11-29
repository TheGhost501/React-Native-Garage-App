import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '../hooks/useThemeColors';
import { RECORD_TYPES } from '../utils/constants';
import { formatCost, formatDate, formatMileage } from '../utils/format';

const TYPE_ICONS = { maintenance: 'build', repair: 'hammer', inspection: 'clipboard' };

// One service record in the vehicle's history. `hasActiveReminder` comes from
// the parent: only it has all the records needed to know if this reminder still counts.
export default function RecordItem({ record, hasActiveReminder, onPress }) {
  const c = useThemeColors();
  // Firestore stores the code ('maintenance'); show the label. Fallback: a doc edited by hand.
  const typeLabel = RECORD_TYPES.find((t) => t.value === record.type)?.label ?? record.type;

  // Skip empty parts, so a record without a cost has no dangling " · ".
  const meta = [formatDate(record.date), formatMileage(record.mileage), formatCost(record.cost)]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: c.surface, borderColor: c.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.icon, { backgroundColor: c.background }]}>
        <Ionicons name={TYPE_ICONS[record.type] ?? 'document-text'} size={22} color={c.primary} />
      </View>

      <View style={styles.info}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {record.title}
        </Text>
        <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={1}>
          {typeLabel} · {record.category}
        </Text>
        <Text style={[styles.detail, { color: c.textMuted }]}>{meta}</Text>
      </View>

      {hasActiveReminder && (
        <Ionicons
          name="notifications"
          size={18}
          color={c.primary}
          accessibilityLabel="Active reminder"
        />
      )}
      <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
    </Pressable>
  );
}

// Same card look as VehicleCard.
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  pressed: { opacity: 0.7 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '700' },
  detail: { fontSize: 14 },
});
