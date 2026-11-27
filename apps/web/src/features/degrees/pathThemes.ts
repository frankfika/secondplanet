import { Compass, Cpu, Shield, type LucideIcon } from 'lucide-react';

export type PathIconKey = 'cpu' | 'compass' | 'shield';

export interface PathTheme {
  id: 'agent' | 'explorer' | 'security';
  code: string;
  tierLabel: string;
  audience: string;
  outcome: string;
  iconKey: PathIconKey;
  topBarClass: string;
  softBgClass: string;
  borderAccentClass: string;
  pillClass: string;
  nodeClass: string;
  accentTextClass: string;
  cardHoverClass: string;
  ringClass: string;
}

export const PATH_ICON_MAP: Record<PathIconKey, LucideIcon> = {
  cpu: Cpu,
  compass: Compass,
  shield: Shield,
};

const AGENT_THEME: PathTheme = {
  id: 'agent',
  code: 'TRACK · 01 // AGENT',
  tierLabel: '高阶工程实战',
  audience: '有编程基础 · 目标上线真实 AI Agent 与企业级 RAG',
  outcome: '独立交付 ReAct / MCP 编排、混合检索与 vLLM 高并发服务',
  iconKey: 'cpu',
  topBarClass: 'bg-brand-700',
  softBgClass: 'bg-brand-50',
  borderAccentClass: 'border-brand-300',
  pillClass: 'bg-brand-100 text-brand-700',
  nodeClass: 'bg-brand-700 text-ink-fg',
  accentTextClass: 'text-brand-700',
  cardHoverClass: 'hover:border-brand-500',
  ringClass: 'ring-brand-500/30',
};

const EXPLORER_THEME: PathTheme = {
  id: 'explorer',
  code: 'TRACK · 02 // EXPLORER',
  tierLabel: '零基础启蒙',
  audience: '跨界新手 · 零门槛建立 AI、Python 与云计算认知',
  outcome: '理解 AI 核心原理，亲手编写首个 Python 程序并看懂云架构',
  iconKey: 'compass',
  topBarClass: 'bg-info-700',
  softBgClass: 'bg-info-100/70',
  borderAccentClass: 'border-info-500/40',
  pillClass: 'bg-info-100 text-info-700',
  nodeClass: 'bg-info-700 text-ink-fg',
  accentTextClass: 'text-info-700',
  cardHoverClass: 'hover:border-info-500',
  ringClass: 'ring-info-500/30',
};

const SECURITY_THEME: PathTheme = {
  id: 'security',
  code: 'TRACK · 03 // SECURITY',
  tierLabel: '安全防御专项',
  audience: '工程探索者 · 系统掌握加密机制与白帽实战防御',
  outcome: '建立端到端信息安全与漏洞攻防思维，守护系统与隐私边界',
  iconKey: 'shield',
  topBarClass: 'bg-warning-700',
  softBgClass: 'bg-warning-100/70',
  borderAccentClass: 'border-warning-500/40',
  pillClass: 'bg-warning-100 text-warning-700',
  nodeClass: 'bg-warning-700 text-ink-fg',
  accentTextClass: 'text-warning-700',
  cardHoverClass: 'hover:border-warning-500',
  ringClass: 'ring-warning-500/30',
};

const FALLBACK_THEMES: readonly PathTheme[] = [
  AGENT_THEME,
  EXPLORER_THEME,
  SECURITY_THEME,
];

/**
 * Resolve visual blueprint theme, learner persona, and capstone outcome
 * for a Learning Path by title keywords with deterministic fallback by index.
 */
export function getPathTheme(title: string, idx = 0): PathTheme {
  const normalized = title.toLowerCase();
  if (/(安全|卫士|攻防|防御|白帽|security|privacy)/.test(normalized)) {
    return SECURITY_THEME;
  }
  if (/(探索|零基础|启蒙|explorer|入门|未来科技)/.test(normalized)) {
    return EXPLORER_THEME;
  }
  if (/(agent|大模型|全栈|llm|rag|工程)/.test(normalized)) {
    return AGENT_THEME;
  }
  return FALLBACK_THEMES[Math.abs(idx) % FALLBACK_THEMES.length];
}
