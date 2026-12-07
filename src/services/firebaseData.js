import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
} from "./mysqlData";
import { auth, db, firebaseEnabled } from "./mysqlData";

export function assertFirebase() {
  if (!firebaseEnabled || !auth || !db) {
    const error = new Error("MindTrack MySQL API is not available. Start the backend server.");
    error.code = "firebase/not-configured";
    throw error;
  }
}

export function currentUid() {
  assertFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    const error = new Error("Your session expired. Please log in again.");
    error.code = "auth/session-expired";
    throw error;
  }
  return uid;
}

export async function getProfile(uid = currentUid()) {
  assertFirebase();
  const snap = await getDoc(doc(db, "profiles", uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...normalizeFirestoreData(snap.data()) };
}

export async function requireProfile(uid = currentUid()) {
  const profile = await getProfile(uid);
  if (!profile) {
    const error = new Error("Your MindTrack profile is missing. Ask the administrator to restore it.");
    error.code = "auth/profile-not-found";
    throw error;
  }
  return profile;
}

export function normalizeFirestoreValue(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value.toDate === "function") {
    try { return value.toDate().toISOString(); } catch { /* noop */ }
  }
  if (Array.isArray(value)) return value.map(normalizeFirestoreValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeFirestoreValue(item)]));
  }
  return value;
}

export function normalizeFirestoreData(data) {
  return normalizeFirestoreValue(data || {});
}

export function docToRow(snapshot) {
  return snapshot.exists()
    ? { id: snapshot.id, ...normalizeFirestoreData(snapshot.data()) }
    : null;
}

export function queryDocToRow(snapshot) {
  return { id: snapshot.id, ...normalizeFirestoreData(snapshot.data()) };
}

export function firebaseNow() {
  return serverTimestamp();
}

export function dispatchMindTrackEvent(name) {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(name));
}

export function cleanText(value, max = 10000) {
  return String(value ?? "").trim().slice(0, max);
}

export async function requireCurrentProfile() {
  return requireProfile(currentUid());
}

export async function requireRole(roles) {
  const profile = await requireCurrentProfile();
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.includes(profile.role)) {
    const error = new Error("You are not authorized to perform this action.");
    error.code = "permission-denied";
    throw error;
  }
  return profile;
}
