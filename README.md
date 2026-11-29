# GarageBook

A mobile app for tracking the status of your cars: maintenance, repairs, mileage and upcoming services.

Built with **React Native (Expo)**, **React Navigation** and **Firebase** (Authentication + Cloud Firestore + Cloud Storage).

> 📦 **Android APK:** [Download from the EAS build page](https://expo.dev/accounts/ilyas_shepard/projects/garagebook/builds/796fc9c3-303a-44f1-9faa-ae6843f42777)

---

## Tech Stack

| Area | Technology |
|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19 (JavaScript) |
| Navigation | React Navigation 7: Native Stack + Bottom Tabs |
| Backend | Firebase Authentication (email/password), Cloud Firestore, Cloud Storage (photos) |
| Session storage | Firebase Auth persistence backed by `expo-secure-store` |
| Native features | `expo-image-picker` (camera + gallery) |
| Forms | React Hook Form |
| Inputs | `@react-native-community/datetimepicker`, `@react-native-community/slider`, `@react-native-picker/picker`, `Switch` |

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- The **Expo Go** app on an Android/iOS device, or an Android emulator
- A Firebase project on the **Blaze** plan (Cloud Storage requires it; normal use stays inside the free allowance)

### 1. Install dependencies

```bash
git clone <repository-url>
cd React-Native-Project
npm install
```

### 2. Configure Firebase

1. In the [Firebase console](https://console.firebase.google.com/) create a project.
2. **Authentication** → Sign-in method → enable **Email/Password**.
3. **Firestore Database** → create a database, then set these security rules:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```

4. **Storage** → Get started (a US region such as `us-west1` keeps it in the free allowance), then set these rules:

   ```
   rules_version = '2';
   service firebase.storage {
     match /b/{bucket}/o {
       match /users/{userId}/{allPaths=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```

5. Project settings → **Your apps** → add a **Web app** and copy its config.
6. Copy `.env.example` to `.env` and fill in the values:

   ```bash
   cp .env.example .env
   ```

### 3. Run the app

```bash
npx expo start
```

Scan the QR code with Expo Go, or press `a` to open an Android emulator.
After changing `.env`, restart with a cleared cache: `npx expo start -c`.

### 4. Build the APK

The `preview` profile in `eas.json` builds an installable APK on EAS (an [expo.dev](https://expo.dev) account is needed). `.env` is git-ignored, so EAS never receives it: add the 6 `EXPO_PUBLIC_FIREBASE_*` values as EAS environment variables for the `preview` environment first, or the APK shows "Firebase is not configured".

```bash
npx eas-cli@latest login
npx eas-cli@latest env:push --environment preview --path .env
npx eas-cli@latest build -p android --profile preview
```

## Project Structure

```
src/
├── App.js                 # Providers (safe area, auth) + root navigator
├── components/            # Reusable UI: AppButton, FormField, DateField, FormScreen, CenteredMessage, VehicleCard, RecordItem, UpcomingItem, StatusBadge, PhotoPicker
├── config/firebase.js     # Firebase app, Auth (secure persistence), Firestore, Storage
├── contexts/AuthContext.js
├── hooks/                 # useThemeColors
├── navigation/            # RootNavigator, AuthStack, AppTabs, GarageStack
├── screens/
│   ├── auth/              # Login, Register
│   ├── garage/            # VehicleList, VehicleDetails, RecordDetails, VehicleForm, RecordForm
│   └── main/              # Upcoming, Profile
├── services/              # Firestore data access, photo uploads (Storage), secure storage adapter
├── theme/                 # Colors
└── utils/                 # Validation rules, auth error messages, display formatting (dates, km, costs, time left), the reminder rule, the service status, constants (fuel types, record types and categories)
```

---

# Functional Guide

## 1. Project Overview

**Application Name:**

GarageBook

**Application Category / Topic:**

Automotive / Productivity: vehicle maintenance tracking

**Main Purpose:**

GarageBook helps car owners keep a complete service history for each of their vehicles in one place. Users register their vehicles and log every maintenance job, repair and inspection with its date, mileage, cost and an optional photo of the receipt. When a record includes a reminder (next due date and/or mileage), the app works out each vehicle's status (**Up to date**, **Due soon** or **Overdue**) so the user always knows which car needs attention next.

## 2. User Access & Permissions

### Guest (Not Authenticated)

- **Available screens or actions:** Only the **Login** and **Register** screens. A guest can create an account or log in; no vehicle data or app screens are reachable without authentication.

### Authenticated User

- **Main sections / tabs:**
  - **Garage**: list of the user's vehicles with their current status
  - **Upcoming**: every vehicle with a service reminder, most urgent first (Overdue, then Due soon, then Up to date), with how many days and km are left
  - **Profile**: account email and sign-up date, number of vehicles and service records, total amount spent, and Log out (with confirmation)
- **Details screens:**
  - **Vehicle Details**: photo, make/model/year, plate, fuel type, current mileage, status, total spent, a **Reminders** card with every active reminder (soonest first), and the vehicle's service history
  - **Record Details**: type, category, date, mileage, cost, notes, receipt photo (tap to view full screen) and reminder information of a single service record, including whether its reminder is the vehicle's next service or has been replaced by a newer one
- **Create / Edit / Delete actions:**
  - **Vehicles:** add a new vehicle, edit its data (including the current mileage and photo), delete it (with confirmation; its records are deleted too)
  - **Service records:** add a record to a vehicle, edit it, delete it (with confirmation)
  - Users can only see and modify their own data (enforced by Firestore security rules).

## 3. Authentication & Session Handling

### Authentication Flow

1. **App start:** The app checks that Firebase is configured and initializes Firebase Auth. While Firebase restores any saved session, a loading screen ("Restoring your session...") is shown.
2. **Authentication check:** `AuthContext` subscribes to Firebase's `onAuthStateChanged`. When it reports a user, the user is stored in context; when it reports `null`, the user is treated as a guest.
3. **Successful login or registration:** Firebase signs the user in (`signInWithEmailAndPassword` / `createUserWithEmailAndPassword`). `onAuthStateChanged` fires with the new user, and the root navigator automatically switches from the Auth stack to the main app tabs.
4. **Logout:** The user taps **Log out** on the Profile tab and confirms. `signOut` clears the Firebase session and the stored credentials, `onAuthStateChanged` fires with `null`, and the root navigator switches back to the Login screen.

### Session Persistence

- **How is the user session stored?** Firebase Auth is initialized with a custom persistence layer (`getReactNativePersistence`) backed by **`expo-secure-store`**, so the session tokens are kept encrypted in the Android Keystore / iOS Keychain, **not in AsyncStorage**. The adapter converts Firebase's storage keys to the characters SecureStore allows and splits large values into chunks.
- **How is automatic login handled after app restart?** On startup Firebase reads the saved session from secure storage and refreshes the ID token if needed. `onAuthStateChanged` then reports the restored user and the app opens directly on the Garage tab, without showing the Login screen.

## 4. Navigation Structure

### Root Navigation Logic

A root **Native Stack** renders exactly one branch based on the auth state from `AuthContext`:

- no user → **Auth stack** (Login, Register)
- logged-in user → **App tabs**

Because the app screens are not registered at all while logged out, they cannot be reached manually without a valid session (protected routes).

### Main Navigation

- **Bottom Tab Navigator** with **3 tabs:** Garage, Upcoming, Profile.

### Nested Navigation

- **Is there nested navigation?** Yes. The **Garage** tab contains its own **Native Stack** (a Stack inside a Tab, inside the root Stack). The Upcoming tab also navigates into the Garage stack to open a vehicle's details, always on top of the vehicle list, so Back returns to the Garage.
- **What type of screens are included?**
  - Auth stack: `Login`, `Register`
  - Garage stack: `VehicleList` → `VehicleDetails` → `RecordDetails`, plus `VehicleForm` (add/edit) and `RecordForm` (add/edit)
  - Tabs: `Upcoming`, `Profile`
  - Dynamic screens (built from route params): `VehicleDetails`, `RecordDetails`, `VehicleForm` (edit mode), `RecordForm`

## 5. List → Details Flow

### List / Overview Screen

- **What type of data is displayed?** The **Garage** list (`FlatList`) shows the user's vehicles loaded from Firestore. Each card shows the photo, make and model, plate, current mileage and a status badge (Up to date / Due soon / Overdue, or "No reminder"). The **Vehicle Details** screen contains a second list: the vehicle's service records, newest first.
- **How does the user interact with the list?** Tap a card to open its details, **pull down to refresh** the list from Firestore, use the "+" button to add a new vehicle, and **Add service record** on Vehicle Details to log a service.

### Details Screen

- **How is navigation triggered?** Tapping a vehicle card calls `navigation.navigate('VehicleDetails', { vehicleId })`. Tapping a service record calls `navigation.navigate('RecordDetails', { vehicleId, recordId })`.
- **What data is received via route parameters?** Only the IDs (`vehicleId`, and `recordId` for records). The details screen uses them to fetch the latest document from Firestore, so it always shows fresh data. The form screens receive the same IDs to switch between **add** and **edit** mode.

## 6. Data Source & Backend

### Backend Type

- [ ] **Simulated backend:** MockAPI / DummyJSON
- [x] **Real backend:** Firebase

**Backend details:**

- **Firebase Authentication:** email/password accounts.
- **Cloud Firestore:** stores all app data per user:

  ```
  users/{uid}/vehicles/{vehicleId}
      make, model, year, plate, fuelType, photoUrl, currentMileage,
      nextServiceDate, nextServiceMileage, nextServiceRecordId, createdAt, updatedAt
  users/{uid}/vehicles/{vehicleId}/records/{recordId}
      type, category, title, date, mileage, cost, notes, receiptPhotoUrl,
      setsReminder, nextDueDate, nextDueMileage, createdAt, updatedAt
  ```

- **Cloud Storage:** vehicle and receipt photos are uploaded to `users/{uid}/photos/`, and their download URL is saved on the document. Replacing or removing a photo deletes the old file. Deleting a record deletes its receipt, and deleting a vehicle deletes its photo and all its receipts.
- Firestore and Storage security rules allow each user to read and write only their own `users/{uid}` subtree.

## 7. Data Operations (CRUD)

### Read (GET)

- `VehicleList`: `getDocs` on `users/{uid}/vehicles`, ordered by creation date.
- `VehicleDetails`: `getDoc` for the vehicle plus `getDocs` on its `records` subcollection, ordered by date.
- `RecordDetails`: `getDoc` for a single record, plus the vehicle's records to show whether its reminder is still active.
- `Upcoming`: `getDocs` on the user's vehicles; those with a next service set, sorted by status, then by due date.
- `Profile`: the user's vehicles plus every vehicle's records (read in parallel) to count them and add up the costs.
- Every data screen supports pull-to-refresh and reloads when it regains focus.

### Create (POST)

- **Add Vehicle** form → `addDoc` into `vehicles`.
- **Add Record** form → a Firestore **`writeBatch`** that adds the record and updates the parent vehicle in one atomic operation (raises `currentMileage` if the record's mileage is higher, and recalculates the vehicle's next service; see the reminder rule below).

### Update / Delete (Mutation)

- **Which operation is implemented?** Both.
  - **Update:** edit a vehicle (`updateDoc`), including its mileage and photo; edit a service record (batch update of the record and the vehicle's mileage and next service).
  - **Delete:** delete a service record (a batch that deletes it and recalculates the vehicle's next service); delete a vehicle together with all its records (batch delete). Both ask for confirmation first.
- **How is the UI updated after the change?** After a successful write the form navigates back, and the previous screen reloads its data when it regains focus, so the list and details always match Firestore. While saving, the submit button shows a spinner and is disabled to prevent double submissions.

**Mileage rule:** a vehicle's `currentMileage` never decreases automatically. Adding or editing a record only raises it, and deleting a record does not lower it. The user can lower it by editing the vehicle (e.g. to fix a typo), but not below the highest mileage of its service records.

**Reminder rule:** for each category (Oil change, Brakes, …) only the newest service counts: a newer oil change replaces the old oil-change reminder. Every such service with **Set reminder** on is an *active reminder*, so a car can have several. The vehicle's next service is the active reminder **due first**. It is recalculated from all the vehicle's records in the same batch whenever a record is added, edited or deleted, so deleting the record behind the next service makes the next active reminder take over.

**Status rule:** the status is worked out on the device from today's date and the vehicle's current mileage, so it is never stale and never stored. **Overdue:** the due date has passed or the mileage is past the target. **Due soon:** due within 30 days or 1,000 km (a service due today, or exactly at the target mileage, counts as Due soon). **Up to date:** otherwise. Whichever of date and mileage comes first decides. A vehicle without an active reminder shows "No reminder".

## 8. Forms & Validation

### Forms Used

- **Login form**: email, password
- **Register form**: email, password, confirm password
- **Vehicle form (add/edit)**: make, model, year, plate, fuel type (**Picker**), current mileage, photo (**Image Picker**)
- **Service record form (add/edit)**: type and category (**Picker**), title, date (**DateTimePicker**), mileage, cost, notes, receipt photo, "Set reminder" (**Switch**), service interval in km (**Slider**, 1,000–30,000 km), next due date (**DateTimePicker**)

### Validation Rules

- **Email:** required; at least 6 characters; valid email format.
- **Login password:** required only (Firebase checks whether it is correct).
- **Vehicle make / model:** required; 2–30 characters.
- **Year:** required; whole number; between 1950 and next year.
- **Plate number:** required; 4–10 characters; only letters, digits, spaces and dashes.
- **Vehicle current mileage:** required; whole number; 0–2,000,000 km; when editing, not lower than the highest mileage of the vehicle's service records.
- **Record title:** required; 3–60 characters (spaces at the ends don't count).
- **Service date:** today or earlier (future dates can't be picked).
- **Field with multiple validation rules:**
  - **Password:** required + at least 6 characters + must contain at least one digit.
  - **Confirm password:** required + must match the password.
  - **Record mileage:** required + whole number + not negative + at most 2,000,000 km.
  - **Next due date** (when a reminder is on): required + must be after the service date. Earlier days can't be picked, and the rule is checked again whenever the service date changes. When the reminder is off, these fields are hidden and never block saving.
- **Cost:** optional; if filled, a number ≥ 0 with at most 2 decimals (a dot or a comma is accepted, e.g. `45.90` or `45,90`). Amounts are shown in euros (€).

Errors appear under each field once it has been touched, and for every invalid field when the form is submitted. The submit button shows a loading spinner while saving and ignores extra taps.

All forms keep the focused field above the on-screen keyboard (also in landscape on tablets) and stay clear of the system navigation bar. Tapping a button closes the keyboard.

## 9. Native Device Features

### Used Native Feature(s)

- [x] Camera / Image Picker
- [ ] Location / Maps
- [ ] Biometrics
- [ ] Sensors

### Usage Description

- **Where is it used?** In the **Vehicle form** (vehicle photo) and the **Service record form** (receipt photo).
- **What functionality does it provide?** The user chooses **Take photo** (camera) or **Choose from gallery**. The app asks for permission, lets the user crop the image, uploads it and saves its URL on the vehicle or record. The vehicle photo appears on the Garage list and the Vehicle Details screen. The receipt photo (cropped in portrait) appears on Record Details, where tapping it opens it full screen, so the user keeps proof of each repair. A **Remove photo** link clears it again. If permission is denied, the app explains why it is needed (with an **Open Settings** button when Android won't ask again), and the form can still be saved without a photo.

## 10. Typical User Flow

1. The user opens GarageBook for the first time, taps **No account? Register**, and creates an account with email and password. They land on the empty **Garage** tab.
2. They tap **Add vehicle**, fill in make, model, year, plate, fuel type and current mileage, take a photo of the car, and save. The car appears in the list, marked "No reminder" until a service with a reminder is logged.
3. They open the car and tap **Add service record** ("Oil change"), set the date and mileage, enter the cost, photograph the receipt, turn on **Set reminder** and choose a 15,000 km interval with the slider. The vehicle is now **Up to date** and appears on the **Upcoming** tab.
4. Over time the user updates the mileage or logs repairs. When a service gets close, the car is marked **Due soon** (and later **Overdue**) on the Garage and **Upcoming** tabs. The user can edit or delete wrong records at any time.
5. The user closes the app. When they reopen it, they are still logged in and go straight to their garage. They log out from the **Profile** tab.

## 11. Error & Edge Case Handling

- **Authentication errors:** Firebase error codes are mapped to clear messages shown on the form, for example "Wrong email or password" (`auth/invalid-credential`), "This email is already registered" (`auth/email-already-in-use`), "Too many attempts, try again later" (`auth/too-many-requests`) and "No internet connection" (`auth/network-request-failed`). The submit button shows a loading state while the request runs.
- **Network or data errors:** Every screen that loads data has **loading**, **error** and **success** states. If loading fails, an error message with a **Retry** button is shown. If a pull-to-refresh fails while data is already on screen, the list stays visible and a short "Couldn't refresh" line appears above it. Failed saves or deletes show an alert (or, on the service record form, an error message above the Save button) and keep the form data so nothing is lost. If a vehicle or record no longer exists (e.g. deleted on another device), the details screen shows "Not found" and a button to go back. On the Profile tab only the statistics card waits for Firestore (with its own spinner, error and **Retry**), so the email and **Log out** always work, even offline. If the app starts without a Firebase configuration, it shows a setup message instead of crashing.
- **Empty or missing data states:** An empty garage shows "No vehicles yet" with an **Add your first vehicle** button. A vehicle without records shows "No service history yet". The Upcoming tab shows "All caught up 🎉" when no vehicle has a reminder. Total spent shows "—" until a record has a cost. Missing optional data (no photo, no cost, no reminder) is shown with placeholders such as a default car icon or "Not set".
