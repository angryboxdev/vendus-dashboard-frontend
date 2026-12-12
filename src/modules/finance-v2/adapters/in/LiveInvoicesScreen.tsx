import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { Button, Skeleton } from "../../../../components/ui/index.ts";
import { isAppearance, useAppearance } from "../../../../lib/appearance.ts";
import { buildLiveFinanceV2Module, buildScreenSwitch, FinanceV2Provider, type FinanceV2Module } from "../../finance-v2.module.tsx";
import { useOptionalAuth } from "../../../../contexts/AuthContext.tsx";
import "./finance-v2-themes.css";
import { InvoiceSheetPage } from "./InvoiceSheetPage.tsx";
import { InvoicesPage } from "./InvoicesPage.tsx";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { RecurrencesPage } from "./RecurrencesPage.tsx";
import { LIVE_PATHS } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";
import { DataWarnings } from "./DataWarnings.tsx";

/**
 * O que fica guardado em memória entre entradas em Faturas, por utilizador e empresa (2026-12-06,
 * «fluido»): o módulo (com as faturas já lidas) e o interruptor. Só na memória do separador — nada
 * no disco; recarregar a página, sair ou mudar de utilizador/empresa começa do zero. Sem sessão (ex.:
 * testes) não se guarda nada.
 */
class Kept {
  private mod: FinanceV2Module | null = null;
  /** O interruptor da última vez que o servidor respondeu nesta sessão. */
  enabled: boolean | null = null;
  rememberSwitch(value: boolean): boolean {
    this.enabled = value;
    return value;
  }
  /** O módulo guardado (e se já existia — então volta a ler em segundo plano). */
  module(): { value: FinanceV2Module; reused: boolean } {
    const reused = this.mod !== null;
    this.mod ??= buildLiveFinanceV2Module();
    return { value: this.mod, reused };
  }
}
let kept: { key: string; value: Kept } | null = null;
function keptFor(key: string | null, local: Kept): Kept {
  if (key === null) return local;
  if (kept?.key !== key) kept = { key, value: new Kept() };
  return kept.value;
}

/**
 * Faturas em /financial/invoices (fase 4, piloto): o interruptor da empresa decide se abre o novo ecrã
 * ou a página atual. A página atual fica SEMPRE em /financial/invoices/anterior. Voltar atrás = desligar
 * (sem deploy). Na dúvida (falha a ler o interruptor), mostra-se a página atual.
 */
/** O interruptor do novo ecrã (o mesmo para Faturas e Recorrências) e o que fica guardado na sessão. */
function useNewScreenSwitch() {
  const auth = useOptionalAuth();
  const [local] = useState(() => new Kept());
  const keep = keptFor(auth?.user ? `${auth.user.id}|${auth.user.organizationId ?? ""}` : null, local);
  const [screenSwitch] = useState(() => buildScreenSwitch());
  // Já se sabe desta sessão: abre logo e confirma em segundo plano.
  const [enabled, setEnabled] = useState<boolean | null>(keep.enabled);
  const [unreachable, setUnreachable] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    void screenSwitch.get.check().then((r) => {
      if (!alive) return;
      // Sem resposta mas já se sabia que estava ligado nesta sessão: continua no novo ecrã.
      setEnabled(r.unreachable ? keep.enabled === true : keep.rememberSwitch(r.enabled));
      setUnreachable(r.unreachable);
    });
    return () => {
      alive = false;
    };
  }, [screenSwitch, round, keep]);
  const retry = () => {
    setEnabled(null);
    setRound((n) => n + 1);
  };
  return { keep, enabled, unreachable, retry };
}

export function InvoicesScreenGate({ legacy }: { legacy: ReactNode }) {
  const { keep, enabled, unreachable, retry } = useNewScreenSwitch();

  if (enabled === null) return <div className="p-6"><Skeleton className="h-64 w-full" /></div>;

  // Desligado: a página atual, sem nada de novo. Ligar é por empresa (piloto), fora do ecrã — ver README.
  if (!enabled) {
    // Não se conseguiu saber (servidor sem resposta): a página atual, mas a dizer porquê.
    const shown = unreachable ? (
      <>
        <div className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:mx-6">
          <span className="min-w-0 flex-1">O servidor não respondeu — está a ver a página anterior de Faturas.</span>
          <Button size="sm" variant="secondary" onClick={retry}>Tentar de novo</Button>
        </div>
        {legacy}
      </>
    ) : legacy;
    return (
      <Routes>
        <Route index element={shown} />
        <Route path="anterior" element={shown} />
        <Route path="*" element={<Navigate to={LIVE_PATHS.invoices} replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route
        path="anterior"
        element={
          <>
            <SwitchBanner text="Está na página anterior de Faturas." action="Voltar ao novo ecrã" to={LIVE_PATHS.invoices} />
            {legacy}
          </>
        }
      />
      <Route element={<LiveLayout keep={keep} />}>
        <Route index element={<InvoicesPage />} />
        <Route path="rever/:id" element={<ReviewPage />} />
        <Route path=":id" element={<InvoiceSheetPage />} />
      </Route>
    </Routes>
  );
}

function SwitchBanner({ text, action, to }: { text: string; action: string; to: string }) {
  const navigate = useNavigate();
  return (
    <div className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-100 bg-brand-50 px-4 py-2.5 text-sm text-navy-900 sm:mx-6">
      <span className="min-w-0 flex-1">{text}</span>
      <Button size="sm" variant="secondary" onClick={() => navigate(to)}>{action}</Button>
    </div>
  );
}

/** Moldura do ecrã a sério: o módulo «live», o período, a barra de leitura e o tema (sem a barra do protótipo). */
function LiveLayout({ keep, children }: { keep: Kept; children?: ReactNode }) {
  // Guardado enquanto a app estiver aberta: voltar a Faturas mostra logo o que já havia e atualiza por
  // trás (antes, cada entrada lia tudo de novo, com o esqueleto à vista).
  const [mod] = useState(() => keep.module());
  useEffect(() => {
    if (mod.reused) mod.value.revalidate?.();
  }, [mod]);
  return (
    <FinanceV2Provider module={mod.value}>
      <PeriodProvider>
        <LiveFrame>{children}</LiveFrame>
      </PeriodProvider>
    </FinanceV2Provider>
  );
}

/**
 * Sem a faixa do piloto (2026-12-06: «a nova página será a única»). O interruptor por empresa continua
 * no servidor (as empresas ainda desligadas veem a página anterior); desligar é pelo script do backend.
 */
function LiveFrame({ children }: { children?: ReactNode }) {
  const { documents, warnings, error } = useFinanceData();
  const [theme] = useAppearance();
  return (
    <div data-fv2-theme={isAppearance(theme) ? theme : undefined} className="fv2-backdrop flex min-h-full flex-col">
      <DataWarnings warnings={warnings} error={error} />
      <div className="flex-1">
        {children ?? <Outlet />}
      </div>
      <ReadingBar documents={documents} />
    </div>
  );
}

/**
 * Recorrências em /financial/recurrences (fase 1 do novo desenho, 2026-12-06): o mesmo interruptor da
 * empresa que as Faturas. Desligado (ou sem resposta) → a página atual. Só a entrada muda: o histórico, o
 * mês antigo e o detalhe continuam nas rotas de sempre. Criar/editar já são do novo desenho (fase 2).
 */
export function RecurrencesScreenGate({ legacy }: { legacy: ReactNode }) {
  const { keep, enabled } = useNewScreenSwitch();
  if (enabled === null) return <div className="p-6"><Skeleton className="h-64 w-full" /></div>;
  if (!enabled) return <>{legacy}</>;
  return (
    <LiveLayout keep={keep}>
      <RecurrencesPage />
    </LiveLayout>
  );
}

/**
 * Outras páginas no novo desenho com o MESMO interruptor por empresa (2026-12-06: Conciliação bancária,
 * só a Angry Box primeiro). Ligado → `children` na moldura do novo desenho (fundo e tema); desligado, sem
 * resposta, ou `?anterior=1` no endereço → `legacy` (a página atual, sempre ao alcance).
 */
export function NewScreenOr({ legacy, children }: { legacy: ReactNode; children: ReactNode }) {
  const { enabled } = useNewScreenSwitch();
  const [theme] = useAppearance();
  const forceLegacy = new URLSearchParams(window.location.search).get("anterior") === "1";
  if (forceLegacy) return <>{legacy}</>;
  if (enabled === null) return <div className="p-6"><Skeleton className="h-64 w-full" /></div>;
  if (!enabled) return <>{legacy}</>;
  return (
    <div data-fv2-theme={isAppearance(theme) ? theme : undefined} className="fv2-backdrop min-h-full">
      {children}
    </div>
  );
}
