import { createContext, useContext, useState, type ReactNode } from 'react';
import type { HelpLevel } from '../shared/dossier.ts';

const KEY = 'orq.helpLevel';
const Ctx = createContext<{ level: HelpLevel; setLevel: (l: HelpLevel) => void }>({ level: 'guided', setLevel: () => {} });

/** Nivel de ayuda (REQ-042): cambia la cantidad de ayuda, nunca las funciones disponibles. */
export function HelpLevelProvider({ children }: { children: ReactNode }) {
  const [level, setLevelState] = useState<HelpLevel>(() => {
    const stored = localStorage.getItem(KEY);
    return stored === 'assisted' || stored === 'expert' ? stored : 'guided';
  });
  const setLevel = (l: HelpLevel) => {
    localStorage.setItem(KEY, l);
    setLevelState(l);
  };
  return <Ctx.Provider value={{ level, setLevel }}>{children}</Ctx.Provider>;
}

export const useHelpLevel = () => useContext(Ctx);
