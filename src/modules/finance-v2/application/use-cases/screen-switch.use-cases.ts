import type { GetScreenSwitchPort, SetScreenSwitchPort } from "../../domain/ports/in/finance.ports.ts";
import type { ScreenSwitchPort } from "../../domain/ports/out/screen-switch.port.ts";

/** Na dúvida (falha a ler), mostra-se a página atual: o novo ecrã só abre quando está mesmo ligado. */
export class GetScreenSwitchUseCase implements GetScreenSwitchPort {
  private readonly port: ScreenSwitchPort;
  constructor(port: ScreenSwitchPort) {
    this.port = port;
  }
  async execute(): Promise<boolean> {
    try {
      return await this.port.isNewScreenEnabled();
    } catch {
      return false;
    }
  }
}

export class SetScreenSwitchUseCase implements SetScreenSwitchPort {
  private readonly port: ScreenSwitchPort;
  constructor(port: ScreenSwitchPort) {
    this.port = port;
  }
  execute(enabled: boolean): Promise<boolean> {
    return this.port.setNewScreenEnabled(enabled);
  }
}
