import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '../hooks/useThemeColors';

// Photo field: shows the image (local file:// or remote https URI) or a placeholder.
// `value` is the URI or null; `onChange` gets the new local URI, or null on remove.
// Doesn't upload anything: the form decides when to upload (on submit).
// `aspect` is the crop shape: [4, 3] for car photos, [3, 4] for (tall) receipts.
export default function PhotoPicker({
  value,
  onChange,
  label = 'Photo',
  disabled = false,
  aspect = [4, 3],
}) {
  const c = useThemeColors();

  const pickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect,
    quality: 0.6, // keeps files small (faster upload, less Storage)
  };

  // Permission denied → explain. If Android won't show the prompt again,
  // the only way back is the app's settings page, so offer a shortcut there.
  const explainDenied = (what, canAskAgain) => {
    const buttons = canAskAgain
      ? [{ text: 'OK' }]
      : [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ];
    Alert.alert(`${what} access needed`, `Allow ${what.toLowerCase()} access in Settings to add a photo.`, buttons);
  };

  const pick = async (requestPermission, launch, what) => {
    try {
      const { granted, canAskAgain } = await requestPermission();
      if (!granted) return explainDenied(what, canAskAgain);

      const result = await launch(pickerOptions);
      if (!result.canceled) onChange(result.assets[0].uri);
    } catch (e) {
      // e.g. no camera on the device
      Alert.alert('Could not open the ' + what.toLowerCase(), e.message);
    }
  };

  const takePhoto = () =>
    pick(ImagePicker.requestCameraPermissionsAsync, ImagePicker.launchCameraAsync, 'Camera');

  const pickFromGallery = () =>
    pick(ImagePicker.requestMediaLibraryPermissionsAsync, ImagePicker.launchImageLibraryAsync, 'Photo library');

  // Android shows at most 3 Alert buttons, so "Remove photo" is a separate link below.
  const openMenu = () =>
    Alert.alert(
      value ? 'Change photo' : 'Add photo',
      undefined,
      [
        { text: 'Take photo', onPress: takePhoto },
        { text: 'Choose from gallery', onPress: pickFromGallery },
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true },
    );

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>

      <Pressable
        onPress={openMenu}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={value ? 'Change photo' : 'Add photo'}
        style={({ pressed }) => [
          styles.frame,
          { backgroundColor: c.surface, borderColor: c.border },
          (pressed || disabled) && styles.dimmed,
        ]}
      >
        {value ? (
          // contain: a 4:3 photo fills the frame exactly; a tall receipt shows whole, not cut off
          <Image source={{ uri: value }} style={styles.image} resizeMode="contain" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="camera-outline" size={40} color={c.textMuted} />
            <Text style={[styles.hint, { color: c.textMuted }]}>Tap to add a photo</Text>
          </View>
        )}
      </Pressable>

      {value && !disabled && (
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.remove, { color: c.danger }]}>Remove photo</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  frame: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  dimmed: { opacity: 0.6 },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  hint: { fontSize: 14 },
  remove: { fontSize: 14, fontWeight: '600', alignSelf: 'flex-start' },
});
