import { useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";

const PAGE_TITLES = {
  "/":          "Dashboard",
  "/image":     "Image Detection",
  "/audio":     "Audio Detection",
  "/analytics": "Analytics",
  "/history":   "History",
  "/settings":  "Settings",
};

export default function Navbar({ onMenuClick }) {
  const { user } = useAuth();
  const location = useLocation();

  const title = PAGE_TITLES[location.pathname] ?? "Wildlife Intelligence";

  return (
    <div className="navbar">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onMenuClick}
          aria-label="Toggle navigation"
        >
          ☰
        </button>
        <div className="navbar-title">🌍 {title}</div>
      </div>

      <div className="navbar-right">
        {user ? (
          <div className="navbar-user">
            <div className="navbar-avatar">
              {(user.username || "U")[0].toUpperCase()}
            </div>
            <div>
              <div className="navbar-username">{user.username}</div>
              <span className={`role-badge ${user.role}`}>{user.role}</span>
            </div>
          </div>
        ) : (
          <span style={{ color: "#94a3b8", fontSize: 13 }}>Not signed in</span>
        )}
      </div>
    </div>
  );
}
