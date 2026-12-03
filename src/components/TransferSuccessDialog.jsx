import React from "react";
import { CheckCircle2, Clock3 } from "lucide-react";
import CounselorNativeDialog from "./CounselorNativeDialog";

export default function TransferSuccessDialog({ onDismiss }) {
  return (
    <CounselorNativeDialog className="mt-transfer-confirm mt-counselor-native-dialog mt31-transfer-success" role="dialog" aria-modal="true" aria-labelledby="mt-transfer-confirm-title" aria-describedby="mt-transfer-confirm-message mt-transfer-pending-message" onDismiss={onDismiss}>
      <div className="mt31-transfer-success-icon"><CheckCircle2 size={36} aria-hidden="true" /></div>
      <h2 id="mt-transfer-confirm-title">Transfer Request Sent</h2>
      <p id="mt-transfer-confirm-message">The transfer request has been submitted successfully.</p>
      <div className="mt31-transfer-pending">
        <Clock3 size={19} aria-hidden="true" />
        <div><strong>Pending approval</strong><p id="mt-transfer-pending-message">The student remains assigned to you until the receiving counselor approves it.</p></div>
      </div>
      <button type="button" autoFocus className="primary-button" onClick={onDismiss}>OK</button>
    </CounselorNativeDialog>
  );
}
