import { useSyncExternalStore } from "react";

/**
 * Aparência escolhida pelo utilizador (2026-12-04). O seletor vive na barra lateral (Configurações);
 * por agora só o protótipo do Financeiro (`finance-v2`) muda de aspeto. Guardada neste browser.
 *
 * Os nomes internos (moderna/ousada/criativa) nunca aparecem: o utilizador vê um ícone e a dica.
 */
export type Appearance = "moderna" | "ousada" | "criativa";

/** Tema principal: o que se vê sem escolher nada. */
export const DEFAULT_APPEARANCE: Appearance = "moderna";

export const APPEARANCES: Array<{ key: Appearance; icon: "sun" | "moon" | "sparkles"; label: string }> = [
  { key: "moderna", icon: "sun", label: "Claro (padrão)" },
  { key: "ousada", icon: "moon", label: "Escuro" },
  { key: "criativa", icon: "sparkles", label: "Cores da marca" },
];

const KEY = "app.appearance";
const listeners = new Set<() => void>();

export function isAppearance(value: string | null): value is Appearance {
  return APPEARANCES.some((a) => a.key === value);
}

export function getAppearance(): Appearance {
  try {
    const stored = localStorage.getItem(KEY);
    if (isAppearance(stored)) return stored;
  } catch {
    /* sem armazenamento */
  }
  return DEFAULT_APPEARANCE;
}

export function setAppearance(next: Appearance) {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* sem armazenamento */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage); // outras abas
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAppearance(): [Appearance, (next: Appearance) => void] {
  const value = useSyncExternalStore(subscribe, getAppearance, () => DEFAULT_APPEARANCE);
  return [value, setAppearance];
}
