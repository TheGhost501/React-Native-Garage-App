import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';

import CenteredMessage from '../../components/CenteredMessage';
import UpcomingItem from '../../components/UpcomingItem';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { listVehicles } from '../../services/vehicleService';
import { getVehicleStatus, STATUS, STATUS_ORDER } from '../../utils/vehicleStatus';

// Every car with a service reminder, most urgent first. One row per car:
// its nextService* fields already hold the reminder due first, so one
// listVehicles read is enough. The car's details list all its reminders.
export default function UpcomingScreen({ navigation }) {
  const { user } = useAuth();
  const c = useThemeColors();

  const [vehicles, setVehicles] = useState(null); // null = not loaded yet
  const [loading, setLoading] = useState(true); // first load only → full-screen spinner
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh spinner
  const [error, setError] = useState(null);

  // Same reload pattern as the Garage list.
  const load = useCallback(async () => {
    try {
      const data = await listVehicles(user.uid);
      setVehicles(data);
      setError(null); // only after success
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.uid]);

  // Tabs stay mounted, so a record added in the Garage tab only shows here
  // because this reloads every time the tab is focused.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Vehicles → rows: only cars with a reminder, most urgent first.
  // One `now` for every row, so they all agree; recomputed on every reload
  // (focus / pull), so the status is never stale.
  const items = useMemo(() => {
    if (!vehicles) return [];
    const now = new Date();
    // No date → sorts last within its status (MAX_SAFE_INTEGER, not Infinity:
    // Infinity - Infinity is NaN, which breaks the sort).
    const dueTime = (i) => i.vehicle.nextServiceDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return vehicles
      .map((v) => ({ vehicle: v, ...getVehicleStatus(v, now) }))
      .filter((i) => i.status !== STATUS.NONE)
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || dueTime(a) - dueTime(b));
  }, [vehicles]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const retry = () => {
    setLoading(true);
    load();
  };

  // Open the car inside the Garage tab's own stack, always as
  // My Garage → this car, so Back always goes to My Garage:
  // - initial: false → if the Garage tab was never opened, VehicleList still
  //   goes underneath instead of leaving the tab with nothing behind it.
  // - pop: true → if a VehicleDetails is already somewhere in the stack (e.g.
  //   under another car's record), go back to it with the new params instead
  //   of pushing on top. That screen resets itself when vehicleId changes.
  //   An unsaved form above it is closed, as Back would.
  const openVehicle = (vehicleId) =>
    navigation.navigate('GarageTab', {
      screen: 'VehicleDetails',
      params: { vehicleId },
      initial: false,
      pop: true,
    });

  if (loading) {
    return <CenteredMessage loading />;
  }

  if (error && !vehicles) {
    return (
      <CenteredMessage
        title="Couldn't load upcoming services"
        message="Check your internet connection and try again."
        actionLabel="Retry"
        onAction={retry}
      />
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.vehicle.id}
      renderItem={({ item }) => (
        <UpcomingItem item={item} onPress={() => openVehicle(item.vehicle.id)} />
      )}
      refreshing={refreshing}
      onRefresh={onRefresh}
      style={{ backgroundColor: c.background }}
      // flexGrow lets the empty state fill the screen and still be pulled to refresh
      contentContainerStyle={[styles.content, items.length === 0 && styles.emptyContent]}
      // A refresh failed but older data exists: keep the list and say so.
      ListHeaderComponent={
        error ? (
          <Text style={[styles.banner, { color: c.danger }]}>
            Couldn't refresh. Pull down to try again.
          </Text>
        ) : null
      }
      ListEmptyComponent={
        <CenteredMessage
          title="All caught up 🎉"
          message="Turn on a reminder when you log a service and it shows up here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  emptyContent: { flexGrow: 1 },
  banner: { textAlign: 'center', fontSize: 14 },
});
