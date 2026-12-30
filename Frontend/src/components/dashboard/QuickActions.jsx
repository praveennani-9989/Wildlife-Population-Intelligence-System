import { Link } from "react-router-dom";

export default function QuickActions() {
  return (
    <div className="card">
      <h2 className="card-title">⚡ Quick Actions</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
        <Link to="/image" className="btn btn-primary" style={{ justifyContent: "center" }}>
          📷 Detect Wildlife Image
        </Link>
        <Link to="/audio" className="btn btn-secondary" style={{ justifyContent: "center" }}>
          🎵 Classify Animal Sound
        </Link>
        <Link to="/analytics" className="btn btn-outline" style={{ justifyContent: "center" }}>
          📊 View Analytics
        </Link>
      </div>
    </div>
  );
}
