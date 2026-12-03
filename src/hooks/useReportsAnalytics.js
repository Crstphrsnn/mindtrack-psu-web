import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "../services/mysqlData";
import { auth, db } from "../services/mysqlData";
import { getProfile, queryDocToRow } from "../services/firebaseData";

const EMPTY_REPORT = Object.freeze({
  assessmentTotal: 0,
  counselingTotal: 0,
  scheduledTotal: 0,
  referralTotal: 0,
  transferTotal: 0,
  inventoryTotal: 0,
  inventoryBreakdown: [],
  transferBreakdown: [],
  referralDemographics: [],
  assessmentBreakdown: [],
  counselingBreakdown: [],
  referralBreakdown: [],
});

function countBy(rows, getLabel) {
  const map = new Map();
  for (const row of rows) {
    const label = String(getLabel(row) || "Not specified");
    map.set(label, (map.get(label) || 0) + 1);
  }
  return [...map.entries()].map(([label, count]) => ({ label, count }));
}

function assessmentBreakdown(rows) {
  const map = new Map();
  for (const row of rows) {
    const label = String(row.status || "For review");
    const priority = String(row.priority || "Unclassified");
    const key = `${label}\u0000${priority}`;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()].map(([key, count]) => {
    const [label, priority] = key.split("\u0000");
    return { dimension: "Status", label, priority, count };
  });
}

function counselingBreakdown(rows) {
  const map = new Map();
  for (const row of rows) {
    const label = String(row.status || "Pending approval");
    const current = map.get(label) || { requests: 0, scheduledSessions: 0 };
    current.requests += 1;
    if (row.date && row.time) current.scheduledSessions += 1;
    map.set(label, current);
  }
  return [...map.entries()].map(([label, values]) => ({ dimension: "Status", label, ...values }));
}

async function scopedRows(collectionName, profile) {
  if (profile?.role === "counselor" && collectionName === "transferRequests") {
    const [outgoingSnap, incomingSnap] = await Promise.all([
      getDocs(query(collection(db, collectionName), where("requestedById", "==", profile.id))),
      getDocs(query(collection(db, collectionName), where("targetCounselorId", "==", profile.id))),
    ]);
    return [...new Map(
      [...outgoingSnap.docs, ...incomingSnap.docs]
        .map(queryDocToRow)
        .map(row => [row.id, row]),
    ).values()];
  }

  let q = query(collection(db, collectionName));
  if (profile?.role === "counselor" && ["assessments", "consultations", "referrals"].includes(collectionName)) {
    q = query(collection(db, collectionName), where("assignedCounselorId", "==", profile.id));
  }
  const snap = await getDocs(q);
  return snap.docs.map(queryDocToRow);
}

export function useReportsAnalytics() {
  const [report, setReport] = useState(EMPTY_REPORT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const uid = auth?.currentUser?.uid;
        if (!uid) throw new Error("Sign in to view reports.");
        const profile = await getProfile(uid);
        if (!profile || !["counselor", "super_admin"].includes(profile.role)) throw new Error("Reports are available only to counselors and Super Admin.");
        const [assessments, consultations, referrals, transfers, inventory] = await Promise.all([
          scopedRows("assessments", profile),
          scopedRows("consultations", profile),
          scopedRows("referrals", profile),
          scopedRows("transferRequests", profile),
          scopedRows("individualInventory", profile),
        ]);
        if (!active) return;
        setReport({
          assessmentTotal: assessments.length,
          counselingTotal: consultations.length,
          scheduledTotal: consultations.filter(row => row.date && row.time).length,
          referralTotal: referrals.length,
          transferTotal: transfers.length,
          inventoryTotal: inventory.length,
          inventoryBreakdown: countBy(inventory, row=>row.status || 'Pending approval'),
          transferBreakdown: countBy(transfers, row => row.status),
          referralDemographics: [
            ...countBy(referrals, row => row.personType).map(row => ({ dimension: "Person type", ...row })),
            ...countBy(referrals, row => row.department).map(row => ({ dimension: "Department", ...row })),
          ],
          assessmentBreakdown: assessmentBreakdown(assessments),
          counselingBreakdown: counselingBreakdown(consultations),
          referralBreakdown: countBy(referrals, row => row.status).map(row => ({ dimension: "Status", ...row })),
        });
        setError("");
      } catch (err) {
        if (!active) return;
        console.error("Unable to load MindTrack Firebase reports:", err);
        setError(err?.message || "Unable to load reports from MindTrack.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    const onChange = () => void refresh();
    window.addEventListener("focus", onChange);
    window.addEventListener("mindtrack:assessments-changed", onChange);
    window.addEventListener("mindtrack:counseling-changed", onChange);
    window.addEventListener("mindtrack:referrals-changed", onChange);
    window.addEventListener("mindtrack:inventory-changed", onChange);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", onChange);
      window.removeEventListener("mindtrack:assessments-changed", onChange);
      window.removeEventListener("mindtrack:counseling-changed", onChange);
      window.removeEventListener("mindtrack:referrals-changed", onChange);
      window.removeEventListener("mindtrack:inventory-changed", onChange);
    };
  }, []);

  return { report, loading, error };
}
