import { useCallback, useEffect, useRef, useState } from "react";
import { detectAPI, fileURL, sightingsAPI } from "../services/api";
import LocationFields from "../components/LocationFields";

const EMPTY_META = { locationName: "", latitude: "", longitude: "", notes: "" };

export default function AudioDetection() {
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [audioURL, setAudioURL]         = useState(null);
  const [meta, setMeta]                 = useState(EMPTY_META);
  const [result, setResult]             = useState(null);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState("");
  const [history, setHistory]           = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await sightingsAPI.getAll({ detection_type: "audio", limit: 10 });
      setHistory(data);
    } catch {
      // ignore initial history load error
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    sightingsAPI
      .getAll({ detection_type: "audio", limit: 10 })
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAudio = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    setAudioURL(URL.createObjectURL(file));
    setResult(null);
    setError("");
  };

  const handleDetect = async () => {
    if (!selectedFile) { setError("Please select an audio file first."); return; }
    if (meta.latitude !== "" && (Number(meta.latitude) < -90 || Number(meta.latitude) > 90)) {
      setError("Latitude must be between -90 and 90.");
      return;
    }
    if (meta.longitude !== "" && (Number(meta.longitude) < -180 || Number(meta.longitude) > 180)) {
      setError("Longitude must be between -180 and 180.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await detectAPI.audio(selectedFile, meta);
      setResult(data);
      refreshHistory();
    } catch (err) {
      setError(err.message || "Audio detection failed. Is the backend running?");
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setAudioURL(null);
    setResult(null);
    setError("");
    setMeta(EMPTY_META);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">🎵 Audio Detection</h1>
        <p className="page-subtitle">
          Upload a wildlife audio recording — the AI model will identify the animal species from its acoustic signature.
        </p>
      </div>

      <div className="card">
        <h2 className="card-title">Upload Wildlife Audio</h2>
        <p className="card-subtitle">Supports WAV, MP3, OGG, FLAC · Max 20 MB · Best results with 5-second clips</p>

        <div
          className="upload-zone"
          onClick={() => fileInputRef.current?.click()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (!file) return;
            setSelectedFile(file);
            setAudioURL(URL.createObjectURL(file));
            setResult(null);
            setError("");
          }}
          onDragOver={(e) => e.preventDefault()}
          style={{ borderColor: "var(--clr-accent)" }}
        >
          <div className="upload-zone-icon">🎙️</div>
          <div className="upload-zone-title">
            {selectedFile ? selectedFile.name : "Click or drag an audio file here"}
          </div>
          <div className="upload-zone-hint">
            {selectedFile
              ? `${(selectedFile.size / 1024).toFixed(0)} KB`
              : "WAV · MP3 · OGG · FLAC"}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".wav,.mp3,.ogg,.flac,audio/*"
          hidden
          onChange={handleAudio}
        />

        <LocationFields meta={meta} onChange={setMeta} />

        <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
            📁 Choose Audio
          </button>
          <button
            className="btn btn-primary"
            onClick={handleDetect}
            disabled={!selectedFile || loading}
          >
            {loading ? (
              <>
                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                Classifying…
              </>
            ) : (
              "🔊 Detect Animal Sound"
            )}
          </button>
          {selectedFile && (
            <button className="btn btn-danger" onClick={handleClear}>✕ Clear</button>
          )}
        </div>
      </div>

      {audioURL && (
        <div className="card">
          <h2 className="card-title">🎶 Selected Audio</h2>
          <div className="audio-player-wrapper">
            <p style={{ fontSize: 14, color: "var(--clr-text-muted)", marginBottom: 10 }}>
              {selectedFile?.name} · {(selectedFile?.size / 1024).toFixed(0)} KB
            </p>
            <audio controls src={audioURL} style={{ width: "100%" }} />
          </div>
        </div>
      )}

      {error && <div className="alert alert-error">⚠️ {error}</div>}

      {result && (
        <div>
          <div className="card" style={{ borderLeft: "4px solid var(--clr-accent)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--clr-text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em" }}>
                  Detected Species
                </div>
                <div style={{ fontSize: 32, fontWeight: 800, color: "var(--clr-text)", marginTop: 4 }}>
                  🐾 {result.species}
                </div>
                <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    className={`badge ${result.confidence_status === "good" ? "badge-green" : "badge-red"}`}
                  >
                    {result.confidence_status === "good" ? "✅ Good confidence" : "⚠️ Low confidence"}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: 20, color: "var(--clr-primary)" }}>
                    {(result.confidence * 100).toFixed(1)}%
                  </span>
                </div>

                <div style={{ marginTop: 12, maxWidth: 320 }}>
                  <div className="confidence-bar-bg">
                    <div
                      className={`confidence-bar-fill ${result.confidence >= 0.7 ? "high" : result.confidence >= 0.4 ? "medium" : "low"}`}
                      style={{ width: `${result.confidence * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {result.sighting_id && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>Saved as Sighting</div>
                  <div style={{ fontWeight: 700, color: "var(--clr-primary)", fontSize: 20 }}>#{result.sighting_id}</div>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <h2 className="card-title">📊 Top 5 Predictions</h2>
            <p className="card-subtitle">Ranked by model confidence score</p>

            <div className="predictions-list">
              {result.top_predictions.map((p, i) => (
                <div className="prediction-row" key={i}>
                  <div className={`prediction-rank ${i === 0 ? "top" : ""}`}>
                    {i + 1}
                  </div>
                  <div className="species-bar-bg" style={{ flex: 1 }}>
                    <div
                      className="species-bar-fill"
                      style={{
                        width: `${p.confidence * 100}%`,
                        background: i === 0 ? "var(--clr-primary)" : "var(--clr-border-dark)",
                      }}
                    />
                  </div>
                  <div className="prediction-species" style={{ minWidth: 120 }}>
                    {p.species}
                  </div>
                  <div className="prediction-pct">
                    {(p.confidence * 100).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {result.label_note && (
            <div className="alert alert-warning">
              {result.label_note}
            </div>
          )}

          <div className="alert alert-success">
            ✅ Audio classification complete. Saved to database as Sighting #{result.sighting_id}.
          </div>
        </div>
      )}

      {/* Recent Audio Detection History */}
      <div className="card" style={{ marginTop: 20 }}>
        <h2 className="card-title">📜 Recent Audio Detection History</h2>
        <p className="card-subtitle">Latest acoustic detections with inline playback</p>

        {historyLoading ? (
          <div className="loading-overlay" style={{ padding: "24px 0" }}>
            <div className="spinner" />
          </div>
        ) : history.length === 0 ? (
          <div className="empty-state" style={{ padding: "24px 0" }}>
            <div className="empty-state-icon">🎧</div>
            <p className="empty-state-title">No audio detections recorded yet</p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="wl-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Predicted Species</th>
                  <th>Confidence</th>
                  <th>Recording</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {history.map((s) => (
                  <tr key={s.id}>
                    <td style={{ color: "var(--clr-text-muted)", fontSize: 12 }}>{s.id}</td>
                    <td>
                      <strong>{s.species || "Unknown"}</strong>
                      {s.location_name && (
                        <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>📍 {s.location_name}</div>
                      )}
                    </td>
                    <td>
                      <strong style={{ color: "var(--clr-primary)" }}>
                        {((s.confidence || 0) * 100).toFixed(1)}%
                      </strong>
                    </td>
                    <td style={{ minWidth: 220 }}>
                      <audio controls preload="none" src={fileURL(s.file_path)} style={{ height: 34 }} />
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
    </div>
  );
}
