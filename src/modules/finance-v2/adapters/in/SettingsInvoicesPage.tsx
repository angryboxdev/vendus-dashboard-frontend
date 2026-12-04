import { useState, type ReactNode } from "react";
import { GLASS_CARD } from "./glass.ts";
import { Button, PageShell, SlideSwitch } from "../../../../components/ui/index.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { useFinanceData } from "./use-finance-data.ts";

/**
 * Configurações › Faturas (Q25). No produto final fica nas Configurações gerais, ao lado de
 * Categorias, Contabilidade e Ramo e módulos; aqui só a secção que a página Faturas usa.
 */
export function SettingsInvoicesPage() {
  const mod = useFinanceV2Module();
  const { settings } = useFinanceData();
  const [copied, setCopied] = useState(false);
  if (!settings) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(settings.inboundEmailAddress ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <PageShell title="Configurações · Faturas" description="Como as faturas entram e o que acontece depois de confirmadas.">
      <section className={`${GLASS_CARD} divide-y divide-line-subtle`}>
        <SettingRow
          title="Enviar faturas ao Stock"
          description={settings.stockModuleActive ? "Mostra «Isto entra no stock?» na revisão. Desligado, nenhuma fatura vai para «Compras por rever»." : "O módulo de Stock não está ativo nesta empresa."}
        >
          <OnOff value={settings.sendInvoicesToStock} disabled={!settings.stockModuleActive} onChange={(v) => void mod.updateSettings.execute({ sendInvoicesToStock: v })} label="Enviar faturas ao Stock" />
        </SettingRow>
        <SettingRow
          title="Confirmar automaticamente com o QR da AT"
          description="Só quando o QR é válido, o fornecedor já é conhecido pelo NIF, não há suspeita de duplicado e a categoria vem do histórico. As outras ficam em «Por rever»."
        >
          <OnOff value={settings.autoConfirmWithQr} onChange={(v) => void mod.updateSettings.execute({ autoConfirmWithQr: v })} label="Confirmar automaticamente com o QR da AT" />
        </SettingRow>
        <SettingRow title="Receber faturas por email" description="Os fornecedores enviam o PDF para este endereço; a fatura aparece em «Por rever» depois de lida.">
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-surface-soft px-2 py-1 text-xs text-navy-900">{settings.inboundEmailAddress ?? "—"}</code>
            <Button size="sm" variant="secondary" onClick={() => void copy()}>{copied ? "Copiado" : "Copiar"}</Button>
          </div>
        </SettingRow>
      </section>
    </PageShell>
  );
}

function SettingRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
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

function OnOff({ value, onChange, disabled, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <div className={disabled ? "pointer-events-none opacity-50" : ""} aria-disabled={disabled}>
      <SlideSwitch<"off" | "on"> label={label} itemWidthClass="w-16" value={value ? "on" : "off"} onChange={(v) => onChange(v === "on")} options={[{ key: "off", label: "Não" }, { key: "on", label: "Sim" }]} />
    </div>
  );
}
