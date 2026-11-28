/** One-shot messages (flash_render in functions.php). */
export function Notice({ type = 'ok', children, style }) {
  return <div className={`notice notice--${type}`} style={style}>{children}</div>;
}

export function Flashes({ items, t = (x) => x }) {
  return items.map((f, i) => (
    // eslint-disable-next-line react/no-array-index-key
    <Notice key={i} type={f.type}>{t(f.message)}</Notice>
  ));
}
