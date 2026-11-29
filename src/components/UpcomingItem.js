import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '../hooks/useThemeColors';
import { formatDate, formatDaysLeft, formatKmLeft, formatMileage } from '../utils/format';
import StatusBadge from './StatusBadge';

// One car in the Upcoming tab. `item` = { vehicle, status, daysLeft, kmLeft },
// already worked out by the screen (it needs them to sort anyway).
export default function UpcomingItem({ item, onPress }) {
  const c = useThemeColors();
  const { vehicle, status, daysLeft, kmLeft } = item;

  // Either part may be missing → "Due 15.12.2026", "Due at 135,000 km", or both.
  const due = [
    formatDate(vehicle.nextServiceDate),
    typeof vehicle.nextServiceMileage === 'number' && `at ${formatMileage(vehicle.nextServiceMileage)}`,
  ]
    .filter(Boolean)
    .join(' or ');

  // How far away: the part you scan for, so it's bold.
  const left = [formatDaysLeft(daysLeft), formatKmLeft(kmLeft)].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
            {vehicle.make} {vehicle.model}
          </Text>
          <StatusBadge status={status} />
        </View>
        <Text style={[styles.detail, { color: c.textMuted }]}>{vehicle.plate}</Text>
        <Text style={[styles.detail, { color: c.textMuted }]}>Due {due}</Text>
        {left ? <Text style={[styles.left, { color: c.text }]}>{left}</Text> : null}
      </View>

      <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
    </Pressable>
  );
}

// Same card look as VehicleCard and RecordItem.
const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  pressed: { opacity: 0.7 },
  info: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 }, // long names get "…", the badge stays whole
  detail: { fontSize: 14 },
  left: { fontSize: 14, fontWeight: '600' },
});
