import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '../hooks/useThemeColors';
import { STATUS } from '../utils/vehicleStatus';

// Label + icon + theme color key for each status (NONE is drawn separately).
const LOOK = {
  [STATUS.OVERDUE]: { label: 'Overdue', icon: 'alert-circle', color: 'statusOverdue' },
  [STATUS.DUE_SOON]: { label: 'Due soon', icon: 'time', color: 'statusDueSoon' },
  [STATUS.OK]: { label: 'Up to date', icon: 'checkmark-circle', color: 'statusOk' },
};

// A small pill showing a vehicle's service status. Pass the `status` from
// getVehicleStatus(vehicle). The label stays in the normal text color: amber
// text on white is too faint to read; the icon and tint carry the color.
export default function StatusBadge({ status }) {
  const c = useThemeColors();
  const look = LOOK[status];

  if (!look) {
    // STATUS.NONE (or anything unexpected): quiet text, not a pill.
    return <Text style={[styles.none, { color: c.textMuted }]}>No reminder</Text>;
  }

  const color = c[look.color];
  return (
    <View
      style={[styles.pill, { backgroundColor: `${color}26` }]} // 26 hex ≈ 15% opacity
      accessible
      accessibilityLabel={`Service status: ${look.label}`}
    >
      <Ionicons name={look.icon} size={14} color={color} />
      <Text style={[styles.label, { color: c.text }]}>{look.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // alignSelf: inside a column the pill would otherwise stretch to full width.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  label: { fontSize: 13, fontWeight: '600' },
  none: { fontSize: 13 },
});
