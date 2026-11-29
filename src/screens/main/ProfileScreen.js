import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import AppButton from '../../components/AppButton';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getGarageStats } from '../../services/recordService';
import { formatCost, formatDate } from '../../utils/format';

// Who's logged in, garage totals, and Log out.
// Split on purpose: the identity and Log out come from Firebase Auth and are
// always shown; only the stats card waits on Firestore, with its own
// loading / error states. A bad connection must never block logging out.
export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const c = useThemeColors();

  const [stats, setStats] = useState(null); // null = not loaded yet
  const [loading, setLoading] = useState(true); // first load only → spinner in the card
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh spinner
  const [error, setError] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Same reload pattern as every data screen.
  const load = useCallback(async () => {
    try {
      const data = await getGarageStats(user.uid);
      setStats(data);
      setError(null); // only after success
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.uid]);

  // Tabs stay mounted: the totals change whenever a record is added in the
  // Garage tab, so reload every time this tab is focused.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const retry = () => {
    setLoading(true);
    load();
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      // No navigate: onAuthStateChanged sets user to null and RootNavigator
      // swaps to the auth stack, so Back can't return into the app.
      await logout();
    } catch (e) {
      setLoggingOut(false); // only on failure: on success this screen is gone
      Alert.alert('Logout failed', e.message);
    }
  };

  const confirmLogout = () =>
    Alert.alert('Log out?', "You'll need to sign in again to see your garage.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: handleLogout },
    ]);

  // Firebase Auth keeps the sign-up time as a string; guard in case it's missing.
  const created = user.metadata?.creationTime ? new Date(user.metadata.creationTime) : null;

  const rows = stats && [
    ['Vehicles', stats.vehicleCount],
    ['Service records', stats.recordCount],
    // No record has a cost yet → "—", not a misleading "0.00 €" (as on VehicleDetails)
    ['Total spent', stats.costCount ? formatCost(stats.totalCost) : '—'],
  ];

  let statsContent;
  if (loading) {
    statsContent = <ActivityIndicator color={c.primary} style={styles.cardSpinner} />;
  } else if (!stats) {
    // Not loading and nothing loaded: the first load failed.
    statsContent = (
      <View style={styles.cardError}>
        <Text style={[styles.errorText, { color: c.danger }]}>Couldn't load your stats.</Text>
        <AppButton title="Retry" variant="secondary" onPress={retry} />
      </View>
    );
  } else {
    statsContent = (
      <>
        {/* A refresh failed but the old numbers are still here: keep them and say so. */}
        {error && (
          <Text style={[styles.errorText, { color: c.danger }]}>
            Couldn't refresh. Pull down to try again.
          </Text>
        )}
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
            <Text style={[styles.value, { color: c.text }]}>{value}</Text>
          </View>
        ))}
      </>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[c.primary]} // Android spinner
          tintColor={c.primary} // iOS spinner
        />
      }
    >
      {/* Identity: from Auth, always shown, even offline */}
      <View style={styles.identity}>
        <Ionicons name="person-circle" size={80} color={c.primary} />
        <Text style={[styles.email, { color: c.text }]}>{user.email}</Text>
        {created && (
          <Text style={[styles.since, { color: c.textMuted }]}>Member since {formatDate(created)}</Text>
        )}
      </View>

      {/* Stats: its own loading / error states, so Log out is never blocked */}
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Your garage</Text>
        {statsContent}
      </View>

      <AppButton title="Log out" variant="danger" onPress={confirmLogout} loading={loggingOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  identity: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  email: { fontSize: 18, fontWeight: '700' },
  since: { fontSize: 14 },
  // Same card + row look as VehicleDetails.
  card: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', paddingVertical: 8 },
  cardSpinner: { paddingVertical: 16 },
  cardError: { gap: 12, paddingVertical: 8 },
  errorText: { fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  label: { fontSize: 15 },
  value: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
});
