import { useEffect } from 'react';
import { useApp } from '../context/AppContext.jsx';

/** "<page> · <election name>", as header.php set it. */
export function useTitle(title) {
  const { meta } = useApp();
  useEffect(() => {
    document.title = `${title} · ${meta.appName}`;
  }, [title, meta.appName]);
}
