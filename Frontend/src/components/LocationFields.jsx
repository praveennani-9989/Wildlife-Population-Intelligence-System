import { useState } from "react";

export default function LocationFields({ meta, onChange }) {
  const [geoError, setGeoError] = useState("");

  const handleField = (e) => {
    setGeoError("");
    onChange({ ...meta, [e.target.name]: e.target.value });
  };

  const handleUseGPS = () => {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError("Geolocation is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          ...meta,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        });
      },
      (err) => {
        setGeoError(err.message || "Could not retrieve GPS coordinates.");
      }
    );
  };

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--clr-border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--clr-text-muted)" }}>
          📍 Location & Field Notes (Optional)
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={handleUseGPS}>
          🧭 Use Current GPS
        </button>
      </div>

      {geoError && (
        <div className="alert alert-warning" style={{ marginBottom: 12, padding: "8px 12px", fontSize: 13 }}>
          ⚠️ {geoError}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Location / Zone</label>
          <input
            className="form-input"
            name="locationName"
            type="text"
            placeholder="e.g. Serengeti North Gate"
            value={meta.locationName}
            onChange={handleField}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Latitude (-90 to 90)</label>
          <input
            className="form-input"
            name="latitude"
            type="number"
            step="any"
            min="-90"
            max="90"
            placeholder="-2.3333"
            value={meta.latitude}
            onChange={handleField}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Longitude (-180 to 180)</label>
          <input
            className="form-input"
            name="longitude"
            type="number"
            step="any"
            min="-180"
            max="180"
            placeholder="34.8333"
            value={meta.longitude}
            onChange={handleField}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Field Notes</label>
          <input
            className="form-input"
            name="notes"
            type="text"
            placeholder="Camera trap ID, weather..."
            value={meta.notes}
            onChange={handleField}
          />
        </div>
      </div>
    </div>
  );
}
