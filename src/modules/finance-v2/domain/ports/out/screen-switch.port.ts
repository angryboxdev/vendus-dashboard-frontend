/** Interruptor do novo ecrã de Faturas por empresa (fase 4, piloto). Guardado no servidor: mudar não pede deploy. */
export interface ScreenSwitchPort {
  isNewScreenEnabled(): Promise<boolean>;
  setNewScreenEnabled(enabled: boolean): Promise<boolean>;
}
