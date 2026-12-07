
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import ThemeToggle from "./components/ThemeToggle";
import { AuthProvider } from "./context/AuthContext";

import "./styles.css";
import "./theme.css";
import "./mobile-accessibility.css";
import "./counselor-accessibility-v8.css";
import "./pwa";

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
