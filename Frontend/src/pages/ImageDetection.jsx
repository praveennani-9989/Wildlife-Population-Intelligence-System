import { useRef, useState } from "react";
import { detectAPI, fileURL } from "../services/api";
import LocationFields from "../components/LocationFields";

const EMPTY_META = { locationName: "", latitude: "", longitude: "", notes: "" };

export default function ImageDetection() {
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview]           = useState(null);
  const [meta, setMeta]                 = useState(EMPTY_META);
  const [result, setResult]             = useState(null);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState("");

  const handleImage = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError("");
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file || !file.type.startsWith("image/")) return;
    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError("");
  };

  const handleDetect = async () => {
    if (!selectedFile) { setError("Please select an image first."); return; }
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
      const data = await detectAPI.image(selectedFile, meta);
      setResult(data);
    } catch (err) {
      setError(err.message || "Image detection failed. Is the backend running?");
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setError("");
    setMeta(EMPTY_META);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confColor = (c) =>
    c >= 0.7 ? "high" : c >= 0.4 ? "medium" : "low";

  const annotatedURL = result?.annotated_image_url
    ? fileURL(result.annotated_image_url)
    : null;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">📷 Image Detection</h1>
        <p className="page-subtitle">
          Upload a wildlife or camera-trap photo — YOLOv8 will detect multiple animals, draw bounding boxes, and store the sighting.
        </p>
      </div>

      <div className="card">
        <h2 className="card-title">Upload Wildlife Image</h2>
        <p className="card-subtitle">Supports JPEG, PNG, WebP, BMP · Max 20 MB</p>

        <div
          className="upload-zone"
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
        >
          <div className="upload-zone-icon">📸</div>
          <div className="upload-zone-title">
            {selectedFile ? selectedFile.name : "Click or drag an image here"}
          </div>
          <div className="upload-zone-hint">
            {selectedFile
              ? `${(selectedFile.size / 1024).toFixed(0)} KB`
              : "JPEG · PNG · WebP · BMP"}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleImage}
        />

        <LocationFields meta={meta} onChange={setMeta} />

        <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
            📁 Choose Image
          </button>
          <button
            className="btn btn-primary"
            onClick={handleDetect}
            disabled={!selectedFile || loading}
          >
            {loading ? (
              <>
                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                Detecting…
              </>
            ) : (
              "🔍 Detect Animals"
            )}
          </button>
          {selectedFile && (
            <button className="btn btn-danger" onClick={handleClear}>
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">⚠️ {error}</div>}

      {preview && (
        <div className="card">
          <h2 className="card-title">🖼️ Image Preview</h2>
          {result && annotatedURL ? (
            <div className="image-compare">
              <div className="image-compare-panel">
                <div className="image-compare-label">📸 Original</div>
                <img src={preview} alt="Original" className="image-compare-img" />
              </div>
              <div className="image-compare-panel">
                <div className="image-compare-label">🎯 YOLOv8 Annotated</div>
                <img src={annotatedURL} alt="Annotated" className="image-compare-img" />
              </div>
            </div>
          ) : (
            <img
              src={preview}
              alt="Selected"
              style={{
                maxWidth: "100%",
                maxHeight: 420,
                display: "block",
                borderRadius: "var(--radius-md)",
                objectFit: "contain",
                margin: "12px auto",
              }}
            />
          )}
        </div>
      )}

      {result && (
        <div>
          <div className="card" style={{ borderLeft: "4px solid var(--clr-primary)", padding: "16px 20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <div style={{ fontSize: 13, color: "var(--clr-text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em" }}>
                  Detection Summary
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
                  {result.total_animals === 0
                    ? "No animals detected"
                    : `${result.total_animals} animal${result.total_animals > 1 ? "s" : ""} detected`}
                </div>
              </div>
              {result.sighting_id && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>Saved as Sighting</div>
                  <div style={{ fontWeight: 700, color: "var(--clr-primary)", fontSize: 18 }}>
                    #{result.sighting_id}
                  </div>
                </div>
              )}
            </div>
          </div>

          {result.detections?.length > 0 ? (
            <div className="card">
              <h2 className="card-title">🐾 Detected Animals</h2>
              <p className="card-subtitle">Each detected animal with bounding box coordinates and confidence</p>

              {result.detections.map((det, i) => {
                const level = confColor(det.confidence);
                return (
                  <div className="detection-animal-card" key={i}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                        <span style={{ fontSize: 24 }}>
                          {det.species === "Elephant" ? "🐘" :
                           det.species === "Lion"     ? "🦁" :
                           det.species === "Leopard"  ? "🐆" :
                           det.species === "Giraffe"  ? "🦒" :
                           det.species === "Zebra"    ? "🦓" : "🐾"}
                        </span>
                        <div>
                          <div className="detection-species">{det.species}</div>
                          <div style={{ fontSize: 12, color: "var(--clr-text-muted)" }}>
                            Bbox: [{det.bbox.join(", ")}]
                          </div>
                        </div>
                      </div>

                      <div className="confidence-bar-wrapper">
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                          <span style={{ color: "var(--clr-text-muted)" }}>Confidence</span>
                          <span style={{ fontWeight: 700 }}>{(det.confidence * 100).toFixed(1)}%</span>
                        </div>
                        <div className="confidence-bar-bg">
                          <div
                            className={`confidence-bar-fill ${level}`}
                            style={{ width: `${det.confidence * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <span className={`badge ${level === "high" ? "badge-green" : level === "medium" ? "badge-purple" : "badge-red"}`}>
                      {level.toUpperCase()}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon">🔍</div>
                <p className="empty-state-title">No animals detected</p>
                <p className="empty-state-text">
                  Try a clearer image or one with more visible animals.
                  The YOLOv8 model supports 54 wildlife species (including Zebra, Lion, Leopard, Elephant, Giraffe, Tiger, Bear, and more).
                </p>
              </div>
            </div>
          )}

          <div className="alert alert-success">
            ✅ Detection complete. Results saved to database (Sighting #{result.sighting_id}).
          </div>
        </div>
      )}
    </div>
  );
}
