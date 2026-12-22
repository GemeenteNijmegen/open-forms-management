import { EsfTab } from './EsfTabs';
import { EsfFailure } from './EsfViewModel';
import { CSRF_FORM_FIELD } from '../../../shared/security/csrf/CsrfProtection';
import { EsfWachtOpVerwerkingTask } from '../data/EsfWachtOpVerwerkingService';

export interface EsfWachtOpVerwerkingViewInput {
  csrfToken: string;
  tabs?: EsfTab[];
  periodenummer?: string;
  errors?: string[];
  tasks?: EsfWachtOpVerwerkingTask[];
  failure?: EsfFailure;
}

export function buildEsfWachtOpVerwerkingViewModel(input: EsfWachtOpVerwerkingViewInput): Record<string, unknown> {
  const periode = input.periodenummer ?? '';
  const tasks = input.tasks;
  return {
    csrfField: CSRF_FORM_FIELD,
    csrfToken: input.csrfToken,
    tabs: input.tabs ?? [],
    hasTabs: (input.tabs ?? []).length > 1,
    periodenummer: periode,
    errors: input.errors ?? [],
    hasErrors: (input.errors ?? []).length > 0,
    failureMessage: input.failure ? FAILURE_MESSAGES[input.failure] : undefined,
    noneMessage: tasks?.length === 0 ? `Periode ${periode}: geen ESF-taken die wachten op verwerking.` : undefined,
    results: tasks && tasks.length > 0 ? {
      heading: `Periode ${periode}: ${tasks.length} ${tasks.length === 1 ? 'ESF-taak wacht' : 'ESF-taken wachten'} op verwerking`,
      tasks,
    } : undefined,
  };
}

const FAILURE_MESSAGES: Record<EsfFailure, string> = {
  objects: 'Er lijkt een probleem met de Objects API te zijn. De ESF-taken konden niet worden opgehaald.',
  audit: 'Het overzicht is nu niet beschikbaar omdat het opvragen niet kon worden vastgelegd.',
};
