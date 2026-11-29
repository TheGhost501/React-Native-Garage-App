import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '../hooks/useThemeColors';
import { formatDate } from '../utils/format';

// Label + date box + error text, styled like FormField. Use it through a
// Controller: value is a JS Date, onChange receives the picked Date.
export default function DateField({
  label,
  value,
  onChange,
  onBlur,
  minimumDate,
  maximumDate,
  error,
  disabled = false,
}) {
  const c = useThemeColors();

  // A picked date: update the value, THEN blur. A picker has no focus, so
  // without onBlur the field is never "touched", and with mode 'onTouched'
  // React Hook Form skips its validation and its `deps` until the first submit.
  const pick = (date) => {
    if (date) onChange(date);
    onBlur?.();
  };

  // Android: open the native dialog imperatively. Rendering <DateTimePicker>
  // in the tree on Android re-opens the dialog on every re-render.
  // onValueChange only fires on OK; Cancel/Back/tap outside goes to onDismiss,
  // which only blurs, so it never changes the value. (onChange is deprecated in v9.)
  const openAndroid = () =>
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      minimumDate,
      maximumDate,
      onValueChange: (_event, date) => pick(date),
      onDismiss: () => onBlur?.(),
    });

  const borderColor = error ? c.danger : c.border;

  return (
    <View style={styles.container}>
      {label && <Text style={[styles.label, { color: c.text }]}>{label}</Text>}

      {Platform.OS === 'android' ? (
        <Pressable
          onPress={openAndroid}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${formatDate(value)}`}
          accessibilityState={{ disabled }}
          style={({ pressed }) => [
            styles.box,
            { backgroundColor: c.surface, borderColor },
            pressed && styles.pressed,
            disabled && styles.disabled,
          ]}
        >
          <Text style={[styles.value, { color: c.text }]}>{formatDate(value)}</Text>
          <Ionicons name="calendar-outline" size={20} color={c.textMuted} />
        </Pressable>
      ) : (
        // iOS has no dialog: the compact picker renders inline and opens a popover.
        <View style={[styles.box, { backgroundColor: c.surface, borderColor }]}>
          <DateTimePicker
            value={value}
            mode="date"
            display="compact"
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            disabled={disabled}
            accentColor={c.primary}
            onValueChange={(_event, date) => pick(date)}
          />
        </View>
      )}

      {error && <Text style={[styles.error, { color: c.danger }]}>{error}</Text>}
    </View>
  );
}

// Same sizes as FormField's input.
const styles = StyleSheet.create({
  container: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  box: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  value: { fontSize: 16 },
  error: { fontSize: 13 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
});
