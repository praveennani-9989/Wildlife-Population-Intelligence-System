import { useEffect, useState } from "react";
import { fileURL, sightingsAPI } from "../services/api";

const PAGE_SIZE = 15;

const TYPE_OPTIONS = [
  { value: "", label: "All Types" },
  { value: "image", label: "Image" },
  { value: "audio", label: "Audio" },
];

const CONF_OPTIONS = [
  { value: "", label: "All Confidence" },
  { value: "0.5", label: "≥ 50%" },
  { value: "0.7", label: "≥ 70%" },
  { value: "0.85", label: "≥ 85%" },
];

export default function History() {
  const [sightings, setSightings] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [exporting, setExporting] = useState(false);
  const [page, setPage]           = useState(0);
  const [total, setTotal]         = useState(0);
  const [deleting, setDeleting]   = useState(null);
  const [selected, setSelected]   = useState(null);

  const [filters, setFilters] = useState({
    search: "",
    species: "",
    detection_type: "",
    min_confidence: "",
    date_from: "",
    date_to: "",
  });

  const [applied, setApplied] = useState(filters);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    sightingsAPI
      .getAll({
        ...applied,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((data) => {
        if (!active) return;
        setSightings(data);
        setTotal(
          data.length === PAGE_SIZE
            ? (page + 2) * PAGE_SIZE
            : page * PAGE_SIZE + data.length
        );
        setError("");
      })
      .catch((e) => {
        if (!active) return;
        setError("Could not load sightings history.");
        console.error(e);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, applied, refreshTick]);

  const handleFilterChange = (e) =>
    setFilters((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleApply = () => {
    setLoading(true);
    setPage(0);
    setApplied({ ...filters });
  };

  const handleReset = () => {
    const empty = {
      search: "",
      species: "",
      detection_type: "",
      min_confidence: "",
      date_from: "",
      date_to: "",
    };
    setLoading(true);
    setFilters(empty);
    setApplied(empty);
    setPage(0);
  };

  const handleDelete = async (id) => {
    if (!confirm(`Delete sighting #${id}? This cannot be undone.`)) return;
    setDeleting(id);
    try {
      await sightingsAPI.delete(id);
      if (selected?.id === id) setSelected(null);
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } catch (e) {
      alert(`Delete failed: ${e.message}`);
    } finally {
      setDeleting(null);
    }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      await sightingsAPI.downloadCSV(applied);
    } catch (e) {
      alert(`CSV export failed: ${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div>
      <div className="page-header">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 className="page-title">📋 Sightings History</h1>
            <p className="page-subtitle">Browse, filter, search, and export all wildlife detection records</p>
          </div>
          <div className="no-print" style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleExportCSV}
              disabled={exporting}
            >
              {exporting ? "Exporting…" : "⬇️ Export CSV"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
            >
              🖨️ Print / PDF
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card no-print">
        <h2 className="card-title">🔍 Filter & Search Sightings</h2>
        <div className="filter-bar" style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label">Search</label>
            <input
              className="form-input"
              name="search"
              type="text"
              placeholder="Species, location, notes…"
              value={filters.search}
              onChange={handleFilterChange}
              style={{ minWidth: 180 }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Species</label>
            <input
              className="form-input"
              name="species"
              type="text"
              placeholder="e.g. Lion"
              value={filters.species}
              onChange={handleFilterChange}
              style={{ minWidth: 140 }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Detection Type</label>
            <select
              className="form-input form-select"
              name="detection_type"
              value={filters.detection_type}
              onChange={handleFilterChange}
              style={{ minWidth: 130 }}
            >
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Min Confidence</label>
            <select
              className="form-input form-select"
              name="min_confidence"
              value={filters.min_confidence}
              onChange={handleFilterChange}
              style={{ minWidth: 135 }}
            >
              {CONF_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">From Date</label>
            <input
              className="form-input"
              name="date_from"
              type="date"
              value={filters.date_from}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group">
            <label className="form-label">To Date</label>
            <input
              className="form-input"
              name="date_to"
              type="date"
              value={filters.date_to}
              onChange={handleFilterChange}
            />
          </div>

          <div className="form-group" style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
            <button className="btn btn-primary" onClick={handleApply}>Apply</button>
            <button className="btn btn-ghost" onClick={handleReset}>Reset</button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {loading ? (
          <div className="loading-overlay">
            <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3 }} />
            <p>Loading sightings…</p>
          </div>
        ) : sightings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">🔍</div>
            <p className="empty-state-title">No sightings found</p>
            <p className="empty-state-text">Try adjusting your filters or upload some detections first.</p>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <span style={{ fontSize: 13, color: "var(--clr-text-muted)" }}>
                Showing {sightings.length} record{sightings.length !== 1 ? "s" : ""}
                {page > 0 ? ` (page ${page + 1})` : ""}
              </span>
            </div>

            <div className="table-wrapper">
              <table className="wl-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Species</th>
                    <th>Confidence</th>
                    <th>Type</th>
                    <th>Location</th>
                    <th>Timestamp</th>
                    <th className="no-print">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sightings.map((s) => {
                    const conf = s.confidence || 0;
                    const confColor =
                      conf >= 0.7
                        ? "var(--clr-primary)"
                        : conf >= 0.4
                        ? "var(--clr-warning)"
                        : "var(--clr-danger)";
                    return (
                      <tr key={s.id}>
                        <td style={{ color: "var(--clr-text-muted)", fontSize: 12 }}>{s.id}</td>
                        <td>
                          <strong>{s.species || "—"}</strong>
                          {s.notes && (
                            <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }} title={s.notes}>
                              📝 {s.notes.substring(0, 40)}{s.notes.length > 40 ? "…" : ""}
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{ fontWeight: 700, color: confColor }}>
                            {(conf * 100).toFixed(1)}%
                          </span>
                        </td>
                        <td>
                          <span className={`badge badge-${s.detection_type}`}>
                            {s.detection_type === "image" ? "📷" : "🎵"} {s.detection_type}
                          </span>
                        </td>
                        <td style={{ fontSize: 13 }}>
                          {s.location_name && <div>{s.location_name}</div>}
                          {s.latitude != null ? (
                            <span style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>
                              {s.latitude.toFixed(4)}, {s.longitude?.toFixed(4)}
                            </span>
                          ) : (
                            !s.location_name && <span style={{ color: "var(--clr-text-light)" }}>—</span>
                          )}
                        </td>
                        <td style={{ fontSize: 13, color: "var(--clr-text-muted)", whiteSpace: "nowrap" }}>
                          {s.timestamp ? new Date(s.timestamp).toLocaleString() : "—"}
                        </td>
                        <td className="no-print">
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              className="btn btn-outline btn-sm"
                              onClick={() => setSelected(s)}
                              title="Inspect sighting"
                            >
                              👁️
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDelete(s.id)}
                              disabled={deleting === s.id}
                              title="Delete sighting"
                            >
                              {deleting === s.id ? (
                                <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
                              ) : (
                                "🗑️"
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="pagination no-print">
                <button
                  className="pagination-btn"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  ‹
                </button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  const p = Math.max(0, Math.min(page - 2, totalPages - 5)) + i;
                  return (
                    <button
                      key={p}
                      className={`pagination-btn ${p === page ? "active" : ""}`}
                      onClick={() => setPage(p)}
                    >
                      {p + 1}
                    </button>
                  );
                })}
                <button
                  className="pagination-btn"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={sightings.length < PAGE_SIZE}
                >
                  ›
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sighting Detail Modal */}
      {selected && (
        <div className="modal-backdrop no-print" onClick={() => setSelected(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                🐾 Sighting #{selected.id} — {selected.species || "Unknown"}
              </h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>✕ Close</button>
            </div>

            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
              <span className={`badge badge-${selected.detection_type}`}>{selected.detection_type}</span>
              <span className="badge badge-green">
                Confidence: {((selected.confidence || 0) * 100).toFixed(1)}%
              </span>
              {selected.location_name && <span className="badge badge-purple">📍 {selected.location_name}</span>}
              {selected.latitude != null && (
                <span className="badge badge-purple">
                  GPS: {selected.latitude.toFixed(4)}, {selected.longitude?.toFixed(4)}
                </span>
              )}
            </div>

            {selected.notes && (
              <div className="alert alert-info">📝 <strong>Notes:</strong> {selected.notes}</div>
            )}

            {selected.detection_type === "image" ? (
              <div className={selected.annotated_path ? "image-compare" : ""}>
                <div className="image-compare-panel">
                  <div className="image-compare-label">📸 Original</div>
                  <img src={fileURL(selected.file_path)} alt="Original" className="image-compare-img" />
                </div>
                {selected.annotated_path && (
                  <div className="image-compare-panel">
                    <div className="image-compare-label">🎯 Annotated</div>
                    <img src={fileURL(selected.annotated_path)} alt="Annotated" className="image-compare-img" />
                  </div>
                )}
              </div>
            ) : (
              <div className="audio-player-wrapper">
                <audio controls src={fileURL(selected.file_path)} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
