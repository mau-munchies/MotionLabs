import { useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'motionlabs-theme';

function preferredTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch { /* Storage may be unavailable in private browser contexts. */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

applyTheme(preferredTheme());

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(preferredTheme);
  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    setTheme(next);
    try { localStorage.setItem(KEY, next); } catch { /* Theme still works without persistence. */ }
  };
  return { theme, toggleTheme };
}
