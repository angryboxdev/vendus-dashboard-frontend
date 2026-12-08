import type { DeliveryPlatformKey, DreParameters, ResolvedDreParameters } from "../../entities/dre.ts";

export interface GetDreParametersPort {
  execute(year: number, month: number): Promise<ResolvedDreParameters>;
}

export interface SaveDreParametersPort {
  execute(year: number, month: number, parameters: DreParameters): Promise<ResolvedDreParameters>;
}

/** Ads e mercadoria oferecida do mês por plataforma (cêntimos, sem IVA) — `PUT /api/reports/dre/plataformas-extras`. */
export interface DeliveryExtras {
  marketingNetCents: Record<DeliveryPlatformKey, number>;
  offeredNetCents: Record<DeliveryPlatformKey, number>;
}

export interface SaveDreDeliveryExtrasPort {
  execute(year: number, month: number, extras: DeliveryExtras): Promise<ResolvedDreParameters>;
}
