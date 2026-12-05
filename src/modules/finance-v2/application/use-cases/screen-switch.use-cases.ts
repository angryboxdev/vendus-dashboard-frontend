import type { GetScreenSwitchPort, SetScreenSwitchPort } from "../../domain/ports/in/finance.ports.ts";
import type { ScreenSwitchPort } from "../../domain/ports/out/screen-switch.port.ts";

/**
 * Na dúvida, mostra-se a página atual: o novo ecrã só abre quando está mesmo ligado. Antes de desistir,
 * tenta 3 vezes (o servidor pode estar a reiniciar). `unreachable` = não se conseguiu saber.
 */
export class GetScreenSwitchUseCase implements GetScreenSwitchPort {
  private readonly port: ScreenSwitchPort;
  private readonly wait: (ms: number) => Promise<void>;
  constructor(port: ScreenSwitchPort, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.port = port;
    this.wait = wait;
  }
  async execute(): Promise<boolean> {
    return (await this.check()).enabled;
  }
  async check(): Promise<{ enabled: boolean; unreachable: boolean }> {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        return { enabled: await this.port.isNewScreenEnabled(), unreachable: false };
      } catch {
        if (attempt < 3) await this.wait(1500 * attempt);
      }
    }
    return { enabled: false, unreachable: true };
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
