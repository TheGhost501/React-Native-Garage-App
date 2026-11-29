import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AppButton from '../../components/AppButton';
import CenteredMessage from '../../components/CenteredMessage';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { deleteRecord, getRecord, listRecords } from '../../services/recordService';
import { formatCost, formatDate, formatMileage, formatRecordType } from '../../utils/format';
import { getActiveReminders } from '../../utils/reminders';

export default function RecordDetailsScreen({ navigation, route }) {
  const { vehicleId, recordId } = route.params;
  const { user } = useAuth();
  const c = useThemeColors();

  const [record, setRecord] = useState(null); // null = not loaded yet OR not found; `loading` tells them apart
  const [records, setRecords] = useState([]); // all of the car's records: needed for the reminder status
  const [loading, setLoading] = useState(true); // first load only → full-screen spinner
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh spinner
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false); // full-screen receipt

  // Same reload pattern as the other details screen. getRecord returns null
  // when the doc is gone → "Record not found".
  const load = useCallback(async () => {
    try {
      // The record by its id (route params), plus the whole list: whether this
      // reminder still counts depends on the car's OTHER records.
      const [r, all] = await Promise.all([
        getRecord(user.uid, vehicleId, recordId),
        listRecords(user.uid, vehicleId),
      ]);
      setRecord(r);
      setRecords(all);
      setError(null); // only after success (see the list screen)
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.uid, vehicleId, recordId]);

  // Reloads when coming back from the edit form, so saved changes show.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Before any early return (rules of hooks).
  // 'next' | 'active' | 'replaced' | null (no reminder). Same pure function as
  // VehicleDetails, so the two screens can never disagree.
  const reminderState = useMemo(() => {
    if (!record?.setsReminder) return null;
    const active = getActiveReminders(records);
    if (active[0]?.id === record.id) return 'next';
    return active.some((r) => r.id === record.id) ? 'active' : 'replaced';
  }, [record, records]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const retry = () => {
    setLoading(true);
    load();
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteRecord(user.uid, vehicleId, recordId);
      navigation.goBack(); // VehicleDetails reloads on focus → the row and reminder update
    } catch (e) {
      setDeleting(false); // only on failure: on success this screen is gone
      Alert.alert('Could not delete', e.message);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete record?',
      record.setsReminder
        ? "The vehicle's reminder will be recalculated from its other records."
        : 'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: handleDelete },
      ],
    );

  if (loading) {
    return <CenteredMessage loading />;
  }

  if (error && !record) {
    return (
      <CenteredMessage
        title="Couldn't load this record"
        message="Check your internet connection and try again."
        actionLabel="Retry"
        onAction={retry}
      />
    );
  }

  if (!record) {
    return (
      <CenteredMessage
        title="Record not found"
        message="It may have been deleted."
        actionLabel="Go back"
        onAction={() => navigation.goBack()}
      />
    );
  }

  const rows = [
    ['Date', formatDate(record.date)],
    ['Mileage', formatMileage(record.mileage)],
    ['Cost', formatCost(record.cost) || 'Not set'],
  ];

  const reminderNote = {
    next: "This is the vehicle's next service.",
    active: 'Active. Another reminder is due sooner.',
    replaced: `Replaced by a newer ${record.category} service.`,
  }[reminderState];

  const cardStyle = [styles.card, { backgroundColor: c.surface, borderColor: c.border }];
  const cardTitleStyle = [styles.cardTitle, { color: c.text }];
  const bodyStyle = [styles.body, { color: c.text }];
  const mutedStyle = [styles.body, { color: c.textMuted }];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[c.primary]}
          tintColor={c.primary}
        />
      }
    >
      {/* A refresh failed but the record is still on screen: keep it and say so. */}
      {error && (
        <Text style={[styles.banner, { color: c.danger }]}>Couldn't refresh. Pull down to try again.</Text>
      )}

      <View style={styles.heading}>
        <Text style={[styles.title, { color: c.text }]}>{record.title}</Text>
        <Text style={[styles.subtitle, { color: c.textMuted }]}>
          {formatRecordType(record.type)} · {record.category}
        </Text>
      </View>

      <View style={cardStyle}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
            <Text style={[styles.value, { color: c.text }]}>{value || '—'}</Text>
          </View>
        ))}
      </View>

      {record.notes ? (
        <View style={cardStyle}>
          <Text style={cardTitleStyle}>Notes</Text>
          <Text style={bodyStyle}>{record.notes}</Text>
        </View>
      ) : null}

      <View style={cardStyle}>
        <Text style={cardTitleStyle}>Receipt</Text>
        {record.receiptPhotoUrl ? (
          <Pressable
            onPress={() => setViewerOpen(true)}
            accessibilityRole="imagebutton"
            accessibilityLabel="Open receipt full screen"
          >
            {/* contain: a tall receipt shows whole inside the 4:3 frame */}
            <Image
              source={{ uri: record.receiptPhotoUrl }}
              style={[styles.receipt, { backgroundColor: c.background }]}
              resizeMode="contain"
            />
          </Pressable>
        ) : (
          <Text style={mutedStyle}>No receipt</Text>
        )}
      </View>

      <View style={cardStyle}>
        <Text style={cardTitleStyle}>Reminder</Text>
        {record.setsReminder ? (
          <>
            <View style={styles.reminderLine}>
              <Ionicons
                name={reminderState === 'replaced' ? 'notifications-off-outline' : 'notifications'}
                size={18}
                color={reminderState === 'replaced' ? c.textMuted : c.primary}
              />
              <Text style={[bodyStyle, styles.flex]}>
                Due {formatDate(record.nextDueDate)}
                {typeof record.nextDueMileage === 'number'
                  ? ` or at ${formatMileage(record.nextDueMileage)}`
                  : ''}
              </Text>
            </View>
            <Text style={mutedStyle}>{reminderNote}</Text>
          </>
        ) : (
          <Text style={mutedStyle}>No reminder</Text>
        )}
      </View>

      <View style={styles.actions}>
        <AppButton
          title="Edit record"
          variant="secondary"
          onPress={() => navigation.navigate('RecordForm', { vehicleId, recordId })}
        />
        <AppButton title="Delete record" variant="danger" onPress={confirmDelete} loading={deleting} />
      </View>

      {/* Full-screen receipt. Tap anywhere to close; onRequestClose makes
          Android Back close it (without it, Back does nothing). */}
      <Modal
        visible={viewerOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setViewerOpen(false)}
      >
        <Pressable
          style={styles.viewer}
          onPress={() => setViewerOpen(false)}
          accessibilityLabel="Close receipt"
        >
          {record.receiptPhotoUrl && (
            <Image
              source={{ uri: record.receiptPhotoUrl }}
              style={styles.viewerImage}
              resizeMode="contain"
            />
          )}
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  banner: { textAlign: 'center', fontSize: 14 },
  heading: { gap: 4 },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 15 },
  card: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', paddingTop: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  label: { fontSize: 15 },
  value: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  body: { fontSize: 15, paddingBottom: 8 },
  receipt: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8, marginBottom: 8 },
  reminderLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, paddingBottom: 0 },
  actions: { gap: 12 },
  viewer: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  viewerImage: { width: '100%', height: '100%' },
});
