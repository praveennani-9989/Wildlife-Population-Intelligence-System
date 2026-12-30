import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

const NAV = [
  { to: "/",          label: "Dashboard",       icon: "🏠" },
  { to: "/image",     label: "Image Detection", icon: "📷" },
  { to: "/audio",     label: "Audio Detection", icon: "🎵" },
  { to: "/analytics", label: "Analytics",       icon: "📊" },
  { to: "/history",   label: "History",         icon: "📋" },
  { to: "/settings",  label: "Settings",        icon: "⚙️" },
];

export default function Sidebar({ isOpen = false, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    if (onClose) onClose();
    navigate("/login");
  };

  return (
    <div className={`sidebar${isOpen ? " open" : ""}`}>
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">🦁</div>
          <div>
            <div className="sidebar-logo-text">Wildlife Intel</div>
            <div className="sidebar-logo-sub">Population System v2</div>
          </div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="sidebar-section-label">Navigation</div>

        {NAV.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            onClick={onClose}
            className={({ isActive }) =>
              `sidebar-link${isActive ? " active" : ""}`
            }
          >
            <span className="sidebar-link-icon">{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        {user && (
          <div style={{ marginBottom: 10, padding: "10px 12px", background: "rgba(255,255,255,.05)", borderRadius: "var(--radius-md)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="navbar-avatar" style={{ width: 32, height: 32, fontSize: 13 }}>
                {(user.username || "U")[0].toUpperCase()}
              </div>
              <div>
                <div style={{ color: "white", fontSize: 13, fontWeight: 600 }}>{user.username}</div>
                <div>
                  <span className={`role-badge ${user.role}`}>{user.role}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <button
          className="sidebar-link"
          onClick={handleLogout}
          style={{ color: "#f87171", width: "100%" }}
        >
          <span className="sidebar-link-icon">🚪</span>
          Logout
        </button>
      </div>
    </div>
  );
}
