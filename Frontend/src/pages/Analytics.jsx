import { useEffect, useState } from "react";
import { sightingsAPI } from "../services/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell,
  LineChart, Line,
  ScatterChart, Scatter, ZAxis,
} from "recharts";

const COLORS = [
  "#16a34a", "#0ea5e9", "#f59e0b", "#8b5cf6",
  "#ef4444", "#06b6d4", "#f97316", "#ec4899",
];

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 14px", boxShadow: "0 4px 12px rgba(0,0,0,.1)" }}>
      {label && <p style={{ fontWeight: 700, marginBottom: 4 }}>{label}</p>}
      {payload.map((p, idx) => (
        <p key={idx} style={{ color: p.color || "#0f172a", fontSize: 13 }}>
          {p.name}: <strong>{p.value}</strong>
        </p>
      ))}
    </div>
  );
};

export default function Analytics() {
  const [analysis,     setAnalysis]     = useState(null);
  const [daily,        setDaily]        = useState([]);
  const [weekly,       setWeekly]       = useState([]);
  const [byType,       setByType]       = useState([]);
  const [conservation, setConservation] = useState(null);
  const [mapPoints,    setMapPoints]    = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState("");
  const [period,       setPeriod]       = useState(30);

  useEffect(() => {
    let active = true;
    Promise.all([
      sightingsAPI.analysis(),
      sightingsAPI.statsDaily(period),
      sightingsAPI.statsWeekly(),
      sightingsAPI.statsByType(),
      sightingsAPI.conservation(),
      sightingsAPI.map(),
    ])
      .then(([ana, d, w, bt, cons, mp]) => {
        if (!active) return;
        setAnalysis(ana);
        setDaily(d.daily_stats || []);
        setWeekly(w.weekly_stats || []);
        setByType(bt.species_by_type || []);
        setConservation(cons);
        setMapPoints(mp || []);
        setError("");
      })
      .catch((e) => {
        if (!active) return;
        setError("Could not load analytics. Is the backend running?");
        console.error(e);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const handlePeriodChange = (d) => {
    setLoading(true);
    setPeriod(d);
  };

  const speciesTypeMap = {};
  byType.forEach(({ species, detection_type, count }) => {
    if (!speciesTypeMap[species]) speciesTypeMap[species] = { species, image: 0, audio: 0 };
    speciesTypeMap[species][detection_type] = count;
  });
  const stackedData = Object.values(speciesTypeMap)
    .sort((a, b) => (b.image + b.audio) - (a.image + a.audio))
    .slice(0, 10);

  const pieData =
    analysis?.species_counts?.slice(0, 8).map((s) => ({
      name: s.species,
      value: s.count,
    })) || [];

  const scatterPoints = mapPoints.map((m) => ({
    x: m.longitude,
    y: m.latitude,
    z: Math.round((m.confidence || 0.5) * 100),
    species: m.species || "Unknown",
    location: m.location_name || "Field Coordinate",
    type: m.detection_type,
  }));

  const renderLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
    if (percent < 0.05) return null;
    const RADIAN = Math.PI / 180;
    const r = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + r * Math.cos(-midAngle * RADIAN);
    const y = cy + r * Math.sin(-midAngle * RADIAN);
    return (
      <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700}>
        {(percent * 100).toFixed(0)}%
      </text>
    );
  };

  if (loading) {
    return (
      <div className="loading-overlay">
        <div className="spinner" style={{ width: 36, height: 36, borderWidth: 4 }} />
        <p>Loading analytics…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 className="page-title">📊 Population Analytics</h1>
            <p className="page-subtitle">
              Species detection statistics and spatial insights from real database records.
              <span style={{ color: "var(--clr-warning)", fontSize: 12, marginLeft: 8 }}>
                ⚠️ Detection counts reflect recorded sightings, not true population abundance.
              </span>
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm no-print" onClick={() => window.print()}>
            🖨️ Print / PDF Report
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {/* Summary Stat Cards */}
      <div className="stats-grid">
        {[
          { icon: "🐾", label: "Total Sightings",  value: analysis?.total_sightings ?? 0, color: "green" },
          { icon: "📷", label: "Image Detections", value: analysis?.image_count ?? 0,     color: "blue" },
          { icon: "🎵", label: "Audio Detections", value: analysis?.audio_count ?? 0,     color: "amber" },
          { icon: "🦓", label: "Unique Species",   value: analysis?.unique_species ?? 0,  color: "purple" },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <div className={`stat-icon ${s.color}`}>{s.icon}</div>
            <div>
              <div className="stat-label">{s.label}</div>
              <div className="stat-value">{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Conservation Screening Insights */}
      {conservation && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
            <div>
              <h2 className="card-title">🌿 Conservation Monitoring Index</h2>
              <p className="card-subtitle" style={{ marginBottom: 8 }}>
                Weighted monitoring index computed from observed species richness, confidence quality, and GPS coverage
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <span className="badge badge-green">
                  Index Score: {conservation.ecosystem_index?.ecosystem_health_score ?? 0} / 100
                </span>
                <span className="badge badge-purple">
                  Status: {conservation.ecosystem_index?.conservation_status || "N/A"}
                </span>
                <span className="badge badge-image">
                  Priority Species Hits: {conservation.priority_species_detections}
                </span>
                <span className="badge badge-audio">
                  Geotagged: {conservation.geotagged_sightings} / {conservation.total_sightings}
                </span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>High-Confidence Ratio</div>
              <div style={{ fontSize: 30, fontWeight: 800, color: "var(--clr-primary)" }}>
                {conservation.high_confidence_ratio}%
              </div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: "var(--clr-text-muted)", marginTop: 12 }}>
            {conservation.methodology_note}
          </p>
        </div>
      )}

      {/* Row 1: Bar Chart + Pie Chart */}
      <div className="two-col-grid" style={{ marginBottom: 20 }}>
        <div className="chart-section" style={{ marginBottom: 0 }}>
          <div className="chart-header">
            <div className="chart-title">🏆 Species Detection Count</div>
            <div className="chart-subtitle">Total sightings per species (image + audio)</div>
          </div>
          {analysis?.species_counts?.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={analysis.species_counts.slice(0, 10)} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="species" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" name="Sightings" radius={[6, 6, 0, 0]}>
                  {analysis.species_counts.slice(0, 10).map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty-state" style={{ padding: "40px 0" }}>
              <div className="empty-state-icon">📊</div>
              <p className="empty-state-title">No data yet</p>
              <p className="empty-state-text">Upload images or audio to generate statistics.</p>
            </div>
          )}
        </div>

        <div className="chart-section" style={{ marginBottom: 0 }}>
          <div className="chart-header">
            <div className="chart-title">🥧 Species Distribution</div>
            <div className="chart-subtitle">Proportion of detections by species</div>
          </div>
          {pieData.length ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    outerRadius={95}
                    dataKey="value"
                    labelLine={false}
                    label={renderLabel}
                  >
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v, n) => [v, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 8 }}>
                {pieData.map((d, i) => (
                  <span key={d.name} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: COLORS[i % COLORS.length], display: "inline-block" }} />
                    {d.name}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state" style={{ padding: "40px 0" }}>
              <div className="empty-state-icon">🥧</div>
              <p className="empty-state-title">No data yet</p>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Daily Trend Line Chart */}
      <div className="chart-section">
        <div className="chart-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div className="chart-title">📈 Detection Trend</div>
            <div className="chart-subtitle">Daily sighting count over time (from actual database records)</div>
          </div>
          <div className="no-print" style={{ display: "flex", gap: 6 }}>
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                className={`btn btn-sm ${period === d ? "btn-primary" : "btn-ghost"}`}
                onClick={() => handlePeriodChange(d)}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        {daily.some((r) => r.count > 0) ? (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={daily} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => v.substring(5)} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip content={<CustomTooltip />} />
              <Line type="monotone" dataKey="count" name="Detections" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 3, fill: "#16a34a" }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="empty-state" style={{ padding: "50px 0" }}>
            <div className="empty-state-icon">📈</div>
            <p className="empty-state-title">No detections in this period</p>
            <p className="empty-state-text">Try a wider date range or upload some detections first.</p>
          </div>
        )}
      </div>

      {/* Row 3: Image vs Audio Stacked Bar */}
      <div className="chart-section">
        <div className="chart-header">
          <div className="chart-title">📷 vs 🎵 Detection Type by Species</div>
          <div className="chart-subtitle">Image and audio sighting counts split per species</div>
        </div>
        {stackedData.length ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={stackedData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="species" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="image" name="Image" stackId="a" fill="#0ea5e9" />
              <Bar dataKey="audio" name="Audio" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="empty-state" style={{ padding: "40px 0" }}>
            <div className="empty-state-icon">📊</div>
            <p className="empty-state-title">No type breakdown available</p>
          </div>
        )}
      </div>

      {/* Row 4: Geotagged Sightings Spatial Plot */}
      <div className="chart-section">
        <div className="chart-header">
          <div className="chart-title">🗺️ Spatial Sightings Map (GPS Coordinates)</div>
          <div className="chart-subtitle">Geotagged detections plotted by Longitude (X) and Latitude (Y)</div>
        </div>
        {scatterPoints.length ? (
          <>
            <ResponsiveContainer width="100%" height={260}>
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" dataKey="x" name="Longitude" unit="°" tick={{ fontSize: 11 }} />
                <YAxis type="number" dataKey="y" name="Latitude" unit="°" tick={{ fontSize: 11 }} />
                <ZAxis type="number" dataKey="z" range={[80, 260]} name="Confidence %" />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const pt = payload[0].payload;
                    return (
                      <div style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 14px", fontSize: 13 }}>
                        <strong>{pt.species}</strong> ({pt.type})
                        <div>📍 {pt.location}</div>
                        <div>Lat {pt.y}, Lon {pt.x}</div>
                        <div>Confidence: {pt.z}%</div>
                      </div>
                    );
                  }}
                />
                <Scatter name="Sightings" data={scatterPoints} fill="#16a34a" />
              </ScatterChart>
            </ResponsiveContainer>

            <div className="table-wrapper" style={{ marginTop: 14 }}>
              <table className="wl-table">
                <thead>
                  <tr>
                    <th>Species</th>
                    <th>Zone</th>
                    <th>Coordinates</th>
                    <th>Map Link</th>
                  </tr>
                </thead>
                <tbody>
                  {mapPoints.slice(0, 8).map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.species}</strong></td>
                      <td>{m.location_name || "Field Coordinate"}</td>
                      <td>{m.latitude.toFixed(4)}, {m.longitude.toFixed(4)}</td>
                      <td>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${m.latitude}&mlon=${m.longitude}#map=14/${m.latitude}/${m.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: "var(--clr-secondary)", fontWeight: 600 }}
                        >
                          OpenStreetMap ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ padding: "30px 0" }}>
            <div className="empty-state-icon">🧭</div>
            <p className="empty-state-title">No geotagged sightings yet</p>
            <p className="empty-state-text">Enter GPS coordinates when uploading images or audio to plot detections spatially.</p>
          </div>
        )}
      </div>

      {/* Row 5: Weekly Trend */}
      {weekly.length > 0 && (
        <div className="chart-section">
          <div className="chart-header">
            <div className="chart-title">📅 Weekly Activity (Last 12 Weeks)</div>
            <div className="chart-subtitle">Aggregated detections per ISO week</div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={weekly} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" name="Detections" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="alert alert-info" style={{ marginTop: 4 }}>
        ℹ️ <strong>Important:</strong> These counts represent AI detection records, not verified wildlife census data.
        Population estimation requires repeated surveys, survey-effort normalization, and statistical models (e.g. N-mixture or occupancy models).
        Do not interpret sighting counts as population size or trend direction without field validation.
      </div>
    </div>
  );
}
