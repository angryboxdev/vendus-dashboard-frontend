import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { Button, Skeleton } from "../../../../components/ui/index.ts";
import { isAppearance, useAppearance } from "../../../../lib/appearance.ts";
import { buildLiveFinanceV2Module, buildScreenSwitch, FinanceV2Provider, type FinanceV2Module } from "../../finance-v2.module.tsx";
import { useOptionalAuth } from "../../../../contexts/AuthContext.tsx";
import logo from "./assets/mezza-logo.png";
import "./finance-v2-themes.css";
import { InvoiceSheetPage } from "./InvoiceSheetPage.tsx";
import { InvoicesPage } from "./InvoicesPage.tsx";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { LIVE_PATHS } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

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
export function InvoicesScreenGate({ legacy }: { legacy: ReactNode }) {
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

  const change = async (next: boolean) => setEnabled(keep.rememberSwitch(await screenSwitch.set.execute(next)));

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
      <Route element={<LiveLayout keep={keep} onDisable={() => void change(false)} />}>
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
function LiveLayout({ keep, onDisable }: { keep: Kept; onDisable: () => void }) {
  // Guardado enquanto a app estiver aberta: voltar a Faturas mostra logo o que já havia e atualiza por
  // trás (antes, cada entrada lia tudo de novo, com o esqueleto à vista).
  const [mod] = useState(() => keep.module());
  useEffect(() => {
    if (mod.reused) mod.value.revalidate?.();
  }, [mod]);
  return (
    <FinanceV2Provider module={mod.value}>
      <PeriodProvider>
        <LiveFrame onDisable={onDisable} />
      </PeriodProvider>
    </FinanceV2Provider>
  );
}

function LiveFrame({ onDisable }: { onDisable: () => void }) {
  const { documents } = useFinanceData();
  const [theme] = useAppearance();
  return (
    <div data-fv2-theme={isAppearance(theme) ? theme : undefined} className="fv2-backdrop flex min-h-full flex-col">
      <div className="fv2-bar flex flex-wrap items-center gap-3 border-b px-4 py-2 sm:px-6">
        <img src={logo} alt="Mezza" className="fv2-logo h-7 w-auto" />
        <p className="min-w-0 flex-1 text-xs text-ink-secondary">
          <span className="font-semibold text-navy-900">Novo ecrã de Faturas</span> · piloto. Os dados são os mesmos da página anterior.
        </p>
        <Link to={LIVE_PATHS.previous!} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Página anterior</Link>
        <Button size="sm" variant="tertiary" onClick={onDisable}>Desligar o novo ecrã</Button>
      </div>
      <div className="flex-1">
        <Outlet />
      </div>
      <ReadingBar documents={documents} />
    </div>
  );
}
