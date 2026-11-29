import { Picker } from '@react-native-picker/picker';
import Slider from '@react-native-community/slider';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Switch, Text, View } from 'react-native';

import AppButton from '../../components/AppButton';
import CenteredMessage from '../../components/CenteredMessage';
import DateField from '../../components/DateField';
import FormField from '../../components/FormField';
import FormScreen from '../../components/FormScreen';
import PhotoPicker from '../../components/PhotoPicker';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { createRecord, getRecord, updateRecord } from '../../services/recordService';
import { deleteImage, uploadImage } from '../../services/storageService';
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

// The slider's range and step (edit mode: a value edited by hand in the
// console must not put the slider out of range).
const clampInterval = (km) => Math.min(30000, Math.max(1000, Math.round(km / 1000) * 1000));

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
    receipt: null, // local file:// URI (new pick) or https URL (already uploaded)
  };
};

const LOAD_FAILED = {
  vehicle: ['Vehicle not found', 'It may have been deleted.'],
  record: ['Record not found', 'It may have been deleted.'],
  error: ["Couldn't load this record", 'Check your internet connection and try again.'],
};

// Add mode: { vehicleId }. Edit mode: { vehicleId, recordId } (pre-filled, saves with updateRecord).
export default function RecordFormScreen({ navigation, route }) {
  const { user } = useAuth();
  const c = useThemeColors();
  const { vehicleId } = route.params;
  const recordId = route.params?.recordId;
  const isEdit = Boolean(recordId);

  // The vehicle is needed for the mileage default and the name at the top.
  // (The service reads it again itself, fresh, right before saving.)
  const [vehicle, setVehicle] = useState(null);
  const [loadingVehicle, setLoadingVehicle] = useState(true);
  const [loadFailed, setLoadFailed] = useState(null); // 'vehicle' | 'record' | 'error' | null
  // The receipt URL as loaded, so a replaced or removed receipt can be deleted
  // from Storage after saving. A ref: it never needs to re-render anything.
  const originalReceiptUrl = useRef(null);
  // A stored category that's no longer in the list (renamed, or edited in the
  // console) stays selectable, so saving never changes it behind the user's back.
  const [extraCategory, setExtraCategory] = useState(null);
  const categories = extraCategory ? [...RECORD_CATEGORIES, extraCategory] : RECORD_CATEGORIES;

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
  // the user has typed. defaultValues were read before the data arrived, so
  // the loaded values go in with reset().
  useEffect(() => {
    let active = true; // ignore a late answer if the user already left

    const loadData = async () => {
      try {
        // In parallel: one wait instead of two. The record is fetched by its
        // id, not passed in the route params (params should be small ids, and
        // a passed record could be out of date).
        const [v, r] = await Promise.all([
          getVehicle(user.uid, vehicleId),
          isEdit ? getRecord(user.uid, vehicleId, recordId) : null,
        ]);
        if (!active) return;
        if (!v) {
          setLoadFailed('vehicle');
          return;
        }
        if (isEdit && !r) {
          setLoadFailed('record');
          return;
        }
        setVehicle(v);

        const defaults = makeDefaults();
        if (!isEdit) {
          reset({ ...defaults, mileage: String(v.currentMileage ?? '') });
          return;
        }

        // Inputs need strings; the DateFields need Dates (getRecord already
        // converted the Timestamps). Guards: a doc edited by hand may miss a field.
        originalReceiptUrl.current = r.receiptPhotoUrl ?? null;
        if (r.category && !RECORD_CATEGORIES.includes(r.category)) setExtraCategory(r.category);
        reset({
          type: RECORD_TYPES.some((t) => t.value === r.type) ? r.type : defaults.type,
          category: r.category ?? defaults.category,
          title: r.title ?? '',
          date: r.date ?? defaults.date,
          mileage: String(r.mileage ?? ''),
          cost: typeof r.cost === 'number' ? String(r.cost) : '',
          notes: r.notes ?? '',
          setsReminder: Boolean(r.setsReminder),
          // Only nextDueMileage is stored; the slider shows the distance to it.
          interval:
            typeof r.nextDueMileage === 'number' && typeof r.mileage === 'number'
              ? clampInterval(r.nextDueMileage - r.mileage)
              : defaults.interval,
          // Reminder off → a year from today, so switching it on shows a sensible date.
          nextDueDate: r.nextDueDate ?? defaults.nextDueDate,
          receipt: r.receiptPhotoUrl ?? null,
        });
      } catch (e) {
        if (active) setLoadFailed('error');
      } finally {
        if (active) setLoadingVehicle(false);
      }
    };

    loadData();
    return () => {
      active = false;
    };
  }, [isEdit, vehicleId, recordId, user.uid, reset]);

  // Convert here, not in the form: Firestore must get numbers and Dates.
  // `await` keeps isSubmitting true for the upload AND the save → spinner + no double tap.
  // Both modes send exactly these fields, never the loaded record, so id and
  // createdAt are never written back.
  const onSubmit = async (values) => {
    let uploadedUrl = null; // set only if this submit uploaded a new file

    try {
      // 1. Upload first: Firestore must only ever store a URL that exists.
      // An https value is the already-uploaded receipt, so it's kept as is.
      let receiptPhotoUrl = values.receipt ?? null;
      if (receiptPhotoUrl && !receiptPhotoUrl.startsWith('http')) {
        receiptPhotoUrl = await uploadImage(user.uid, receiptPhotoUrl);
        uploadedUrl = receiptPhotoUrl;
      }

      const mileage = Number(values.mileage);
      const cost = values.cost.trim() ? Number(normalizeAmount(values.cost)) : null;

      const data = {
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
        receiptPhotoUrl,
      };

      // 2. Save. Either way the service re-reads the vehicle and recalculates
      // its reminder from all the records.
      if (isEdit) {
        await updateRecord(user.uid, vehicleId, recordId, data);
      } else {
        await createRecord(user.uid, vehicleId, data);
      }

      // 3. Only now delete the old receipt (replaced or removed). Before the
      // save, a failure would leave the record pointing at a deleted file.
      // Not awaited: deleteImage never throws, and the user shouldn't wait for it.
      const oldUrl = originalReceiptUrl.current;
      if (oldUrl && oldUrl !== receiptPhotoUrl) deleteImage(oldUrl);

      navigation.goBack(); // RecordDetails / VehicleDetails reload on focus
    } catch (e) {
      // The upload worked but the save didn't → nothing points at the new file.
      if (uploadedUrl) deleteImage(uploadedUrl);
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
    const [title, message] = LOAD_FAILED[loadFailed];
    return (
      <CenteredMessage
        title={title}
        message={message}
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
                {categories.map((cat) => (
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

      {/* Native feature: camera / gallery. Optional, so no rules.
          Receipts are tall, so the crop is portrait (3:4). */}
      <Controller
        control={control}
        name="receipt"
        render={({ field: { value, onChange } }) => (
          <PhotoPicker
            label="Receipt photo (optional)"
            aspect={[3, 4]}
            value={value}
            onChange={onChange}
            disabled={isSubmitting}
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

      <AppButton
        title={isEdit ? 'Save changes' : 'Save record'}
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
      />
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
