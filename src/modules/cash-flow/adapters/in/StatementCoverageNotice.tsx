import { Link } from "react-router-dom";
import { AlertBanner, IconCheck } from "../../../../components/ui/index.ts";
import type { CoverageSummary } from "../../domain/entities/statement-coverage.ts";
import { coverageNotice } from "../../domain/services/statement-coverage-view.ts";

/**
 * Extratos do mês: ✓ discreto quando completos; senão, as contas com extrato em falta e o atalho para os
 * importar. Sem dados do servidor (versão antiga) não mostra nada.
 */
export function StatementCoverageNotice({ summary, year, month }: { summary: CoverageSummary | null | undefined; year: number; month: number }) {
  const notice = coverageNotice(summary, { year, month });
  if (!notice) return null;
  if (notice.kind === "complete") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-ink-secondary" role="status">
        <IconCheck size={14} className="text-emerald-600" />
        Extratos completos
      </p>
    );
  }
  return (
    <AlertBanner tone={notice.tone} title={notice.title}>
      <p>
        {notice.tone === "warning"
          ? "Falta o extrato de algumas contas: os valores podem estar abaixo do real."
          : "Os extratos chegam com atraso; os valores deste mês ainda podem mudar."}
      </p>
      <ul className="mt-2 space-y-1">
        {notice.accounts.map((a) => (
          <li key={a.accountId} className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-navy-900">{a.label}</span>
            <span className="text-ink-secondary">{a.missing}</span>
            <Link to={a.importPath} className="text-sm font-medium text-brand-600 underline">
              Importar extrato
            </Link>
          </li>
        ))}
      </ul>
    </AlertBanner>
  );
}
