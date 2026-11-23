export default function Stat({ label, value, children }) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      <div className="stat__value">{value}</div>
      {children}
    </div>
  );
}
