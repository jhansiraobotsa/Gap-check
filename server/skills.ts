import fs from 'fs';
import path from 'path';
import { AGENT_CONFIGS, AGENT_ORDER, type AgentId } from './config/models.ts';

export interface LoadedSkill {
  id: AgentId;
  name: string;
  description: string;
  filePath: string;
  rawContent: string;
  body: string;
  agentName: string;
  mode: 'shared' | 'A' | 'B';
  model: string;
  displayModel: string;
  role: string;
}

const skillCache = new Map<AgentId, LoadedSkill>();

function parseFrontMatter(raw: string): {
  name?: string;
  description?: string;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    return { body: normalized.trim() };
  }

  const frontMatter = match[1];
  const body = match[2].trim();
  const meta: Record<string, string> = {};

  for (const line of frontMatter.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    meta[key] = val;
  }

  return {
    name: meta.name,
    description: meta.description,
    body,
  };
}

export function loadAllSkills(): LoadedSkill[] {
  skillCache.clear();
  const rootDir = process.cwd();
  const loaded: LoadedSkill[] = [];

  for (const id of AGENT_ORDER) {
    const config = AGENT_CONFIGS[id];
    const relPath = `skills/${id}/SKILL.md`;
    const fullPath = path.join(rootDir, relPath);

    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing skill file: ${relPath}`);
    }

    const rawContent = fs.readFileSync(fullPath, 'utf-8');
    const parsed = parseFrontMatter(rawContent);

    const skill: LoadedSkill = {
      id,
      name: parsed.name || id,
      description: parsed.description || config.role,
      filePath: relPath,
      rawContent,
      body: parsed.body,
      agentName: config.name,
      mode: config.mode,
      model: config.model,
      displayModel: config.displayModel,
      role: config.role,
    };

    skillCache.set(id, skill);
    loaded.push(skill);
  }

  return loaded;
}

export function getSkill(id: AgentId): LoadedSkill {
  const skill = skillCache.get(id);
  if (!skill) {
    loadAllSkills();
  }
  const resolved = skillCache.get(id);
  if (!resolved) {
    throw new Error(`Skill not found for agent: ${id}`);
  }
  return resolved;
}

export function listSkills(): LoadedSkill[] {
  if (skillCache.size === 0) {
    return loadAllSkills();
  }
  return AGENT_ORDER.map((id) => skillCache.get(id)!).filter(Boolean);
}
