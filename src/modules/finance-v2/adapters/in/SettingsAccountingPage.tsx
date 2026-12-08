import { SlideSwitch } from "../../../../components/ui/index.ts";
import type { VatPeriodicity } from "../../domain/ports/out/finance-settings.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { GLASS_CARD } from "./glass.ts";
import { SettingRow, SettingsSectionTitle } from "./settings-parts.tsx";
import { useFinanceData } from "./use-finance-data.ts";

/** Configurações › Contabilidade (Q25): periodicidade do IVA. */
export function SettingsAccountingPage() {
  const mod = useFinanceV2Module();
  const { settings } = useFinanceData();
  if (!settings) return null;
  return (
    <>
      <SettingsSectionTitle title="Contabilidade" description="Dados que o financeiro usa para preparar a informação para o contabilista." />
      <section className={`${GLASS_CARD} divide-y divide-line-subtle`}>
        <SettingRow
          title="Periodicidade do IVA"
          description="Agrupa o IVA das faturas por mês ou por trimestre nos resumos do financeiro. Confirme com o seu contabilista qual se aplica à empresa."
        >
          <SlideSwitch<VatPeriodicity>
            label="Periodicidade do IVA"
            itemWidthClass="w-24"
            value={settings.vatPeriodicity}
            onChange={(v) => void mod.updateSettings.execute({ vatPeriodicity: v })}
            options={[
              { key: "monthly", label: "Mensal" },
              { key: "quarterly", label: "Trimestral" },
            ]}
          />
        </SettingRow>
      </section>
    </>
  );
}
