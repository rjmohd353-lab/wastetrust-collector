import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase.js";

export function subscribeHouseholds(callback, onError) {
  const q = query(collection(db, "households"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  );
}

export function subscribeCollectors(callback, onError) {
  const q = query(collection(db, "collectors"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  );
}

export function subscribeCollections(callback, onError) {
  const q = query(collection(db, "collections"), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  );
}

export async function createCollectionRecord(user, household, collector, form) {
  const code = `COL-${Date.now().toString().slice(-6)}`;
  const record = {
    code,
    householdId: household.id,
    householdName: household.name,
    householdQrId: household.qrCodeId,
    collectorId: collector.id,
    collectorName: collector.name,
    category: form.category,
    collectedWeightKg: Number(form.weight),
    receivedWeightKg: null,
    diffKg: null,
    toleranceKg: Math.max(0.1, Number((Number(form.weight) * 0.1).toFixed(2))),
    state: "Awaiting facility",
    pickupDate: form.date,
    qrIdentityChecked: true,
    notes: (form.notes || "").trim(),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, "collections"), record);

  await addDoc(collection(db, "audit_logs"), {
    action: "PICKUP_RECORDED",
    entityType: "collection",
    entityId: docRef.id,
    actorUid: user.uid,
    actorEmail: user.email || "",
    details: `${code}: ${household.name} (${household.qrCodeId}) · ${record.collectedWeightKg} kg ${form.category}`,
    createdAt: serverTimestamp(),
  }).catch(() => {});

  return docRef;
}
