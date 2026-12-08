import type { ReactNode } from "react";
import { SlideSwitch } from "../../../../components/ui/index.ts";

/** Peças comuns das páginas de Configurações do financeiro. */

export function SettingsSectionTitle({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
        <p className="text-sm text-ink-secondary">{description}</p>
      </div>
      {actions}
    </div>
  );
}

export function SettingRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
      <div className="min-w-0 max-w-xl">
        <p className="text-sm font-medium text-navy-900">{title}</p>
        <p className="mt-0.5 text-sm text-ink-secondary">{description}</p>
      </div>
      {children}
    </div>
  );
}

export function OnOff({ value, onChange, disabled, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <div className={disabled ? "pointer-events-none opacity-50" : ""} aria-disabled={disabled}>
      <SlideSwitch<"off" | "on"> label={label} itemWidthClass="w-16" value={value ? "on" : "off"} onChange={(v) => onChange(v === "on")} options={[{ key: "off", label: "Não" }, { key: "on", label: "Sim" }]} />
    </div>
  );
}
