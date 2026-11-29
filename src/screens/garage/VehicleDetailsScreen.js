import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import AppButton from '../../components/AppButton';
import CenteredMessage from '../../components/CenteredMessage';
import RecordItem from '../../components/RecordItem';
import StatusBadge from '../../components/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { listRecords } from '../../services/recordService';
import { deleteVehicle, getVehicle } from '../../services/vehicleService';
import { formatCost, formatDate, formatMileage } from '../../utils/format';
import { getActiveReminders } from '../../utils/reminders';
import { getVehicleStatus } from '../../utils/vehicleStatus';

export default function VehicleDetailsScreen({ navigation, route }) {
  const { vehicleId } = route.params;
  const { user } = useAuth();
  const c = useThemeColors();

  const [vehicle, setVehicle] = useState(null); // null = not loaded yet OR not found; `loading` tells them apart
  const [records, setRecords] = useState([]); // the service history, newest first
  const [loading, setLoading] = useState(true); // first load only → full-screen spinner
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh spinner
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Opened from Upcoming while another car's details were already showing:
  // React Navigation reuses this screen and only swaps the params, so the state
  // still holds the old car. Reset it during render (React's "adjust state when
  // a prop changes" pattern): React throws away this render and re-renders with
  // the reset state before painting anything, so the old car never shows.
  // load() depends on vehicleId, so useFocusEffect fetches the new car.
  const [shownId, setShownId] = useState(vehicleId);
  if (shownId !== vehicleId) {
    setShownId(vehicleId);
    setVehicle(null);
    setRecords([]);
    setError(null);
    setLoading(true); // → full-screen spinner until the new car loads
  }

  // Same reload pattern as the list. getVehicle returns null when the doc is gone,
  // so a refresh after a console delete lands on "Vehicle not found".
  const load = useCallback(async () => {
    try {
      // In parallel: one wait instead of two. Either failing → the error state,
      // so the screen never shows a car with an empty history by mistake.
      const [v, recs] = await Promise.all([
        getVehicle(user.uid, vehicleId),
        listRecords(user.uid, vehicleId),
      ]);
      setVehicle(v);
      setRecords(recs);
      setError(null); // only after success (see the list screen)
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.uid, vehicleId]);

  // Reloads when coming back from a form or a record's details.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Header shows which car this is. No vehicle (loading another car, or not
  // found) → back to the stack's default, never the previous car's name.
  useLayoutEffect(() => {
    navigation.setOptions({ title: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Vehicle' });
  }, [navigation, vehicle]);

  // Before any early return (rules of hooks). Recalculated only when records change.
  // Every active reminder, soonest first; the first is the vehicle's next service.
  const reminders = useMemo(() => getActiveReminders(records), [records]);
  const reminderIds = useMemo(() => new Set(reminders.map((r) => r.id)), [reminders]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const retry = () => {
    setLoading(true);
    load();
  };

  const openRecord = (recordId) => navigation.navigate('RecordDetails', { vehicleId, recordId });

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteVehicle(user.uid, vehicleId);
      navigation.popToTop(); // to the list, never back to a details screen for a deleted car
    } catch (e) {
      setDeleting(false); // only on failure: on success this screen is gone
      Alert.alert('Could not delete', e.message);
    }
  };

  const confirmDelete = () =>
    Alert.alert('Delete vehicle?', 'This also deletes its service history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: handleDelete },
    ]);

  if (loading) {
    return <CenteredMessage loading />;
  }

  if (error && !vehicle) {
    return (
      <CenteredMessage
        title="Couldn't load this vehicle"
        message="Check your internet connection and try again."
        actionLabel="Retry"
        onAction={retry}
      />
    );
  }

  if (!vehicle) {
    return (
      <CenteredMessage
        title="Vehicle not found"
        message="It may have been deleted."
        actionLabel="Go back"
        onAction={() => navigation.goBack()}
      />
    );
  }

  // Total spent: only records with a cost. None → "—", not a misleading "0.00 €".
  const costs = records.filter((r) => typeof r.cost === 'number');
  const totalCost = costs.reduce((sum, r) => sum + r.cost, 0);

  const rows = [
    ['Year', vehicle.year],
    ['Licence plate', vehicle.plate],
    ['Fuel type', vehicle.fuelType],
    // Guard (inside formatMileage): a document edited by hand may lack the field
    ['Mileage', formatMileage(vehicle.currentMileage) || 'Not set'],
    ['Total spent', costs.length ? formatCost(totalCost) : '—'],
  ];

  // A JSX element, not a `const Header = () => …` component: a component defined
  // in here would be a new type on every render, so React would remount it
  // (flickering photo). An element just re-renders.
  const header = (
    <View style={styles.header}>
      {/* A refresh failed but the vehicle is still on screen: keep it and say so. */}
      {error && (
        <Text style={[styles.banner, { color: c.danger }]}>Couldn't refresh. Pull down to try again.</Text>
      )}

      {/* Photo, or a car icon. Changing it happens in Edit vehicle. */}
      {vehicle.photoUrl ? (
        <Image source={{ uri: vehicle.photoUrl }} style={styles.photo} />
      ) : (
        <View style={[styles.photo, styles.placeholder, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="car-sport" size={64} color={c.textMuted} />
        </View>
      )}

      {/* flexWrap: a long name pushes the badge to the next line instead of squashing the title */}
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: c.text }]}>
          {vehicle.make} {vehicle.model}
        </Text>
        <StatusBadge status={getVehicleStatus(vehicle).status} />
      </View>

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
            <Text style={[styles.value, { color: c.text }]}>{value ?? '—'}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <AppButton
          title="Add service record"
          onPress={() => navigation.navigate('RecordForm', { vehicleId })}
        />
        <AppButton
          title="Edit vehicle"
          variant="secondary"
          onPress={() => navigation.navigate('VehicleForm', { vehicleId })}
        />
      </View>

      {/* Every active reminder, soonest first. Hidden when there are none. */}
      {reminders.length > 0 && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.cardTitle, { color: c.text }]}>Reminders</Text>
          {reminders.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => openRecord(r.id)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.reminderRow, pressed && styles.pressed]}
            >
              <Ionicons
                name={i === 0 ? 'notifications' : 'notifications-outline'}
                size={18}
                color={c.primary}
              />
              <View style={styles.reminderInfo}>
                <Text style={[styles.reminderTitle, { color: c.text }]}>
                  {r.category}
                  {i === 0 ? ' · next' : ''}
                </Text>
                <Text style={[styles.reminderDue, { color: c.textMuted }]}>
                  Due {formatDate(r.nextDueDate)}
                  {typeof r.nextDueMileage === 'number'
                    ? ` or at ${formatMileage(r.nextDueMileage)}`
                    : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ))}
        </View>
      )}

      <Text style={[styles.sectionTitle, { color: c.text }]}>Service history</Text>
    </View>
  );

  // One FlatList for the whole screen: everything above the history is its
  // header. Never a FlatList inside a ScrollView (both scroll vertically, so the
  // list loses its lazy rendering and React Native warns).
  return (
    <FlatList
      data={records}
      keyExtractor={(r) => r.id}
      renderItem={({ item }) => (
        <RecordItem
          record={item}
          hasActiveReminder={reminderIds.has(item.id)}
          onPress={() => openRecord(item.id)}
        />
      )}
      refreshing={refreshing}
      onRefresh={onRefresh}
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <Text style={[styles.empty, { color: c.textMuted }]}>
          No service history yet. Tap Add service record to log the first one.
        </Text>
      }
      // Destructive action at the very bottom, away from the everyday buttons.
      ListFooterComponent={
        <AppButton title="Delete vehicle" variant="danger" onPress={confirmDelete} loading={deleting} />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 }, // gap spaces the header, each record and the footer
  header: { gap: 16 },
  banner: { textAlign: 'center', fontSize: 14 },
  photo: { width: '100%', height: 200, borderRadius: 12 },
  placeholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  title: { fontSize: 22, fontWeight: '700', flexShrink: 1 }, // a name wider than the screen wraps instead of overflowing
  card: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', paddingVertical: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  label: { fontSize: 15 },
  value: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  actions: { gap: 12 },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  reminderInfo: { flex: 1, gap: 2 },
  reminderTitle: { fontSize: 15, fontWeight: '600' },
  reminderDue: { fontSize: 14 },
  pressed: { opacity: 0.7 },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  empty: { textAlign: 'center', fontSize: 15, paddingVertical: 16 },
});
