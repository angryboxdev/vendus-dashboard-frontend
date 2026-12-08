import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertBanner, Button, Drawer, FIELD, LABEL, SECTION_TITLE, Skeleton } from "../../../../components/ui/index.ts";
import { useOptionalAuth } from "../../../../contexts/AuthContext";
import { hasLevel } from "../../../access/domain/services/access-ui.service.ts";
import { parseEuroToCents } from "../../../bank-statements/domain/services/recurring-rules-overview.ts";
import { useCashFlowModule } from "../../cash-flow.module.tsx";
import type { DeliveryPlatformKey, DreReport } from "../../domain/entities/dre.ts";
import type { DeliveryExtras } from "../../domain/ports/in/dre-parameters.port.ts";
import { monthName } from "../../domain/services/cash-flow-view.ts";
import {
  DELIVERY_PLATFORM_KEYS,
  deliveryExtrasStatus,
  fromDeliveryExtrasForm,
  platformLabel,
  toDeliveryExtrasForm,
  type DeliveryExtrasForm,
} from "../../domain/services/dre-view.ts";
import { euros } from "./cash-flow-format.ts";

/** Pode gravar: Admin ou «Mapa» com gestão. */
function useCanManage(): boolean {
  const access = useOptionalAuth()?.user?.access;
  return !!access && !access.portalOnly && (access.isAdmin || hasLevel(access.permissions, "dre.statement", "MANAGE"));
}

/**
 * «Ads e oferecidas» do mês: o que a AirMenu não dá, lançado à mão no fim do mês por plataforma — ads
 * (marketing, sem IVA) e mercadoria oferecida nas promoções (a preço de venda, sem IVA). Só nas
 * plataformas sem extrato importado (com extrato, os valores reais vêm dele). Gravar recalcula o Mapa.
 */
export function DeliveryExtrasDrawer({
  year,
  month,
  open,
  onClose,
  costs,
}: {
  year: number;
  month: number;
  open: boolean;
  onClose: () => void;
  costs: DreReport | null;
}) {
  const { getDreParameters, saveDeliveryExtras } = useCashFlowModule();
  const qc = useQueryClient();
  const canManage = useCanManage();
  const status = deliveryExtrasStatus(costs);
  const manual = new Set<DeliveryPlatformKey>(status?.manualPlatforms ?? DELIVERY_PLATFORM_KEYS);
  const sales = new Map((costs?.revenue.byPlatform ?? []).map((p) => [p.platform, p]));
  const query = useQuery({
    queryKey: ["dre-parameters", year, month],
    queryFn: () => getDreParameters.execute(year, month),
    enabled: open,
    retry: false,
  });
  const [edited, setForm] = useState<DeliveryExtrasForm | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const form = edited ?? (query.data ? toDeliveryExtrasForm(query.data) : null);

  const close = () => {
    setForm(null);
    setInvalid([]);
    onClose();
  };

  const save = useMutation({
    mutationFn: (extras: DeliveryExtras) => saveDeliveryExtras.execute(year, month, extras),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dre-parameters", year, month] });
      void qc.invalidateQueries({ queryKey: ["dre", year, month] });
      close();
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const parsed = fromDeliveryExtrasForm(form, parseEuroToCents);
    if (!parsed.ok) {
      setInvalid(parsed.invalid);
      return;
    }
    setInvalid([]);
    save.mutate(parsed.value);
  };

  const field = (kind: "marketing" | "offered", k: DeliveryPlatformKey, label: string) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input
        className={`${FIELD} ${invalid.includes(`${kind}.${k}`) ? "border-rose-500" : ""}`}
        inputMode="decimal"
        value={form![kind][k]}
        onChange={(e) => setForm({ ...form!, [kind]: { ...form![kind], [k]: e.target.value } })}
        aria-invalid={invalid.includes(`${kind}.${k}`)}
      />
    </label>
  );

  const coverage = status?.coverage ?? null;

  return (
    <Drawer
      open={open}
      onClose={close}
      as="form"
      onSubmit={submit}
      title="Ads e mercadoria oferecida"
      description={`${monthName(month)} ${year} · vendas do delivery no Mapa`}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={close}>Cancelar</Button>
          {canManage && (
            <Button type="submit" variant="primary" loading={save.isPending} disabled={!form}>
              Gravar
            </Button>
          )}
        </div>
      }
    >
      {query.error ? (
        <AlertBanner tone="danger" title="Não foi possível carregar os valores do mês">
          {query.error instanceof Error ? query.error.message : "Erro ao carregar"}
        </AlertBanner>
      ) : !form ? (
        <Skeleton className="h-96" />
      ) : (
        <fieldset disabled={!canManage} className="space-y-6">
          <p className="text-sm text-ink-secondary">
            As vendas vêm da Análise de Vendas (AirMenu). Lance aqui, no fim do mês, o que a AirMenu não dá. Valores em euros, sem IVA.
          </p>
          {coverage && coverage.missingDays > 0 && (
            <AlertBanner tone="warning" title={`Faltam ${coverage.missingDays} ${coverage.missingDays === 1 ? "dia" : "dias"} na Análise de Vendas`}>
              O Mapa só conta os dias já guardados ({coverage.storedDays} de {coverage.closedDays}).{" "}
              <Link to="/analise-vendas" className="font-medium text-brand-600 underline">
                Buscar na Análise de Vendas
              </Link>
            </AlertBanner>
          )}
          {save.error && (
            <AlertBanner tone="danger" title="Não foi possível gravar">
              {save.error instanceof Error ? save.error.message : "Erro ao gravar"}
            </AlertBanner>
          )}
          {invalid.length > 0 && (
            <AlertBanner tone="warning" title="Há valores inválidos">
              Use euros com até duas casas decimais (ex.: 120,50). Vazio conta como zero.
            </AlertBanner>
          )}

          {DELIVERY_PLATFORM_KEYS.map((k) => {
            const p = sales.get(k);
            return (
              <section key={k} className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className={SECTION_TITLE}>{platformLabel(k)}</h3>
                  {p && p.source !== "statements" && <span className="text-xs tabular-nums text-ink-secondary">Faturado {euros(p.grossCents)} com IVA</span>}
                </div>
                {manual.has(k) ? (
                  <div className="grid grid-cols-2 gap-3">
                    {field("marketing", k, "Ads (marketing)")}
                    {field("offered", k, "Mercadoria oferecida")}
                  </div>
                ) : (
                  <p className="text-sm text-ink-secondary">Com extrato importado neste mês: ads e promoções vêm do extrato (os valores manuais não contam).</p>
                )}
              </section>
            );
          })}

          <div className="space-y-1 text-xs text-ink-secondary">
            <p>
              <span className="font-medium text-ink">Ads</span> — anúncios pagos na plataforma (descontados na liquidação). Entram como custo da plataforma.
            </p>
            <p>
              <span className="font-medium text-ink">Mercadoria oferecida</span> — o preço de venda do que se ofereceu nas promoções (ex.: a pizza doce grátis
              na compra de uma salgada). Essa pizza não foi faturada e os ingredientes já estão nas compras, por isso não muda o lucro: aparece na venda a preço
              de tabela e sai logo como promoção, para se ver quanto se deu.
            </p>
          </div>
        </fieldset>
      )}
    </Drawer>
  );
}
