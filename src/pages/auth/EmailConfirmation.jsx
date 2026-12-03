import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import mindtrackEmblem from "../../assets/mindtrack-emblem.png";
import { useAuth } from "../../context/AuthContext";

export default function EmailConfirmation() {
  const { confirmEmailAction } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("oobCode");

    async function run() {
      try {
        if (!code) throw new Error("Verification token missing.");
        await confirmEmailAction(code);
        if (!active) return;
        sessionStorage.setItem("mindtrack_email_verification_notice", "verified");
        setStatus("verified");
      } catch (error) {
        console.error("MindTrack email verification failed:", error);
        if (active) setStatus("invalid");
      }
    }
    void run();
    return () => { active = false; };
  }, []);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src={mindtrackEmblem} alt="MindTrack logo" className="auth-logo-image" />
        <h1>{status === "verified" ? "Email Verified" : "Confirming Your Email"}</h1>
        {status === "checking" && <p>Checking your email verification...</p>}
        {status === "verified" && (
          <>
            <p>Your PSU email is verified. You can now return to MindTrack and log in after your account is approved.</p>
            <button type="button" className="primary-button" onClick={() => navigate("/login", { replace: true })}>Go to Login</button>
          </>
        )}
        {status === "invalid" && (
          <>
            <div className="error-box">This verification link is invalid or expired. Request another verification email from the login page.</div>
            <button type="button" className="primary-button" onClick={() => navigate("/login", { replace: true })}>Back to Login</button>
          </>
        )}
      </div>
    </div>
  );
}
