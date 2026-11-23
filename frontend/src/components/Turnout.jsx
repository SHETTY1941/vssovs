export default function Turnout({ pct, style }) {
  return (
    <div className="turnout" style={style}>
      <div className="turnout__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}
