import type { GetFinanceSettingsPort, UpdateFinanceSettingsPort } from "../../domain/ports/in/finance.ports.ts";
import type { FinanceSettings, FinanceSettingsPort } from "../../domain/ports/out/finance-settings.port.ts";

export class GetFinanceSettingsUseCase implements GetFinanceSettingsPort {
  private readonly settings: FinanceSettingsPort;
  constructor(settings: FinanceSettingsPort) {
    this.settings = settings;
  }
  execute(): Promise<FinanceSettings> {
    return this.settings.get();
  }
}

export class UpdateFinanceSettingsUseCase implements UpdateFinanceSettingsPort {
  private readonly settings: FinanceSettingsPort;
  constructor(settings: FinanceSettingsPort) {
    this.settings = settings;
  }
  execute(patch: Partial<Pick<FinanceSettings, "sendInvoicesToStock" | "autoConfirmWithQr">>): Promise<FinanceSettings> {
    return this.settings.update(patch);
  }
}
