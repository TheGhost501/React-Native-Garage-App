import { Picker } from '@react-native-picker/picker';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, StyleSheet, Text, View } from 'react-native';

import AppButton from '../../components/AppButton';
import CenteredMessage from '../../components/CenteredMessage';
import FormField from '../../components/FormField';
import FormScreen from '../../components/FormScreen';
import PhotoPicker from '../../components/PhotoPicker';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getHighestRecordMileage } from '../../services/recordService';
import { deleteImage, uploadImage } from '../../services/storageService';
import { createVehicle, getVehicle, updateVehicle } from '../../services/vehicleService';
import { FUEL_TYPES } from '../../utils/constants';
import {
  makeRules,
  mileageRules,
  modelRules,
  plateRules,
  yearRules,
} from '../../utils/validators';

// No params → add mode. route.params.vehicleId → edit mode (pre-filled, saves with updateVehicle).
export default function VehicleFormScreen({ navigation, route }) {
  const { user } = useAuth();
  const c = useThemeColors();

  const vehicleId = route.params?.vehicleId;
  const isEdit = Boolean(vehicleId);

  // Starts true in edit mode, so the empty form never flashes before the data arrives.
  const [loadingVehicle, setLoadingVehicle] = useState(isEdit);
  const [loadFailed, setLoadFailed] = useState(null); // 'notFound' | 'error' | null
  // The photo URL as loaded, so a replaced or removed photo can be deleted from
  // Storage after saving. A ref: it never needs to re-render anything.
  const originalPhotoUrl = useRef(null);
  // Edit mode: the highest mileage on this car's records (null = no records).
  // The mileage can't go below it. A ref, read by `validate` at check time.
  const highestRecordMileage = useRef(null);

  // mileageRules (whole number, 0–2,000,000) first, then the record check.
  // Typos can still be fixed down to the highest record; a wrong record
  // itself is fixed by editing the record.
  const currentMileageRules = {
    ...mileageRules,
    validate: (v) => {
      const base = mileageRules.validate(v);
      if (base !== true) return base;
      const min = highestRecordMileage.current;
      return (
        min == null ||
        Number(v) >= min ||
        `Can't be lower than your service records (${min.toLocaleString()} km)`
      );
    },
  };

  const {
    control,
    handleSubmit,
    setFocus,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    // Everything is a string while editing (TextInput gives strings).
    // fuelType starts on a real option so the Picker and the form agree.
    defaultValues: {
      make: '',
      model: '',
      year: '',
      plate: '',
      currentMileage: '',
      fuelType: FUEL_TYPES[0],
      photo: null, // local file:// URI (new pick) or https URL (already uploaded)
    },
    mode: 'onTouched',
  });

  // Edit mode: load once. useEffect, not useFocusEffect: a refocus must not
  // wipe what the user has typed. defaultValues are only read on the first
  // render (before the data arrives), so the loaded values go in with reset().
  useEffect(() => {
    if (!isEdit) return;
    let active = true; // ignore a late answer if the user already left the screen

    const loadVehicle = async () => {
      try {
        // In parallel: one wait instead of two.
        const [v, maxRecordMileage] = await Promise.all([
          getVehicle(user.uid, vehicleId),
          getHighestRecordMileage(user.uid, vehicleId),
        ]);
        if (!active) return;
        highestRecordMileage.current = maxRecordMileage;
        if (!v) {
          setLoadFailed('notFound');
          return;
        }
        // Inputs need strings. Guards: a document edited by hand in the console
        // may miss a field or hold a fuel type the Picker doesn't have.
        originalPhotoUrl.current = v.photoUrl ?? null;
        reset({
          make: v.make ?? '',
          model: v.model ?? '',
          year: String(v.year ?? ''),
          plate: v.plate ?? '',
          currentMileage: String(v.currentMileage ?? ''),
          fuelType: FUEL_TYPES.includes(v.fuelType) ? v.fuelType : FUEL_TYPES[0],
          photo: v.photoUrl ?? null,
        });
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
  }, [isEdit, vehicleId, user.uid, reset]);

  // Convert here, not in the form: Firestore must get numbers, or sorting and
  // comparisons break. `await` keeps isSubmitting true for the upload AND the
  // save → spinner + no double tap the whole time.
  // Both modes send exactly these seven fields, never the loaded object, so id,
  // createdAt and the nextService* fields are never written back.
  const onSubmit = async (values) => {
    let uploadedUrl = null; // set only if this submit uploaded a new file

    try {
      // 1. Upload first: Firestore must only ever store a URL that exists.
      // An https value is the already-uploaded photo, so it's kept as is.
      let photoUrl = values.photo ?? null;
      if (photoUrl && !photoUrl.startsWith('http')) {
        photoUrl = await uploadImage(user.uid, photoUrl);
        uploadedUrl = photoUrl;
      }

      const data = {
        make: values.make.trim(),
        model: values.model.trim(),
        year: Number(values.year),
        plate: values.plate.trim().toUpperCase(),
        currentMileage: Number(values.currentMileage),
        fuelType: values.fuelType,
        photoUrl,
      };

      // 2. Save.
      if (isEdit) {
        await updateVehicle(user.uid, vehicleId, data);
      } else {
        await createVehicle(user.uid, data);
      }

      // 3. Only now delete the old file (replaced or removed). Before the save,
      // a failure would leave the vehicle pointing at a deleted photo.
      // Not awaited: deleteImage never throws, and the user shouldn't wait for it.
      const oldUrl = originalPhotoUrl.current;
      if (oldUrl && oldUrl !== photoUrl) deleteImage(oldUrl);

      navigation.goBack(); // pop the form so Back can't return to it
    } catch (e) {
      // The upload worked but the save didn't → nothing points at the new file.
      if (uploadedUrl) deleteImage(uploadedUrl);
      // Stay on the form so the user's input (and picked photo) isn't lost.
      Alert.alert('Could not save', e.message);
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
      {/* Native feature: camera / gallery. Optional, so no rules. */}
      <Controller
        control={control}
        name="photo"
        render={({ field: { value, onChange } }) => (
          <PhotoPicker
            label="Photo (optional)"
            value={value}
            onChange={onChange}
            disabled={isSubmitting}
          />
        )}
      />

      <Controller
        control={control}
        name="make"
        rules={makeRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Make"
            placeholder="e.g. Toyota"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.make?.message}
            autoCapitalize="words"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('model')}
          />
        )}
      />

      <Controller
        control={control}
        name="model"
        rules={modelRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Model"
            placeholder="e.g. Corolla"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.model?.message}
            autoCapitalize="words"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('year')}
          />
        )}
      />

      <Controller
        control={control}
        name="year"
        rules={yearRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Year"
            placeholder="e.g. 2018"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.year?.message}
            keyboardType="number-pad"
            returnKeyType="next"
            onSubmitEditing={() => setFocus('plate')}
          />
        )}
      />

      <Controller
        control={control}
        name="plate"
        rules={plateRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Licence plate"
            placeholder="e.g. CA 1234 AB"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.plate?.message}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => setFocus('currentMileage')}
          />
        )}
      />

      <Controller
        control={control}
        name="currentMileage"
        rules={currentMileageRules}
        render={({ field: { value, onChange, onBlur, ref } }) => (
          <FormField
            ref={ref}
            label="Current mileage (km)"
            placeholder="e.g. 120000"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.currentMileage?.message}
            keyboardType="number-pad"
            returnKeyType="done"
          />
        )}
      />

      {/* Non-text input #1. Picker has no label or border on Android, so wrap it to match FormField. */}
      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>Fuel type</Text>
        <View style={[styles.pickerBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Controller
            control={control}
            name="fuelType"
            render={({ field: { value, onChange } }) => (
              <Picker
                selectedValue={value}
                onValueChange={onChange}
                style={{ color: c.text }}
                dropdownIconColor={c.text}
                accessibilityLabel="Fuel type"
              >
                {FUEL_TYPES.map((f) => (
                  <Picker.Item key={f} label={f} value={f} />
                ))}
              </Picker>
            )}
          />
        </View>
      </View>

      <AppButton
        title={isEdit ? 'Save changes' : 'Save vehicle'}
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
      />
    </FormScreen>
  );
}

// Same label and box look as FormField.
const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  pickerBox: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
});
