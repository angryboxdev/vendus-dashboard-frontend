import { featureOff } from "./features.service.ts";
import type { TopicKey } from "./settings-topics.service.ts";

/**
 * Opções avançadas das Configurações (2026-11-03, pedido do utilizador: «para
 * restauração é um pouco demais»). O essencial fica sempre visível; o resto tem
 * um interruptor em Funcionalidades e, desligado, desaparece do menu. Desligar
 * só esconde: os valores já definidos continuam a valer (ex.: os limites legais
 * continuam a gerar avisos nas Escalas).
 */
export interface SettingsOption {
  key: string;
  label: string;
  hint: string;
}

export const OPTIONS = {
  legalEntities: { key: "security.options.legal_entities", label: "Várias entidades (NIF)", hint: "Separador Entidades: mais do que uma empresa com NIF próprio." },
  invitations: { key: "security.options.invitations", label: "Convites de adesão", hint: "Separador Convites: o colaborador preenche os próprios dados por um link." },
  customAlerts: { key: "security.options.custom_alerts", label: "Alertas personalizados", hint: "Separador Alertas: regras de alerta à medida." },
  approvalFlows: { key: "security.options.approval_flows", label: "Aprovações em vários níveis", hint: "Fluxos de aprovação de ausências e correções com mais de um aprovador." },
  advancedTimeRules: {
    key: "security.options.advanced_time_rules",
    label: "Regras avançadas de ponto",
    hint: "Arredondamento, bloquear entrada antes da hora, IP permitidos, horas de incidentes, contagem das horas teóricas e jornadas da meia-noite.",
  },
  legalLimits: { key: "security.options.legal_limits", label: "Limites legais", hint: "Limites diário, semanal e anual, período noturno e mínimo de férias (valores a validar)." },
  privacy: { key: "security.options.privacy", label: "Segurança e privacidade", hint: "Retenção de dados, fim de sessão por inatividade e o que os colegas veem." },
  exceptions: { key: "security.options.exceptions", label: "Exceções por centro ou pessoa", hint: "«Perfis e exceções»: regras diferentes para um centro, grupo ou pessoa, e o histórico." },
  audit: { key: "security.options.audit", label: "Registo de auditoria", hint: "Separador Auditoria: quem alterou o quê no RH." },
} satisfies Record<string, SettingsOption>;

export const OPTION_LIST: SettingsOption[] = Object.values(OPTIONS);
export const isOptionKey = (key: string) => key.startsWith("security.options.");

type Features = Record<string, boolean> | undefined;
const off = (f: Features, o: SettingsOption) => featureOff(f, o.key);

/** Parâmetros que pertencem às regras avançadas de ponto (o resto do tema Ponto fica sempre). */
const ADVANCED_TIME_KEYS = new Set(["time_tracking.rounding.minutes", "time_tracking.block_before_start_minutes", "time_tracking.ip_allowlist", "time_tracking.incidents.hours_count"]);

/** Temas de regras escondidos pelas opções desligadas. */
export function topicHidden(topic: TopicKey, f: Features): boolean {
  if (topic === "theoretical") return off(f, OPTIONS.advancedTimeRules);
  if (topic === "legal") return off(f, OPTIONS.legalLimits);
  if (topic === "security") return off(f, OPTIONS.privacy);
  return false;
}

/** Um parâmetro de um tema visível pode ainda estar escondido (ex.: arredondamento no Ponto). */
export function settingHidden(key: string, f: Features): boolean {
  if (ADVANCED_TIME_KEYS.has(key)) return off(f, OPTIONS.advancedTimeRules);
  if (key === "time_tracking.roster.limits_severity") return off(f, OPTIONS.legalLimits);
  return false;
}

export const flowsHidden = (f: Features) => off(f, OPTIONS.approvalFlows);
export const exceptionsHidden = (f: Features) => off(f, OPTIONS.exceptions);
