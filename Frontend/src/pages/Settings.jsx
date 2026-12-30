import { useEffect, useState } from "react";
import { useAuth } from "../context/useAuth";
import { adminAPI, authAPI, systemAPI } from "../services/api";

export default function Settings() {
  const { user } = useAuth();

  const [pwForm, setPwForm]       = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [pwStatus, setPwStatus]   = useState({ type: "", msg: "" });
  const [pwLoading, setPwLoading] = useState(false);

  const [health, setHealth]       = useState(null);
  const [users, setUsers]         = useState([]);
  const [adminErr, setAdminErr]   = useState("");

  useEffect(() => {
    let active = true;
    systemAPI
      .health()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => {
        if (active) setHealth({ api: "offline", database: "unknown", mongodb: "unknown" });
      });

    if (user?.role === "admin") {
      adminAPI
        .listUsers()
        .then((list) => {
          if (active) setUsers(list);
        })
        .catch((e) => {
          if (active) setAdminErr(e.message || "Could not load user directory.");
        });
    }
    return () => {
      active = false;
    };
  }, [user?.role]);

  const handlePwChange = (e) =>
    setPwForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handlePwSubmit = async (e) => {
    e.preventDefault();
    setPwStatus({ type: "", msg: "" });

    if (!pwForm.currentPassword || !pwForm.newPassword) {
      setPwStatus({ type: "error", msg: "All password fields are required." });
      return;
    }
    if (pwForm.newPassword.length < 6) {
      setPwStatus({ type: "error", msg: "New password must be at least 6 characters." });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({ type: "error", msg: "New passwords do not match." });
      return;
    }

    setPwLoading(true);
    try {
      const res = await authAPI.changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwStatus({ type: "success", msg: res.message || "Password updated successfully." });
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPwStatus({ type: "error", msg: err.message || "Password change failed." });
    } finally {
      setPwLoading(false);
    }
  };

  const handleToggleUser = async (userId) => {
    try {
      const updated = await adminAPI.toggleUserActive(userId);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      alert(err.message || "Failed to update user status.");
    }
  };

  const INFO_ROWS = [
    { label: "API Status",       value: health ? `${health.api} | DB: ${health.database} | MongoDB: ${health.mongodb}` : "Checking…" },
    { label: "Image Model",      value: "YOLOv8 · models/best.pt" },
    { label: "Audio Model",      value: "Keras CNN · models/audio_model_v2_77.keras" },
    { label: "Image Detection",  value: "/sightings/detect/image" },
    { label: "Audio Detection",  value: "/sightings/detect/audio" },
    { label: "API Docs",         value: "http://127.0.0.1:8000/docs" },
    { label: "Image Max Size",   value: "20 MB" },
    { label: "Supported Images", value: "JPEG · PNG · WebP · BMP" },
    { label: "Supported Audio",  value: "WAV · MP3 · OGG · FLAC" },
    { label: "Image Species",    value: "54 wildlife species (YOLOv8 models/best.pt)" },
    { label: "Audio Classes",    value: "35 wildlife sound classes (ESC-50 mapping)" },
  ];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">⚙️ Settings</h1>
        <p className="page-subtitle">Account information, security, system health, and admin tools</p>
      </div>

      <div className="two-col-grid">
        {/* Account Info */}
        <div className="card">
          <h2 className="card-title">👤 Account Information</h2>
          <p className="card-subtitle">Your profile details</p>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              { label: "Username", value: user?.username || "—" },
              { label: "Email",    value: user?.email || "—" },
              { label: "Role",     value: user?.role || "—" },
              { label: "Status",   value: user?.is_active ? "Active" : "Inactive" },
            ].map(({ label, value }) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", paddingBottom: 12, borderBottom: "1px solid var(--clr-border)" }}>
                <span style={{ color: "var(--clr-text-muted)", fontSize: 13, fontWeight: 600 }}>{label}</span>
                <span style={{ fontWeight: 600 }}>
                  {label === "Role" ? <span className={`role-badge ${value}`}>{value}</span> : value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Change Password */}
        <div className="card">
          <h2 className="card-title">🔑 Change Password</h2>
          <p className="card-subtitle">Update your account password</p>

          {pwStatus.msg && (
            <div className={`alert alert-${pwStatus.type === "success" ? "success" : "error"}`} style={{ marginBottom: 16 }}>
              {pwStatus.type === "success" ? "✅" : "⚠️"} {pwStatus.msg}
            </div>
          )}

          <form onSubmit={handlePwSubmit}>
            <div className="form-group">
              <label className="form-label">Current Password</label>
              <input className="form-input" name="currentPassword" type="password" value={pwForm.currentPassword} onChange={handlePwChange} placeholder="Enter current password" />
            </div>
            <div className="form-group">
              <label className="form-label">New Password</label>
              <input className="form-input" name="newPassword" type="password" value={pwForm.newPassword} onChange={handlePwChange} placeholder="Minimum 6 characters" />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm New Password</label>
              <input className="form-input" name="confirmPassword" type="password" value={pwForm.confirmPassword} onChange={handlePwChange} placeholder="Repeat new password" />
            </div>
            <button type="submit" className="btn btn-primary" disabled={pwLoading}>
              {pwLoading ? <><span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Saving…</> : "Update Password"}
            </button>
          </form>
        </div>

        {/* Admin User Management */}
        {user?.role === "admin" && (
          <div className="card" style={{ gridColumn: "1 / -1" }}>
            <h2 className="card-title">🛡️ Admin User Management</h2>
            <p className="card-subtitle">Manage registered researchers, rangers, and administrators</p>
            {adminErr && <div className="alert alert-error">{adminErr}</div>}

            <div className="table-wrapper">
              <table className="wl-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.id}</td>
                      <td><strong>{u.username}</strong></td>
                      <td>{u.email}</td>
                      <td><span className={`role-badge ${u.role}`}>{u.role}</span></td>
                      <td>
                        <span className={`badge ${u.is_active ? "badge-green" : "badge-red"}`}>
                          {u.is_active ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td>
                        {u.id !== user.id ? (
                          <button
                            className={`btn btn-sm ${u.is_active ? "btn-danger" : "btn-primary"}`}
                            onClick={() => handleToggleUser(u.id)}
                          >
                            {u.is_active ? "Disable" : "Enable"}
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>Current User</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* System Info */}
        <div className="card" style={{ gridColumn: "1 / -1" }}>
          <h2 className="card-title">🖥️ System Information</h2>
          <p className="card-subtitle">Live backend health, configuration, and AI model details</p>

          <div className="table-wrapper">
            <table className="wl-table">
              <thead>
                <tr><th>Setting</th><th>Value</th></tr>
              </thead>
              <tbody>
                {INFO_ROWS.map(({ label, value }) => (
                  <tr key={label}>
                    <td style={{ color: "var(--clr-text-muted)", fontWeight: 600, fontSize: 13 }}>{label}</td>
                    <td>
                      {value.startsWith("http") ? (
                        <a href={value} target="_blank" rel="noreferrer" style={{ color: "var(--clr-secondary)", fontWeight: 600, textDecoration: "none" }}>
                          {value}
                        </a>
                      ) : (
                        <code style={{ background: "var(--clr-surface-alt)", padding: "2px 6px", borderRadius: 4, fontSize: 13 }}>
                          {value}
                        </code>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
