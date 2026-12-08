import type { CashFlowToClassify } from "../../domain/entities/cash-flow.ts";
import type { ConfirmPassThroughPort, GetCashFlowToClassifyPort } from "../../domain/ports/in/cash-flow-to-classify.port.ts";
import type { CashFlowApiPort } from "../../domain/ports/out/cash-flow-api.port.ts";

export class GetCashFlowToClassifyUseCase implements GetCashFlowToClassifyPort {
  private readonly api: CashFlowApiPort;

  constructor(api: CashFlowApiPort) {
    this.api = api;
  }

  execute(year: number, month: number): Promise<CashFlowToClassify | null> {
    return this.api.getToClassify(year, month);
  }
}

export class ConfirmPassThroughUseCase implements ConfirmPassThroughPort {
  private readonly api: CashFlowApiPort;

  constructor(api: CashFlowApiPort) {
    this.api = api;
  }

  execute(year: number, month: number, creditId: string, debitId: string): Promise<void> {
    return this.api.confirmPassThrough(year, month, creditId, debitId);
  }
}
