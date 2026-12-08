import { useState } from "react";
import { Button, Dialog } from "../../../../components/ui/index.ts";
import type { BranchPackages, BusinessBranch } from "../../domain/ports/out/finance-settings.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { GLASS_CARD } from "./glass.ts";
import { OnOff, SettingRow, SettingsSectionTitle } from "./settings-parts.tsx";
import { useFinanceData } from "./use-finance-data.ts";

const BRANCHES: Array<{ key: BusinessBranch; label: string; description: string }> = [
  { key: "restauracao", label: "Restauração", description: "Núcleo financeiro + pacote de restauração (plataformas, conferência de vendas, stock)." },
  { key: "outro", label: "Outro ramo", description: "Só o núcleo: faturas, fornecedores, a pagar, recorrências, bancos e DRE." },
];

const PACKAGES: Array<{ key: keyof BranchPackages; label: string; description: string }> = [
  { key: "deliveryPlatforms", label: "Plataformas de delivery", description: "Vendas e comissões das plataformas no financeiro e na DRE." },
  { key: "salesReconciliation", label: "Conferência de vendas", description: "Comparar o que o programa de vendas registou com o que entrou no banco." },
  { key: "stock", label: "Stock", description: "Faturas de mercadorias podem seguir para «Compras por rever» no Stock." },
];

/** Configurações › Ramo e módulos (Q25, ADR-0046): ramo da empresa e pacotes ativos. */
export function SettingsBranchPage() {
  const mod = useFinanceV2Module();
  const { settings } = useFinanceData();
  const [confirmOther, setConfirmOther] = useState(false);
  if (!settings) return null;
  const restaurant = settings.branch === "restauracao";

  const choose = (branch: BusinessBranch) => {
    if (branch === settings.branch) return;
    if (branch === "outro") setConfirmOther(true);
    else void mod.updateSettings.execute({ branch });
  };

  return (
    <>
      <SettingsSectionTitle title="Ramo e módulos" description="O ramo define o modelo de categorias de partida e os pacotes disponíveis." />
      <section className={`${GLASS_CARD} p-4 sm:p-5`}>
        <p className="text-sm font-medium text-navy-900">Ramo da empresa</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Ramo da empresa">
          {BRANCHES.map((b) => {
            const active = settings.branch === b.key;
            return (
              <button
                key={b.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => choose(b.key)}
                className={`rounded-2xl border p-4 text-left transition-colors ${active ? "border-brand-500 bg-white shadow-card" : "border-line bg-white/40 hover:border-navy-900/25"}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-navy-900">
                  <span className={`h-3 w-3 rounded-full border-2 ${active ? "border-brand-600 bg-brand-600" : "border-line"}`} aria-hidden />
                  {b.label}
                </span>
                <span className="mt-1 block text-sm text-ink-secondary">{b.description}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-ink-muted">Mudar de ramo não altera as categorias que já tem.</p>
      </section>

      <section className={`${GLASS_CARD} divide-y divide-line-subtle`} aria-label="Pacotes">
        <div className="p-4 sm:p-5">
          <p className="text-sm font-medium text-navy-900">Pacote de restauração</p>
          <p className="text-sm text-ink-secondary">{restaurant ? "Ligue só o que a empresa usa." : "Disponível só no ramo Restauração."}</p>
        </div>
        {PACKAGES.map((p) => (
          <SettingRow key={p.key} title={p.label} description={p.description}>
            <OnOff
              label={p.label}
              value={settings.packages[p.key]}
              disabled={!restaurant}
              onChange={(v) => void mod.updateSettings.execute({ packages: { ...settings.packages, [p.key]: v } })}
            />
          </SettingRow>
        ))}
      </section>

      <Dialog
        open={confirmOther}
        title="Mudar para «Outro ramo»?"
        description="Os pacotes de restauração ficam desligados (plataformas, conferência de vendas e stock). As categorias e as faturas mantêm-se."
        onClose={() => setConfirmOther(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmOther(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={() => {
                setConfirmOther(false);
                void mod.updateSettings.execute({ branch: "outro" });
              }}
            >
              Mudar de ramo
            </Button>
          </>
        }
      />
    </>
  );
}
