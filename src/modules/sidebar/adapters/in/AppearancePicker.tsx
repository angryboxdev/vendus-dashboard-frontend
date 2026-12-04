import { Moon, Sparkles, Sun } from "lucide-react";
import { APPEARANCES, useAppearance } from "../../../../lib/appearance.ts";

const ICONS = { sun: Sun, moon: Moon, sparkles: Sparkles } as const;

/**
 * Aparência (2026-12-04): três ícones por baixo de «Integrações», em Configurações. O tema principal
 * (claro) vem primeiro; os nomes internos nunca aparecem, só a dica ao passar o rato.
 */
export function AppearancePicker() {
  const [current, choose] = useAppearance();
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1.5">
      <span className="sb-label text-sm font-medium">Aparência</span>
      <div className="sb-seg flex items-center gap-0.5 rounded-full p-0.5" role="radiogroup" aria-label="Aparência">
        {APPEARANCES.map((a) => {
          const Icon = ICONS[a.icon];
          const active = current === a.key;
          return (
            <button
              key={a.key}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={a.label}
              title={a.label}
              onClick={() => !active && choose(a.key)}
              className={`sb-seg-btn grid h-7 w-7 place-items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ED5C32] ${active ? "is-active" : ""}`}
            >
              <Icon className="h-4 w-4" strokeWidth={2} aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}
