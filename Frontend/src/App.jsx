import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./context/useAuth";
import { Routes, Route } from "react-router-dom";

import Layout   from "./components/Layout";
import Login    from "./pages/Login";
import Register from "./pages/Register";

import Dashboard      from "./pages/Dashboard";
import ImageDetection from "./pages/ImageDetection";
import AudioDetection from "./pages/AudioDetection";
import History        from "./pages/History";
import Analytics      from "./pages/Analytics";
import Settings       from "./pages/Settings";

/** Wrapper: redirect to /login if not authenticated */
function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
}

/** Wrapper: redirect to / if already authenticated */
function PublicOnlyRoute() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/" replace /> : <Outlet />;
}

export default function App() {
  return (
    <Routes>
      {/* Public auth routes */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>

      {/* Protected app routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<Layout />}>
          <Route index                  element={<Dashboard />} />
          <Route path="image"           element={<ImageDetection />} />
          <Route path="audio"           element={<AudioDetection />} />
          <Route path="analytics"       element={<Analytics />} />
          <Route path="history"         element={<History />} />
          <Route path="settings"        element={<Settings />} />
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
