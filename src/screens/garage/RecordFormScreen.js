import { Picker } from '@react-native-picker/picker';
import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Switch, Text, View } from 'react-native';

import AppButton from '../../components/AppButton';
import CenteredMessage from '../../components/CenteredMessage';
import DateField from '../../components/DateField';
import FormField from '../../components/FormField';
import FormScreen from '../../components/FormScreen';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { createRecord } from '../../services/recordService';
import { getVehicle } from '../../services/vehicleService';
import { RECORD_CATEGORIES, RECORD_TYPES } from '../../utils/constants';
import {
  costRules,
  mileageRules,
  normalizeAmount,
  startOfDay,
  titleRules,
} from '../../utils/validators';

const addDays = (d, days) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
};

// A function, not a constant: `new Date()` must be "today" when the form
// opens, not when the module was first loaded.
const makeDefaults = () => {
  const today = new Date();
  const nextYear = new Date(today);
  nextYear.setFullYear(today.getFullYear() + 1);
  return {
    type: RECORD_TYPES[0].value,
    category: RECORD_CATEGORIES[0],
    title: '',
    date: today,
    mileage: '', // filled with the vehicle's mileage once it loads
    cost: '',
    notes: '',
    setsReminder: false,
    interval: 15000, // km until the next service; only nextDueMileage is saved
    nextDueDate: nextYear,
  };
};

// Add mode: { vehicleId }. Edit mode ({ vehicleId, recordId }) comes in Phase 9.
export default function RecordFormScreen({ navigation, route }) {
  const { user } = useAuth();
  const c = useThemeColors();
  const { vehicleId } = route.params;

  // The vehicle is needed for the mileage default and the name at the top.
  // (createRecord reads it again itself, fresh, right before saving.)
  const [vehicle, setVehicle] = useState(null);
  const [loadingVehicle, setLoadingVehicle] = useState(true);
  const [loadFailed, setLoadFailed] = useState(null); // 'notFound' | 'error' | null

  const {
    control,
    handleSubmit,
    setFocus,
    setError,
    reset,
    watch,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: makeDefaults(), mode: 'onTouched' });

  // Re-renders when these change: the reminder fields appear/disappear,
  // and the next-due picker's minimumDate follows the service date.
  const [setsReminder, serviceDate] = watch(['setsReminder', 'date']);

  // Load once. useEffect, not useFocusEffect: a refocus must not wipe what
  // the user has typed. defaultValues were read before the car arrived, so
  // the mileage default goes in with reset().
  useEffect(() => {
    let active = true; // ignore a late answer if the user already left

    const loadVehicle = async () => {
      try {
        const v = await getVehicle(user.uid, vehicleId);
        if (!active) return;
        if (!v) {
          setLoadFailed('notFound');
          return;
        }
        setVehicle(v);
        reset({ ...makeDefaults(), mileage: String(v.currentMileage ?? '') });
      } catch (e) {
        if (active) setLoadFailed('error');
      } finally {
        if (active) setLoadingVehicle(false);
      }
    };

    loadVehicle();
    return () => {
      active = false;
    };
  }, [vehicleId, user.uid, reset]);

  // Convert here, not in the form: Firestore must get numbers and Dates.
  // `await` keeps isSubmitting true → spinner + no double tap.
  const onSubmit = async (values) => {
    try {
      const mileage = Number(values.mileage);
      const cost = values.cost.trim() ? Number(normalizeAmount(values.cost)) : null;

      await createRecord(user.uid, vehicleId, {
        type: values.type,
        category: values.category,
        title: values.title.trim(),
        date: values.date,
        mileage,
        cost,
        notes: values.notes.trim(),
        setsReminder: values.setsReminder,
        nextDueDate: values.setsReminder ? values.nextDueDate : null,
        nextDueMileage: values.setsReminder ? mileage + values.interval : null,
      });

      navigation.goBack(); // VehicleDetails reloads on focus → new mileage shows
    } catch (e) {
      // Stay on the form so nothing typed is lost. RHF clears root on the next submit.
      setError('root', {
        message: "Couldn't save the record. Check your connection and try again.",
      });
    }
  };

  if (loadingVehicle) {
    return <CenteredMessage loading />;
  }

  if (loadFailed) {
    return (
      <CenteredMessage
        title={loadFailed === 'notFound' ? 'Vehicle not found' : "Couldn't load this vehicle"}
        message={
          loadFailed === 'notFound'
            ? 'It may have been deleted.'
            : 'Check your internet connection and try again.'
        }
        actionLabel="Go back"
        onAction={() => navigation.goBack()}
      />
    );
  }

  return (
    <FormScreen>
      <Text style={[styles.vehicleName, { color: c.textMuted }]}>
        {vehicle.make} {vehicle.model} · {vehicle.plate}
      </Text>

      {/* Non-text input: Picker (wrapped to look like FormField, as in VehicleForm). */}
      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>Type</Text>
        <View style={[styles.pickerBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Controller
            control={control}
            name="type"
            render={({ field: { value, onChange } }) => (
              <Picker
                selectedValue={value}
                onValueChange={onChange}
                enabled={!isSubmitting}
                style={{ color: c.text }}
                dropdownIconColor={c.text}
                accessibilityLabel="Type"
              >
                {RECORD_TYPES.map((t) => (
                  <Picker.Item key={t.value} label={t.label} value={t.value} />
                ))}
              </Picker>
            )}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>Category</Text>
        <View style={[styles.pickerBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Controller
            control={control}
            name="category"
            render={({ field: { value, onChange } }) => (
              <Picker
                selectedValue={value}
                onValueChange={onChange}
                enabled={!isSubmitting}
                style={{ color: c.text }}
                dropdownIconColor={c.text}
                accessibilityLabel="Category"
              >
                {RECORD_CATEGORIES.map((cat) => (
                  <Picker.Item key={cat} label={cat} value={cat} />
                ))}
              </Picker>
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="title"
        rules={titleRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Title"
            placeholder="e.g. Oil and filter change"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.title?.message}
            autoCapitalize="sentences"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('mileage')}
          />
        )}
      />

      {/* Non-text input: date picker. No future services.
          deps: changing the service date re-checks "next due must be after it". */}
      <Controller
        control={control}
        name="date"
        rules={{ deps: ['nextDueDate'] }}
        render={({ field: { value, onChange, onBlur } }) => (
          <DateField
            label="Service date"
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            maximumDate={new Date()}
            error={errors.date?.message}
            disabled={isSubmitting}
          />
        )}
      />

      <Controller
        control={control}
        name="mileage"
        rules={mileageRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Mileage at service (km)"
            placeholder="e.g. 120000"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.mileage?.message}
            keyboardType="number-pad"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('cost')}
          />
        )}
      />

      <Controller
        control={control}
        name="cost"
        rules={costRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Cost (optional)"
            placeholder="e.g. 45.90"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.cost?.message}
            keyboardType="decimal-pad"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('notes')}
          />
        )}
      />

      <Controller
        control={control}
        name="notes"
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Notes (optional)"
            placeholder="Parts used, workshop, anything to remember"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            multiline
            maxLength={500}
            textAlignVertical="top"
            style={styles.notes}
          />
        )}
      />

      {/* Non-text input: Switch. */}
      <Controller
        control={control}
        name="setsReminder"
        render={({ field: { value, onChange } }) => (
          <View style={styles.switchRow}>
            <Text style={[styles.label, { color: c.text }]}>Set next service reminder</Text>
            <Switch
              value={value}
              onValueChange={onChange}
              disabled={isSubmitting}
              trackColor={{ true: c.primary, false: c.border }}
              thumbColor={c.surface}
              accessibilityLabel="Set next service reminder"
            />
          </View>
        )}
      />

      {setsReminder && (
        <>
          {/* Non-text input: Slider, with the live value in the label. */}
          <Controller
            control={control}
            name="interval"
            render={({ field: { value, onChange } }) => (
              <View style={styles.field}>
                <Text style={[styles.label, { color: c.text }]}>
                  Next service in {value.toLocaleString()} km
                </Text>
                <Slider
                  value={value}
                  onValueChange={onChange}
                  minimumValue={1000}
                  maximumValue={30000}
                  step={1000}
                  disabled={isSubmitting}
                  minimumTrackTintColor={c.primary}
                  maximumTrackTintColor={c.border}
                  thumbTintColor={c.primary}
                  accessibilityLabel="Kilometres until the next service"
                />
              </View>
            )}
          />

          {/* Cross-field rule. getValues reads the CURRENT values at check time;
              the setsReminder guard means a hidden field can never block submit. */}
          <Controller
            control={control}
            name="nextDueDate"
            rules={{
              validate: (v) =>
                !getValues('setsReminder') ||
                startOfDay(v) > startOfDay(getValues('date')) ||
                'Must be after the service date',
            }}
            render={({ field: { value, onChange, onBlur } }) => (
              <DateField
                label="Next service due"
                value={value}
                onChange={onChange}
                onBlur={onBlur}
                minimumDate={addDays(startOfDay(serviceDate), 1)}
                error={errors.nextDueDate?.message}
                disabled={isSubmitting}
              />
            )}
          />
        </>
      )}

      {errors.root && (
        <Text style={[styles.submitError, { color: c.danger }]}>{errors.root.message}</Text>
      )}

      <AppButton title="Save record" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
    </FormScreen>
  );
}

// Label and box look match FormField.
const styles = StyleSheet.create({
  vehicleName: { fontSize: 14 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  pickerBox: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  notes: { minHeight: 96 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  submitError: { fontSize: 14, textAlign: 'center' },
});
