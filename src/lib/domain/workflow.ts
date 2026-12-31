import type { stato_workflow } from '@prisma/client';

/**
 * State machine rigorosa Sez. 6 (F2):
 * da_prendere_in_carico -> in_traduzione -> in_revisione -> consegnato
 * oppure -> annullato da qualsiasi stato non terminale.
 */
export const ALLOWED_WORKFLOW_TRANSITIONS: Record<stato_workflow, stato_workflow[]> = {
  da_prendere_in_carico: ['in_traduzione', 'annullato'],
  in_traduzione: ['in_revisione', 'annullato'],
  in_revisione: ['consegnato', 'annullato'],
  consegnato: [],
  annullato: [],
};

export function isTerminalWorkflowState(status: stato_workflow): boolean {
  return status === 'consegnato' || status === 'annullato';
}

export function canTransitionWorkflow(from: stato_workflow, to: stato_workflow): boolean {
  if (isTerminalWorkflowState(from)) return false;
  return ALLOWED_WORKFLOW_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canClientEditNotes(status: stato_workflow): boolean {
  return status === 'da_prendere_in_carico';
}

export const WORKFLOW_LABELS: Record<stato_workflow, string> = {
  da_prendere_in_carico: 'Da prendere in carico',
  in_traduzione: 'In traduzione',
  in_revisione: 'In revisione',
  consegnato: 'Consegnato',
  annullato: 'Annullato',
};
