import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import { pickReminder } from '../utils/reminders';
import { deleteImage } from './storageService';
import { listVehicles } from './vehicleService';

// Every service-record Firestore call lives here; screens never import firebase/firestore.
// Path: users/{uid}/vehicles/{vehicleId}/records/{recordId}

const vehicleDoc = (uid, vehicleId) => doc(db, 'users', uid, 'vehicles', vehicleId);
const recordsCol = (uid, vehicleId) => collection(vehicleDoc(uid, vehicleId), 'records');
const recordDoc = (uid, vehicleId, recordId) => doc(recordsCol(uid, vehicleId), recordId);

// Firestore Timestamp → JS Date, so screens only ever see Date objects.
// `?.` twice: the field may be missing/null, and a pending serverTimestamp() has no toDate yet.
const toDate = (ts) => ts?.toDate?.() ?? null;

const mapRecord = (snap) => {
  const d = snap.data();
  return {
    id: snap.id,
    ...d,
    date: toDate(d.date),
    nextDueDate: toDate(d.nextDueDate),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
};

// The vehicle's three next-service fields, from the record that wins (or none).
// Business rules 2 + 3: recalculated from ALL records on every write, so
// adding, editing and deleting never need special cases.
const reminderFields = (r) =>
  r
    ? {
        nextServiceDate: r.nextDueDate,
        nextServiceMileage: r.nextDueMileage,
        nextServiceRecordId: r.id,
      }
    : { nextServiceDate: null, nextServiceMileage: null, nextServiceRecordId: null };

// Every write reads the vehicle and all its records first (in parallel):
// a batch can only write, so the reads decide WHAT to write, and they are
// fresh, never a vehicle the form loaded minutes ago.
async function loadVehicleAndRecords(uid, vehicleId) {
  const [vehicleSnap, recordsSnap] = await Promise.all([
    getDoc(vehicleDoc(uid, vehicleId)),
    getDocs(recordsCol(uid, vehicleId)),
  ]);
  return {
    vehicle: vehicleSnap.exists() ? vehicleSnap.data() : null,
    records: recordsSnap.docs.map(mapRecord),
  };
}

// GET all: newest service first.
export async function listRecords(uid, vehicleId) {
  const snap = await getDocs(query(recordsCol(uid, vehicleId), orderBy('date', 'desc')));
  return snap.docs.map(mapRecord);
}

// GET one: null if it's gone (e.g. deleted on another device), so the screen can show "not found".
export async function getRecord(uid, vehicleId, recordId) {
  const snap = await getDoc(recordDoc(uid, vehicleId, recordId));
  return snap.exists() ? mapRecord(snap) : null;
}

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

// Profile stats: how many cars and records, and what the records cost in total.
// One listVehicles, then every car's records in parallel (one wait, not N).
// costCount lets the screen show "—" instead of a misleading "0.00 €"
// when nothing has a cost yet (same rule as VehicleDetails' Total spent).
// Only `cost` is needed, so the docs aren't run through mapRecord.
export async function getGarageStats(uid) {
  const vehicles = await listVehicles(uid);
  const snaps = await Promise.all(vehicles.map((v) => getDocs(recordsCol(uid, v.id))));

  let totalCost = 0;
  let costCount = 0;
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const { cost } = d.data();
      // cost is optional (null); skip anything that isn't a number
      if (typeof cost === 'number') {
        totalCost += cost;
        costCount += 1;
      }
    }
  }
  // Every snapshot is already loaded, so the record count costs no extra read.
  const recordCount = snaps.reduce((n, snap) => n + snap.size, 0);
  return { vehicleCount: vehicles.length, recordCount, totalCost, costCount };
}

// POST: the record and the vehicle update go in ONE batch, so they land
// together or not at all. JS Dates in `data` are saved as Timestamps.
// Returns the new record's id.
export async function createRecord(uid, vehicleId, data) {
  const { vehicle, records } = await loadVehicleAndRecords(uid, vehicleId);
  if (!vehicle) throw new Error('This vehicle no longer exists.');

  // doc() on a collection generates the ID locally, before the commit,
  // so the same batch can store it on the vehicle as nextServiceRecordId.
  const recordRef = doc(recordsCol(uid, vehicleId));
  const newRecord = { receiptPhotoUrl: null, ...data };

  const batch = writeBatch(db);
  // Timestamps go last so the form can never overwrite them.
  batch.set(recordRef, { ...newRecord, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

  // Rule 1: mileage only goes up automatically (an old service with a lower
  // reading must not roll the odometer back). `?? 0`: a vehicle added by
  // hand in the console may miss the field.
  batch.update(vehicleDoc(uid, vehicleId), {
    currentMileage: Math.max(vehicle.currentMileage ?? 0, data.mileage),
    ...reminderFields(pickReminder([...records, { ...newRecord, id: recordRef.id }])),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return recordRef.id;
}

// PUT: same idea. The edited record replaces its old version in memory
// before the reminder is recalculated.
export async function updateRecord(uid, vehicleId, recordId, data) {
  const { vehicle, records } = await loadVehicleAndRecords(uid, vehicleId);
  const old = records.find((r) => r.id === recordId);
  if (!vehicle || !old) throw new Error('This record no longer exists.');

  const updated = records.map((r) => (r === old ? { ...old, ...data } : r));

  const batch = writeBatch(db);
  batch.update(recordDoc(uid, vehicleId, recordId), { ...data, updatedAt: serverTimestamp() });
  // Rule 1: only up. Editing an old record to a lower reading changes nothing.
  batch.update(vehicleDoc(uid, vehicleId), {
    currentMileage: Math.max(vehicle.currentMileage ?? 0, data.mileage),
    ...reminderFields(pickReminder(updated)),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

// DELETE: the record, and the recalculated reminder, in one batch. If this
// record set the reminder, the next active one takes over (or none).
// The receipt is deleted after the commit: a failed batch keeps the photo.
export async function deleteRecord(uid, vehicleId, recordId) {
  const { vehicle, records } = await loadVehicleAndRecords(uid, vehicleId);
  const receiptUrl = records.find((r) => r.id === recordId)?.receiptPhotoUrl ?? null;

  const batch = writeBatch(db);
  batch.delete(recordDoc(uid, vehicleId, recordId)); // already gone is fine
  // Skip if the car is gone: update() on a missing doc would fail the whole batch.
  if (vehicle) {
    batch.update(vehicleDoc(uid, vehicleId), {
      ...reminderFields(pickReminder(records.filter((r) => r.id !== recordId))),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();

  await deleteImage(receiptUrl); // best-effort, never throws
}
