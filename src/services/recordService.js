import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';

import { db } from '../config/firebase';

// Every service-record Firestore call lives here; screens never import firebase/firestore.
// Path: users/{uid}/vehicles/{vehicleId}/records/{recordId}

const vehicleDoc = (uid, vehicleId) => doc(db, 'users', uid, 'vehicles', vehicleId);
const recordsCol = (uid, vehicleId) => collection(vehicleDoc(uid, vehicleId), 'records');

// The highest mileage on any of the car's records, or null if it has none.
// The vehicle edit form uses it as the lowest allowed currentMileage, so the
// car can never show less than a service it already had.
// Reads one document: Firestore indexes single fields automatically.
export async function getHighestRecordMileage(uid, vehicleId) {
  const snap = await getDocs(
    query(recordsCol(uid, vehicleId), orderBy('mileage', 'desc'), limit(1)),
  );
  return snap.empty ? null : (snap.docs[0].data().mileage ?? null);
}

// POST: the record and the vehicle update go in ONE batch, so they land together
// or not at all. If the car was deleted meanwhile, batch.update fails and the
// whole batch fails, so no orphaned record is left behind.
// `vehicle` is the loaded vehicle object (needs id + currentMileage).
// JS Dates in `data` are saved as Firestore Timestamps automatically.
// Returns the new record's id.
export async function createRecord(uid, vehicle, data) {
  const vehicleRef = vehicleDoc(uid, vehicle.id);
  // doc() on a collection generates the ID locally, before the commit,
  // so the same batch can store it on the vehicle as nextServiceRecordId.
  const recordRef = doc(recordsCol(uid, vehicle.id));

  const batch = writeBatch(db);

  // receiptPhotoUrl is a default (Phase 9 adds receipts); timestamps go last
  // so the form can never overwrite them.
  batch.set(recordRef, {
    receiptPhotoUrl: null,
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Business rule 1: mileage only goes up automatically (an old service
  // with a lower reading must not roll the odometer back).
  // `?? 0`: a vehicle added by hand in the console may miss the field.
  const vehicleUpdate = {
    currentMileage: Math.max(vehicle.currentMileage ?? 0, data.mileage),
    updatedAt: serverTimestamp(),
  };

  // Business rule 2: a record with a reminder becomes the vehicle's next service.
  if (data.setsReminder) {
    Object.assign(vehicleUpdate, {
      nextServiceDate: data.nextDueDate,
      nextServiceMileage: data.nextDueMileage,
      nextServiceRecordId: recordRef.id,
    });
  }

  batch.update(vehicleRef, vehicleUpdate);
  await batch.commit();
  return recordRef.id;
}
