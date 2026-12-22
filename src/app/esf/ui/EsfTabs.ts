import { PermissionEvaluator } from '../../../shared/authorization/PermissionEvaluator';

export const ESF_VIEW_CHECK = { resource: 'esf', action: 'view' } as const;
export const ESF_WACHT_OP_VERWERKING_CHECK = { resource: 'esf', action: 'wachtopverwerking' } as const;

export type EsfTabId = 'zoeken' | 'wacht-op-verwerking';

const TAB_DEFINITIONS = [
  { id: 'zoeken', label: 'Zoeken', href: '/esf', check: ESF_VIEW_CHECK },
  { id: 'wacht-op-verwerking', label: 'Wacht op verwerking', href: '/esf/wacht-op-verwerking', check: ESF_WACHT_OP_VERWERKING_CHECK },
] as const;

export interface EsfTab {
  label: string;
  href: string;
  active: boolean;
}

/** Only the tabs the medewerker has a right for. Each page handler checks its own right first; this only decides what is shown. */
export function buildEsfTabs(activeTab: EsfTabId, evaluator: PermissionEvaluator): EsfTab[] {
  return TAB_DEFINITIONS
    .filter((tab) => evaluator.evaluate(tab.check) === 'ALLOW')
    .map((tab) => ({ label: tab.label, href: tab.href, active: tab.id === activeTab }));
}

/** The sidenav marks the ESF entry as current only when currentPath equals its route, which is the first tab the medewerker may see. */
export function esfNavigationPath(evaluator: PermissionEvaluator): string {
  return evaluator.evaluate(ESF_VIEW_CHECK) === 'ALLOW' ? '/esf' : '/esf/wacht-op-verwerking';
}
