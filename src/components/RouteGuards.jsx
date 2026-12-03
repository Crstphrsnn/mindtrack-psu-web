import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { makeReturnToLoginPath } from "../utils/returnToRoute.mjs";

// ======================================================
// PROTECTED ROUTES
// ======================================================

export function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="center-screen">
        Loading MindTrack…
      </div>
    );
  }

  return user
    ? children
    : <Navigate to={makeReturnToLoginPath(location)} replace />;
}


export function RoleProtected({
  children,
  allowedRoles = []
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="center-screen">
        Loading MindTrack…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return allowedRoles.includes(user.role)
    ? children
    : <Navigate to="/dashboard" replace />;
}
