import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from "./mysqlData";
import { db } from "./mysqlData";
import { api } from "./api";
import { requireRole, queryDocToRow, dispatchMindTrackEvent } from "./firebaseData";

function refreshTransferViews() {
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  dispatchMindTrackEvent("mindtrack:notifications-changed");
  dispatchMindTrackEvent("mindtrack:profiles-changed");
}

export async function requestCounselorTransfer(studentId, targetCounselorId, reason, consultationId = null) {
  const requester = await requireRole(["counselor", "super_admin"]);
  if (!studentId || !targetCounselorId) throw new Error("Choose a student and receiving counselor.");
  if (targetCounselorId === requester.id) throw new Error("Choose a different receiving counselor.");

  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 3 || cleanReason.length > 1000) {
    throw new Error("Enter a transfer reason of 3 to 1000 characters.");
  }

  const [studentSnap, targetSnap] = await Promise.all([
    getDoc(doc(db, "profiles", studentId)),
    getDoc(doc(db, "counselorDirectory", targetCounselorId)),
  ]);
  if (!studentSnap.exists() || !targetSnap.exists()) throw new Error("Student or receiving counselor was not found.");

  const student = studentSnap.data();
  const target = targetSnap.data();
  if (student.role !== "student") throw new Error("Only student accounts can be transferred.");
  if (student.transferActive === true || student.lastTransferRequestId) {
    throw new Error("This student has already completed the one-time counselor transfer.");
  }
  if (target.active !== true) throw new Error("Choose an active receiving counselor.");
  if (requester.role === "counselor" && student.assignedCounselorId !== requester.id) {
    throw new Error("Only the currently assigned counselor can request this transfer.");
  }

  // Firestore rules intentionally let counselors read only transfers where they
  // are a participant. Query that authorized slice and client-filter the student
  // instead of issuing an owner-wide query that Firestore would reject.
  const pendingQuery = requester.role === "super_admin"
    ? query(
        collection(db, "transferRequests"),
        where("ownerId", "==", studentId),
        where("status", "==", "Pending approval"),
      )
    : query(
        collection(db, "transferRequests"),
        where("requestedById", "==", requester.id),
      );
  const pending = await getDocs(pendingQuery);
  const duplicatePending = pending.docs.some(item => {
    const row = item.data();
    return row.ownerId === studentId && row.status === "Pending approval";
  });
  if (duplicatePending) throw new Error("This student already has a pending counselor transfer.");

  const ref = doc(collection(db, "transferRequests"));
  await runTransaction(db, async tx => {
    tx.set(ref, {
      ownerId: studentId,
      ownerName: student.name || "",
      requestedById: requester.id,
      requestedByName: requester.name || "",
      targetCounselorId,
      targetCounselorName: target.name || "",
      targetDepartment: target.department || "",
      consultationId: consultationId || "",
      reason: cleanReason,
      status: "Pending approval",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  refreshTransferViews();
  return ref.id;
}

export async function approveCounselorTransfer(transferId) {
  await requireRole("counselor");
  if (!transferId) throw new Error("Choose a transfer request.");
  // One API call applies every linked case and active booking atomically.
  const result = await api('/transfers/apply', { method:'POST', body:{ transferId } });
  refreshTransferViews();
  return result;
}

// Recover an already Approved transfer made by the old, incomplete transfer flow.
export async function reconcileApprovedCounselorTransfer(transferId) {
  return approveCounselorTransfer(transferId);
}

export async function cancelCounselorTransfer(transferId, reason) {
  const reviewer = await requireRole(["counselor", "super_admin"]);
  if (!transferId) throw new Error("Choose a transfer request.");
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 3 || cleanReason.length > 1000) {
    throw new Error("Enter a cancellation reason of 3 to 1000 characters.");
  }

  const ref = doc(db, "transferRequests", transferId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Transfer request was not found.");
  const row = snap.data();
  if (row.status !== "Pending approval") throw new Error("This transfer request is no longer pending.");
  if (reviewer.role !== "super_admin" && ![row.requestedById, row.targetCounselorId].includes(reviewer.id)) {
    throw new Error("You cannot cancel this transfer request.");
  }

  await updateDoc(ref, {
    status: "Cancelled",
    cancellationReason: cleanReason,
    cancelledById: reviewer.id,
    updatedAt: serverTimestamp(),
  });
  refreshTransferViews();
  return true;
}

export async function listTransferableUsers() {
  const counselor = await requireRole("counselor");
  const snap = await getDocs(query(
    collection(db, "profiles"),
    where("assignedCounselorId", "==", counselor.id),
    where("role", "==", "student"),
  ));
  return snap.docs.map(queryDocToRow);
}
