import { describe, expect, it } from "vitest";
import { areaTabs } from "./screens.registry.ts";
import { exceptionsHidden, flowsHidden, isOptionKey, OPTION_LIST, OPTIONS, settingHidden, topicHidden } from "./settings-options.service.ts";
import { TOPICS } from "./settings-topics.service.ts";

const allOff = Object.fromEntries(OPTION_LIST.map((o) => [o.key, false]));
const allOn = Object.fromEntries(OPTION_LIST.map((o) => [o.key, true]));

describe("Configurações simplificadas — opções avançadas", () => {
  it("desligadas: só ficam os separadores essenciais (Geral, Estrutura, Acessos)", () => {
    expect(areaTabs("settings", allOff).map((s) => s.path)).toEqual(["/hr/novo/configuracoes", "/hr/novo/estrutura", "/hr/novo/acessos"]);
    expect(areaTabs("settings", allOn)).toHaveLength(6);
  });

  it("desligadas: escondem temas, parâmetros avançados, fluxos e exceções", () => {
    expect(TOPICS.filter((t) => !topicHidden(t.key, allOff)).map((t) => t.key)).toEqual(["features", "attendance", "rosters", "notifications"]);
    expect(settingHidden("time_tracking.rounding.minutes", allOff)).toBe(true);
    expect(settingHidden("time_tracking.roster.limits_severity", allOff)).toBe(true);
    expect(settingHidden("time_tracking.tolerance.minutes", allOff)).toBe(false);
    expect(flowsHidden(allOff) && exceptionsHidden(allOff)).toBe(true);
    expect(settingHidden("time_tracking.rounding.minutes", { [OPTIONS.advancedTimeRules.key]: true })).toBe(false);
  });

  it("sem resposta do servidor: tudo visível (como antes)", () => {
    expect(topicHidden("legal", undefined)).toBe(false);
    expect(areaTabs("settings", undefined)).toHaveLength(6);
  });

  it("as chaves das opções nunca aparecem como parâmetros soltos no tema Segurança", () => {
    const security = TOPICS.find((t) => t.key === "security")!;
    expect(OPTION_LIST.every((o) => isOptionKey(o.key) && !security.match(o.key))).toBe(true);
  });
});
