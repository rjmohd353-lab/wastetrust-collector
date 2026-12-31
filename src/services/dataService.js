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
  const q = collection(db, "collectors");
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      console.log("Loaded collectors from Firestore:", list);
      callback(list);
    },
    (err) => {
      console.error("Collectors fetch error:", err);
      if (onError) onError(err);
    }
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
  const ai = form.aiVerification || null;

  // Important: AI APPROVED never means RECONCILED — facility confirmation is still required
  const initialState =
    ai?.aiDecision === "APPROVED" ? "Awaiting facility" : "Needs review";

  const record = {
    code,
    householdId: household.id,
    householdName: household.name,
    householdQrId: household.qrCodeId,
    collectorId: collector.id,
    collectorName: collector.name,
    category: form.category,
    compartment: form.compartment || "",
    collectedWeightKg: Number(form.weight),
    receivedWeightKg: null,
    diffKg: null,
    toleranceKg: Math.max(0.1, Number((Number(form.weight) * 0.1).toFixed(2))),
    state: initialState,
    pickupDate: form.date,
    qrIdentityChecked: true,
    notes: (form.notes || "").trim(),

    // AI Waste Disposal Verification fields
    aiVerificationStatus: ai?.aiVerificationStatus || "PENDING",
    aiDecision: ai?.aiDecision || "NEEDS_REVIEW",
    aiConfidence: typeof ai?.aiConfidence === "number" ? ai.aiConfidence : 0,
    aiReason: ai?.aiReason || "Pending manual review.",
    aiWasteDetected: Boolean(ai?.aiWasteDetected),
    aiBinDetected: Boolean(ai?.aiBinDetected),
    aiCategoryMatch: Boolean(ai?.aiCategoryMatch),
    aiEvidenceQuality: ai?.aiEvidenceQuality || "INSUFFICIENT",
    aiModel: ai?.aiModel || "none",
    aiWarnings: Array.isArray(ai?.aiWarnings) ? ai.aiWarnings : [],
    aiVerifiedAt: ai ? serverTimestamp() : null,
    manualReviewStatus: ai?.manualReviewStatus || "PENDING_ADMIN",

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
    details: `${code}: ${household.name} (${household.qrCodeId}) · ${record.collectedWeightKg} kg ${form.category} · AI: ${record.aiDecision} (${Math.round(record.aiConfidence * 100)}%)`,
    createdAt: serverTimestamp(),
  }).catch(() => {});

  return docRef;
}