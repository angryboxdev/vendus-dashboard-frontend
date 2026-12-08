import { CashFlowProvider } from "../../modules/cash-flow/cash-flow.module.tsx";
import { CashFlowView } from "../../modules/cash-flow/adapters/in/CashFlowView.tsx";
import { CashFlowV2View } from "../../modules/cash-flow/adapters/in/CashFlowV2View.tsx";
import { NewScreenOr } from "../../modules/finance-v2/adapters/in/LiveInvoicesScreen.tsx";
import { useDrePeriod } from "./DrePeriodContext";

/**
 * Mapa de rentabilidade → Fluxo de caixa (módulo `cash-flow`), com o período do seletor do Mapa.
 * Com o novo desenho ligado: a V2 (operacional | real); `?anterior=1` → a página anterior.
 */
export function FluxoCaixaPage() {
  const { period } = useDrePeriod();
  return (
    <CashFlowProvider>
      <NewScreenOr legacy={<CashFlowView year={period.year} month={period.month} />}>
        <CashFlowV2View year={period.year} month={period.month} />
      </NewScreenOr>
    </CashFlowProvider>
  );
}
