export default function DetectionChart({ speciesCounts = [] }) {
  const max = speciesCounts[0]?.count || 1;

  return (
    <div className="card">
      <h2 className="card-title">🏆 Most Detected Species</h2>
      <p className="card-subtitle">Ranked by number of sightings recorded</p>
      {speciesCounts.length ? (
        <div>
          {speciesCounts.slice(0, 6).map((s, i) => {
            const pct = (s.count / max) * 100;
            return (
              <div className="species-bar-row" key={s.species}>
                <div className="species-bar-label" title={s.species}>
                  {i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : `${i + 1}. `}
                  {s.species}
                </div>
                <div className="species-bar-bg">
                  <div className="species-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="species-bar-count">{s.count}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="empty-state" style={{ padding: "30px 0" }}>
          <div className="empty-state-icon">🦒</div>
          <p className="empty-state-title">No sightings yet</p>
          <p className="empty-state-text">Upload an image or audio to get started</p>
        </div>
      )}
    </div>
  );
}
