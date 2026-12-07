import { useEffect, useState } from "react";
import { api } from "../services/api";

const EMPTY = {
  assessmentTotal: 0, counselingTotal: 0, scheduledTotal: 0, referralTotal: 0,
  transferTotal: 0, inventoryTotal: 0, inventoryBreakdown: [], transferBreakdown: [],
  referralDemographics: [], assessmentBreakdown: [], counselingBreakdown: [], referralBreakdown: [],
};

// API calculates aggregate totals on the server, with server-side counselor scoping.
// No raw mental-health case content or private counselor notes enter this hook.
export function useReportsAnalytics() {
  const [report, setReport] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const requestId = ++sequence;
      try {
        const { report: incoming } = await api("/reports/analytics", { cache: "no-store" });
        if (!active || requestId !== sequence) return;
        setReport(incoming || EMPTY);
        setError("");
      } catch (err) {
        if (!active || requestId !== sequence) return;
        console.error("Unable to load MindTrack aggregate reports:", err);
        setError(err?.message || "Unable to load aggregate reports.");
      } finally {
        if (active && requestId === sequence) setLoading(false);
      }
    };
    const visibleRefresh = () => { if (document.visibilityState !== "hidden") void refresh(); };
    const onChange = () => void refresh();
    void refresh();
    const interval = window.setInterval(visibleRefresh, 30000);
    window.addEventListener("focus", visibleRefresh);
    document.addEventListener("visibilitychange", visibleRefresh);
    for (const event of [
      "mindtrack:mysql-changed", "mindtrack:assessments-changed", "mindtrack:counseling-changed",
      "mindtrack:referrals-changed", "mindtrack:inventory-changed", "mindtrack:transfers-changed",
    ]) window.addEventListener(event, onChange);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", visibleRefresh);
      document.removeEventListener("visibilitychange", visibleRefresh);
      for (const event of [
        "mindtrack:mysql-changed", "mindtrack:assessments-changed", "mindtrack:counseling-changed",
        "mindtrack:referrals-changed", "mindtrack:inventory-changed", "mindtrack:transfers-changed",
      ]) window.removeEventListener(event, onChange);
    };
  }, []);
  return { report, loading, error };
}
