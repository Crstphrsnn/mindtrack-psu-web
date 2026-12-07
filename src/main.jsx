
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import ThemeToggle from "./components/ThemeToggle";
import { AuthProvider } from "./context/AuthContext";

import "./styles.css";
import "./theme.css";
import "./mobile-accessibility.css";
import "./mindtrack-dark-contrast-v9.css";
import "./mindtrack-counselor-contrast-close-v10.css";
import "./pwa";
import "./mindtrack-walkin-pale-contrast-v11.css";


import "./mindtrack-profile-contrast-v12.css";
import "./mindtrack-assessment-contrast-v14.css";
import "./mindtrack-assessment-input-contrast-v15.css";
// Older package contained this dark-mode accessibility stylesheet but did
// not load it; keep per-question answers legible in the assessment modal.
import "./mindtrack-assessment-perquestion-close-v17.css";

// Latest PDF-requested fixes; import after older stylesheet overrides.
import "./mindtrack-pdf-request-fixes.css";
import "./mindtrack-student-counselor-fixes.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ThemeToggle />
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);

import './mindtrack-darkmode-visibility-v22.css';
