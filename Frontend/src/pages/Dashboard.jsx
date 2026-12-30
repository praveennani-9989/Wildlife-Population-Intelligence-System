import { useEffect, useState } from "react";
import { sightingsAPI } from "../services/api";
import StatCard from "../components/dashboard/StatCard";
import DetectionChart from "../components/dashboard/DetectionChart";
import QuickActions from "../components/dashboard/QuickActions";
import RecentDetections from "../components/dashboard/RecentDetections";

export default function Dashboard() {
  const [analysis, setAnalysis] = useState(null);
  const [recent, setRecent]     = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      sightingsAPI.analysis(),
      sightingsAPI.getAll({ limit: 6, offset: 0 }),
    ])
      .then(([ana, sightings]) => {
        if (!active) return;
        setAnalysis(ana);
        setRecent(sightings);
        setError("");
      })
      .catch((e) => {
        if (!active) return;
        setError("Could not load dashboard data. Is the backend running?");
        console.error(e);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="loading-overlay">
        <div className="spinner" style={{ width: 36, height: 36, borderWidth: 4 }} />
        <p>Loading dashboard…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">🦁 Wildlife Dashboard</h1>
        </div>
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }

  const stats = [
    { icon: "🐾", label: "Total Sightings",  value: analysis?.total_sightings ?? 0, color: "green",  link: "/history" },
    { icon: "📷", label: "Image Detections", value: analysis?.image_count ?? 0,     color: "blue",   link: "/image" },
    { icon: "🎵", label: "Audio Detections", value: analysis?.audio_count ?? 0,     color: "amber",  link: "/audio" },
    { icon: "🦓", label: "Unique Species",   value: analysis?.unique_species ?? 0,  color: "purple", link: "/analytics" },
  ];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">🦁 Wildlife Dashboard</h1>
        <p className="page-subtitle">
          Real-time overview of wildlife detections and population monitoring data
        </p>
      </div>

      <div className="stats-grid">
        {stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>

      <div className="two-col-grid">
        <DetectionChart speciesCounts={analysis?.species_counts || []} />

        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <h2 className="card-title">🎯 Detection Accuracy</h2>
            <p className="card-subtitle">Average AI confidence across all detections</p>
            <div style={{ textAlign: "center", padding: "10px 0" }}>
              <div style={{ fontSize: 48, fontWeight: 800, color: "var(--clr-primary)" }}>
                {((analysis?.average_confidence || 0) * 100).toFixed(1)}%
              </div>
              <p style={{ color: "var(--clr-text-muted)", fontSize: 14 }}>
                Most detected:{" "}
                <strong>{analysis?.most_detected_species || "N/A"}</strong>
              </p>
            </div>
          </div>

          <QuickActions />
        </div>
      </div>

      <RecentDetections recent={recent} />
    </div>
  );
}
