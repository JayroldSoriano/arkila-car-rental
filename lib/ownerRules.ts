import 'server-only';
import { randomBytes } from 'crypto';
import { str } from './api';
import { AppError } from './store';
import type { ContractTemplate, Requirement, RequirementKind } from './types';

const KINDS: RequirementKind[] = ['file', 'text', 'date'];

/** Validates the owner's requirement list from the admin. Unknown or blank items are dropped. */
export function cleanRequirements(input: unknown): Requirement[] {
  if (!Array.isArray(input)) throw new AppError(400, 'Requirements must be a list');
  if (input.length > 20) throw new AppError(400, 'Up to 20 requirements');
  const seen = new Set<string>();
  const out: Requirement[] = [];
  for (const raw of input as Record<string, unknown>[]) {
    const title = str(raw?.title, 80);
    if (!title) continue;
    let id = str(raw.id, 24).replace(/[^\w-]/g, '');
    if (!id || seen.has(id)) id = `rq_${randomBytes(4).toString('hex')}`; // ids are stable so saved documents stay linked
    seen.add(id);
    out.push({
      id,
      title,
      kind: KINDS.includes(raw.kind as RequirementKind) ? (raw.kind as RequirementKind) : 'file',
      help: str(raw.help, 200),
      required: raw.required !== false,
      selfDriveOnly: raw.selfDriveOnly === true,
    });
  }
  return out;
}

export function cleanContract(input: unknown, prev: ContractTemplate | null | undefined): ContractTemplate | null {
  if (input === null) return null;
  const c = (input ?? {}) as Record<string, unknown>;
  const body = typeof c.body === 'string' ? c.body.replace(/\r\n/g, '\n').slice(0, 20000) : prev?.body ?? '';
  const title = str(c.title, 100) || prev?.title || 'Rental Agreement';
  const enabled = c.enabled === true;
  if (enabled && !body.trim()) throw new AppError(400, 'Write the agreement before turning it on');
  const changed = !prev || prev.body !== body || prev.title !== title;
  return {
    enabled,
    title,
    body,
    version: changed ? (prev?.version ?? 0) + 1 : prev.version,
    updatedAt: changed ? new Date().toISOString() : prev.updatedAt,
  };
}
