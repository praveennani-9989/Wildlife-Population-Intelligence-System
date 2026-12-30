import { Link } from "react-router-dom";

const ICONS = { image: "📷", audio: "🎵" };

export default function RecentDetections({ recent = [] }) {
  return (
    <div className="card" style={{ marginTop: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h2 className="card-title" style={{ marginBottom: 0 }}>🕐 Recent Detections</h2>
        <Link to="/history" className="btn btn-ghost btn-sm">
          View all →
        </Link>
      </div>

      {recent.length === 0 ? (
        <div className="empty-state" style={{ padding: "30px 0" }}>
          <div className="empty-state-icon">📂</div>
          <p className="empty-state-title">No detections yet</p>
          <p className="empty-state-text">Upload your first wildlife image or audio recording</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="wl-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Species</th>
                <th>Confidence</th>
                <th>Type</th>
                <th>Date & Time</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((s) => (
                <tr key={s.id}>
                  <td style={{ color: "var(--clr-text-muted)", fontSize: 12 }}>{s.id}</td>
                  <td>
                    <strong>{s.species || "Unknown"}</strong>
                    {s.location_name && (
                      <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>
                        📍 {s.location_name}
                      </div>
                    )}
                  </td>
                  <td>
                    <span
                      style={{
                        fontWeight: 700,
                        color:
                          (s.confidence || 0) > 0.7
                            ? "var(--clr-primary)"
                            : (s.confidence || 0) > 0.4
                            ? "var(--clr-warning)"
                            : "var(--clr-danger)",
                      }}
                    >
                      {((s.confidence || 0) * 100).toFixed(1)}%
                    </span>
                  </td>
                  <td>
                    <span className={`badge badge-${s.detection_type}`}>
                      {ICONS[s.detection_type]} {s.detection_type}
                    </span>
                  </td>
                  <td style={{ fontSize: 13, color: "var(--clr-text-muted)" }}>
                    {s.timestamp ? new Date(s.timestamp).toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
