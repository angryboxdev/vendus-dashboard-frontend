import { AlertBanner } from "../../../../components/ui/index.ts";

/**
 * F6 do Financeiro interligado: o que não carregou de outra área (ou a leitura toda) aparece aqui com a
 * mensagem exata do servidor — a página continua com o resto, em vez de cair ou ficar a carregar.
 */
export function DataWarnings({ warnings, error }: { warnings: string[]; error: string | null }) {
  if (!error && warnings.length === 0) return null;
  return (
    <div className="space-y-2 px-4 pt-3 sm:px-6">
      {error && (
        <AlertBanner tone="danger" title="Não foi possível carregar as faturas">
          {error}
        </AlertBanner>
      )}
      {warnings.map((w) => (
        <AlertBanner key={w} tone="warning" title="Parte da informação não carregou">
          {w}
        </AlertBanner>
      ))}
    </div>
  );
}
