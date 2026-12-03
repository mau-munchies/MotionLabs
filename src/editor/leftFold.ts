/**
 * Whether the left column is folded into its 44 px rail (Ctrl+\, or the button in its header). The choice is remembered in
 * localStorage; on top of it the column folds by itself when the window is too narrow for the stage — that automatic fold is
 * never stored, so the column comes back as the user left it when the window grows.
 */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { MOBILE_MAX, shouldAutoFold } from './layoutMath';

export const LEFT_FOLD_KEY = 'ml.leftFolded';

/** only "1" means folded: anything else — an empty value, garbage, a blocked storage — leaves the column open */
export function loadFolded(read: () => string | null): boolean {
  try {
    return read() === '1';
  } catch {
    return false;
  }
}

function save(folded: boolean) {
  try {
    localStorage.setItem(LEFT_FOLD_KEY, folded ? '1' : '0');
  } catch { /* private mode / blocked: works, just not remembered */ }
}

interface LeftFoldState {
  folded: boolean;
  toggle: () => void;
  setFolded: (v: boolean) => void;
}

export const useLeftFold = create<LeftFoldState>((set, get) => ({
  folded: loadFolded(() => (typeof localStorage === 'undefined' ? null : localStorage.getItem(LEFT_FOLD_KEY))),
  toggle: () => get().setFolded(!get().folded),
  setFolded: (v) => {
    save(v);
    set({ folded: v });
  },
}));

/**
 * the fold in force now: the user's choice, or the automatic one of a narrow window (it follows window resizes). On a phone (<= MOBILE_MAX)
 * the column is never folded: there it is one of the three panels of the page, shown whole.
 */
export function useEffectiveFold(): boolean {
  const folded = useLeftFold((s) => s.folded);
  const { auto, phone } = useWindowFold();
  return !phone && (folded || auto);
}

/** whether the fold now is the automatic one (narrow window, never stored): then a click that "opens" the column must not rewrite the user's choice */
export function useAutoFold(): boolean {
  return useWindowFold().auto;
}

function useWindowFold(): { auto: boolean; phone: boolean } {
  const read = () => typeof window !== 'undefined' && window.innerWidth > MOBILE_MAX && shouldAutoFold(window.innerWidth);
  const [auto, setAuto] = useState(read);
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth <= MOBILE_MAX);
  useEffect(() => {
    const onResize = () => { setAuto(read()); setPhone(window.innerWidth <= MOBILE_MAX); };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return { auto, phone };
}
