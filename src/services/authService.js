import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase.js";

const googleProvider = new GoogleAuthProvider();

export async function ensureUserProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const profile = {
      uid: user.uid,
      name: user.displayName || user.email?.split("@")[0] || "Collector",
      email: user.email || "",
      role: "collector",
      createdAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  }
  return snap.data();
}

export async function handleGoogleRedirectResult() {
  const res = await getRedirectResult(auth);
  if (res?.user) await ensureUserProfile(res.user);
  return res;
}

export async function signInWithGoogle() {
  try {
    const res = await signInWithPopup(auth, googleProvider);
    await ensureUserProfile(res.user);
    return res.user;
  } catch (err) {
    if (err.code === "auth/popup-blocked") {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signUpWithEmail(name, email, password) {
  const res = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(res.user, { displayName: name.trim() });
  await ensureUserProfile({ ...res.user, displayName: name.trim() });
  return res.user;
}

export async function signInWithEmail(email, password) {
  const res = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserProfile(res.user);
  return res.user;
}

export function logoutUser() {
  return signOut(auth);
}
