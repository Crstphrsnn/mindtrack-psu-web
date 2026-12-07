import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "../services/mysqlData";
import { auth, db, firebaseEnabled } from "../services/mysqlData";
import { getProfile, queryDocToRow, docToRow } from "../services/firebaseData";
import { listMindTrackAccounts } from "../services/profileService";
import { listTransferableUsers } from "../services/transferService";

function sortNewest(rows) {
  return [...rows].sort((a, b) => new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime());
}

function applyFilters(rows, filters) {
  let next = [...rows];
  const exact = ["ownerId", "role", "status", "requestedById", "targetCounselorId", "assignedCounselorId", "counselorId", "active"];
  for (const key of exact) {
    if (filters[key] !== undefined && filters[key] !== "") next = next.filter(row => row?.[key] === filters[key]);
  }
  if (filters.department) {
    const target = String(filters.department).trim().toLowerCase();
    next = next.filter(row => String(row.department || row.assignedCounselorDepartment || "").trim().toLowerCase() === target);
  }
  return sortNewest(next);
}

function attachMeta(rows, loading, error, accountIssues) {
  const result = [...rows];
  result.loading = loading;
  result.error = error;
  result.accountIssues = accountIssues;
  return result;
}

export function useRows(name, filters = {}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [accountIssues, setAccountIssues] = useState(null);

  useEffect(() => {
    let active = true;
    let unsubscribe = null;

    if (filters.disabled === true) {
      setRows([]); setLoading(false); setError("");
      return () => { active = false; };
    }
    if (!firebaseEnabled || !db) {
      setRows([]); setLoading(false); setError("MindTrack API is unavailable.");
      return () => { active = false; };
    }

    setLoading(true);
    setError("");
    setAccountIssues(null);

    const fail = (err) => {
      if (!active) return;
      console.error(`Unable to load MindTrack ${name}:`, err);
      setRows([]);
      setError(err?.message || `Unable to load ${name}.`);
      setLoading(false);
    };

    async function start() {
      try {
        if (name === "users") {
          let generation = 0;
          const load = async () => {
            const request = ++generation;
            try {
              const incoming = await listMindTrackAccounts();
              if (active && request === generation) {
                setRows(applyFilters(incoming, filters));
                setAccountIssues(incoming.accountIssues || null);
                setLoading(false); setError("");
              }
            } catch (err) { if (request === generation) fail(err); }
          };
          const refresh = () => void load();
          window.addEventListener("mindtrack:profiles-changed", refresh);
          window.addEventListener("mindtrack:counseling-changed", refresh);
          window.addEventListener("focus", refresh);
          // The admin lists are informational, not a manual refresh control.
          const timer = filters.autoRefresh ? window.setInterval(() => {
            if (document.visibilityState === "visible") refresh();
          }, 30000) : null;
          unsubscribe = () => {
            window.removeEventListener("mindtrack:profiles-changed", refresh);
            window.removeEventListener("mindtrack:counseling-changed", refresh);
            window.removeEventListener("focus", refresh);
            if (timer !== null) window.clearInterval(timer);
          };
          await load();
          return;
        }

        if (name === "transferableUsers") {
          const incoming = await listTransferableUsers();
          if (active) { setRows(applyFilters(incoming, filters)); setLoading(false); }
          return;
        }

        if (name === "counselorAssignments") {
          const uid = auth?.currentUser?.uid;
          if (!uid) { setRows([]); setLoading(false); return; }
          unsubscribe = onSnapshot(doc(db, "profiles", uid), snap => {
            const row = docToRow(snap);
            const incoming = row?.assignedCounselorId ? [{
              id: row.assignedCounselorId,
              assignedCounselorId: row.assignedCounselorId,
              assignedCounselorName: row.assignedCounselorName || "",
              assignedCounselorDepartment: row.assignedCounselorDepartment || "",
              ownerId: uid,
            }] : [];
            if (active) { setRows(incoming); setLoading(false); setError(""); }
          }, fail);
          return;
        }

        let collectionName = name;
        let q = null;

        if (name === "assessmentUserViews") {
          collectionName = "assessments";
          if (!filters.ownerId) { setRows([]); setLoading(false); return; }
          q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
        } else if (name === "assessments") {
          const uid = auth?.currentUser?.uid;
          const profile = uid ? await getProfile(uid) : null;
          if (filters.ownerId) q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
          // Case History includes former assignments (read-only by server policy).
          else if (profile?.role === "counselor") q = filters.assignedCounselorId
            ? query(collection(db, collectionName), where("assignedCounselorId", "==", filters.assignedCounselorId))
            : query(collection(db, collectionName));
          else q = query(collection(db, collectionName));
        } else if (name === "consultations") {
          if (filters.ownerId) q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
          else if (filters.assignedCounselorId) q = query(collection(db, collectionName), where("assignedCounselorId", "==", filters.assignedCounselorId));
          else if (filters.department) q = query(collection(db, collectionName), where("department", "==", filters.department));
          else q = query(collection(db, collectionName));
        } else if (name === "counselingScheduleSlots") {
          collectionName = "counselingScheduleSlots";
          const counselorId = String(filters.counselorId || "");
          if (!counselorId || counselorId === "__NO_ASSIGNED_COUNSELOR__") { setRows([]); setLoading(false); return; }
          q = query(collection(db, collectionName), where("counselorId", "==", counselorId));
        } else if (name === "transferRequests") {
          if (filters.requestedById) q = query(collection(db, collectionName), where("requestedById", "==", filters.requestedById));
          else if (filters.targetCounselorId) q = query(collection(db, collectionName), where("targetCounselorId", "==", filters.targetCounselorId));
          else if (filters.ownerId) q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
          else {
            const uid = auth?.currentUser?.uid;
            const profile = uid ? await getProfile(uid) : null;
            if (profile?.role === "counselor") {
              let outgoing = [];
              let incoming = [];
              const publish = () => {
                if (!active) return;
                const merged = [...new Map([...outgoing, ...incoming].map(row => [row.id, row])).values()];
                setRows(applyFilters(merged, filters));
                setLoading(false);
                setError("");
              };
              const unsubOutgoing = onSnapshot(
                query(collection(db, collectionName), where("requestedById", "==", uid)),
                snapshot => { outgoing = snapshot.docs.map(queryDocToRow); publish(); },
                fail,
              );
              const unsubIncoming = onSnapshot(
                query(collection(db, collectionName), where("targetCounselorId", "==", uid)),
                snapshot => { incoming = snapshot.docs.map(queryDocToRow); publish(); },
                fail,
              );
              unsubscribe = () => { unsubOutgoing(); unsubIncoming(); };
              return;
            }
            q = query(collection(db, collectionName));
          }
        } else if (name === "individualInventory") {
          q = query(collection(db, "individualInventory"));
        } else if (name === "referrals") {
          if (filters.ownerId) q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
          else if (filters.assignedCounselorId) q = query(collection(db, collectionName), where("assignedCounselorId", "==", filters.assignedCounselorId));
          else q = query(collection(db, collectionName));
        } else if (name === "notifications") {
          if (!filters.ownerId) { setRows([]); setLoading(false); return; }
          q = query(collection(db, collectionName), where("ownerId", "==", filters.ownerId));
        } else if (name === "counselorDirectory") {
          q = query(collection(db, collectionName));
        } else {
          throw new Error(`Unsupported MindTrack data collection: ${name}.`);
        }

        unsubscribe = onSnapshot(q, snapshot => {
          if (!active) return;
          let incoming = snapshot.docs.map(queryDocToRow);
          if (name === "notifications") incoming = incoming.filter(row => row.cleared !== true);
          if (name === "assessmentUserViews") {
            incoming = incoming.map(row => ({
              id: row.id,
              assessmentId: row.id,
              ownerId: row.ownerId || "",
              ownerName: row.ownerName || "",
              role: row.role || "",
              department: row.department || "",
              program: row.program || "",
              priority: row.priority || "",
              recommendation: row.recommendation || "",
              status: row.status || "For review",
              counselorRemarks: row.counselorRemarks || "",
              reviewed: row.reviewed === true,
              reviewedById: row.reviewedById || "",
              reviewedByName: row.reviewedByName || "",
              reviewedByRole: row.reviewedByRole || "",
              assessmentVersion: row.assessmentVersion || "",
              instrumentTitles: Array.isArray(row.instrumentTitles) ? row.instrumentTitles : [],
              instrumentSeverities: row.instrumentSeverities || {},
              createdAt: row.createdAt || null,
              updatedAt: row.updatedAt || null,
            }));
          }
          setRows(applyFilters(incoming, filters));
          setLoading(false);
          setError("");
        }, fail);
      } catch (err) {
        fail(err);
      }
    }

    void start();
    return () => {
      active = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [
    name,
    filters.disabled,
    filters.autoRefresh,
    filters.ownerId,
    filters.department,
    filters.role,
    filters.status,
    filters.requestedById,
    filters.targetCounselorId,
    filters.assignedCounselorId,
    filters.counselorId,
    filters.active,
  ]);

  return attachMeta(rows, loading, error, accountIssues);
}

export function useDocumentRow(name, documentId) {
  const [row, setRow] = useState(null);
  const [loading, setLoading] = useState(Boolean(documentId));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!documentId) { setRow(null); setLoading(false); setError(""); return undefined; }
    if (!firebaseEnabled || !db) { setRow(null); setLoading(false); setError("MindTrack API is unavailable."); return undefined; }
    if (name !== "assessmentLocks") { setRow(null); setLoading(false); setError(`Unsupported MindTrack data document: ${name}.`); return undefined; }
    setLoading(true);
    return onSnapshot(doc(db, "assessmentLocks", documentId), snap => {
      const incoming = docToRow(snap);
      setRow(incoming ? {
        id: documentId,
        ownerId: incoming.ownerId || documentId,
        latestAssessmentId: incoming.latestAssessmentId || "",
        status: incoming.status || "Eligible",
        concludedAt: incoming.concludedAt || null,
        nextEligibleAt: incoming.nextEligibleAt || null,
        earlyReassessmentAllowed: incoming.earlyReassessmentAllowed === true,
        createdAt: incoming.createdAt || null,
        updatedAt: incoming.updatedAt || null,
      } : null);
      setError(""); setLoading(false);
    }, err => {
      setRow(null); setError(err?.message || "Unable to check assessment availability."); setLoading(false);
    });
  }, [name, documentId]);

  return attachMeta(row ? [row] : [], loading, error);
}

export function rowsAreLoading(...sources) { return sources.some(source => Boolean(source?.loading)); }
export function firstRowsError(...sources) { return sources.map(source => source?.error || "").find(Boolean) || ""; }
