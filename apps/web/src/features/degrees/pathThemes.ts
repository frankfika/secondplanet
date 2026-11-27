import { Compass, Cpu, Shield, type LucideIcon } from 'lucide-react';

export type PathIconKey = 'cpu' | 'compass' | 'shield';

export interface PathTheme {
  id: 'agent' | 'explorer' | 'security';
  code: string;
  tierLabel: string;
  audience: string;
  outcome: string;
  iconKey: PathIconKey;
  iconBoxClass: string;
  pillClass: string;
  nodeClass: string;
  accentTextClass: string;
  cardHoverClass: string;
  ringClass: string;
  borderAccentClass: string;
}

export const PATH_ICON_MAP: Record<PathIconKey, LucideIcon> = {
  cpu: Cpu,
  compass: Compass,
  shield: Shield,
};

const AGENT_THEME: PathTheme = {
  id: 'agent',
  code: '路线 01',
  tierLabel: '高阶工程实战',
  audience: '有编程基础 · 目标上线真实 AI Agent 与企业级 RAG',
  outcome: '独立交付 ReAct / MCP 编排、混合检索与 vLLM 高并发服务',
  iconKey: 'cpu',
  iconBoxClass: 'bg-brand-50 text-brand-700 border border-brand-300/60',
  pillClass: 'bg-brand-50 text-brand-700',
  nodeClass: 'bg-neutral-900 text-neutral-0',
  accentTextClass: 'text-brand-700',
  cardHoverClass: 'hover:border-neutral-300',
  ringClass: 'ring-brand-500/20',
  borderAccentClass: 'border-brand-300',
};

const EXPLORER_THEME: PathTheme = {
  id: 'explorer',
  code: '路线 02',
  tierLabel: '零基础启蒙',
  audience: '跨界新手 · 零门槛建立 AI、Python 与云计算认知',
  outcome: '理解 AI 核心原理，亲手编写首个 Python 程序并看懂云架构',
  iconKey: 'compass',
  iconBoxClass: 'bg-neutral-100 text-neutral-700 border border-neutral-200',
  pillClass: 'bg-neutral-100 text-neutral-700',
  nodeClass: 'bg-neutral-900 text-neutral-0',
  accentTextClass: 'text-brand-700',
  cardHoverClass: 'hover:border-neutral-300',
  ringClass: 'ring-brand-500/20',
  borderAccentClass: 'border-brand-300',
};

const SECURITY_THEME: PathTheme = {
  id: 'security',
  code: '路线 03',
  tierLabel: '安全防御专项',
  audience: '工程探索者 · 系统掌握加密机制与白帽实战防御',
  outcome: '建立端到端信息安全与漏洞攻防思维，守护系统与隐私边界',
  iconKey: 'shield',
  iconBoxClass: 'bg-neutral-100 text-neutral-700 border border-neutral-200',
  pillClass: 'bg-neutral-100 text-neutral-700',
  nodeClass: 'bg-neutral-900 text-neutral-0',
  accentTextClass: 'text-brand-700',
  cardHoverClass: 'hover:border-neutral-300',
  ringClass: 'ring-brand-500/20',
  borderAccentClass: 'border-brand-300',
};

const FALLBACK_THEMES: readonly PathTheme[] = [
  AGENT_THEME,
  EXPLORER_THEME,
  SECURITY_THEME,
];

/**
 * Resolve visual theme, learner persona, and capstone outcome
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
