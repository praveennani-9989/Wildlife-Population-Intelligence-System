import { Link } from "react-router-dom";

export default function StatCard({ icon, label, value, color = "green", link }) {
  const card = (
    <div className="stat-card" style={link ? { cursor: "pointer" } : undefined}>
      <div className={`stat-icon ${color}`}>{icon}</div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
    </div>
  );

  return link ? (
    <Link to={link} style={{ textDecoration: "none" }}>
      {card}
    </Link>
  ) : (
    card
  );
}
