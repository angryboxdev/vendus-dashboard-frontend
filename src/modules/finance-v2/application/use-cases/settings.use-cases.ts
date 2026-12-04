import type { GetFinanceSettingsPort, UpdateFinanceSettingsPort } from "../../domain/ports/in/finance.ports.ts";
import type { FinanceSettings, FinanceSettingsPatch, FinanceSettingsPort } from "../../domain/ports/out/finance-settings.port.ts";
import { applySettingsPatch } from "../../domain/services/settings-rules.ts";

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
  async execute(patch: FinanceSettingsPatch): Promise<FinanceSettings> {
    return this.settings.save(applySettingsPatch(await this.settings.get(), patch));
  }
}
