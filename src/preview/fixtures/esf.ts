import { EsfTask } from '../../app/esf/data/EsfSearchService';
import { EsfWachtOpVerwerkingTask } from '../../app/esf/data/EsfWachtOpVerwerkingService';
import { buildEsfTabs } from '../../app/esf/ui/EsfTabs';
import { buildEsfViewModel, EsfViewInput } from '../../app/esf/ui/EsfViewModel';
import { buildEsfWachtOpVerwerkingViewModel, EsfWachtOpVerwerkingViewInput } from '../../app/esf/ui/EsfWachtOpVerwerkingViewModel';
import { PermissionEvaluator } from '../../shared/authorization/PermissionEvaluator';
import { Feature } from '../../shared/navigation/Feature';

const esfFeature: Feature = { id: 'esf-view', label: 'ESF-controle', route: '/esf', resource: 'esf', action: 'view' };
// A beheerder with both ESF rights sees both tabs.
const bothRights = new PermissionEvaluator([{ resource: 'esf', actions: ['view', 'wachtopverwerking'] }]);
const page = { title: 'ESF-controle', features: [esfFeature], currentPath: '/esf', actorEmail: 'medewerker@nijmegen.nl' };
const values = { periodenummer: '202610', zoeksoort: 'clientnummer', zoekwaarde: '100000001' };

function fixture(input: Omit<EsfViewInput, 'csrfToken'>) {
  return { page, data: buildEsfViewModel({ ...input, csrfToken: 'preview-csrf-token', tabs: buildEsfTabs('zoeken', bothRights) }) };
}

function task(dossiernummer: string, statuses: string[]): EsfTask {
  return {
    objectUuid: '00000000-0000-4000-8000-000000000042',
    periodenummer: '202610',
    clientnummer: '100000001',
    dossiernummer,
    records: statuses.map((status, i) => ({ index: i + 1, status, registrationAt: `2026-10-${String(2 + i * 3).padStart(2, '0')}` })),
  };
}

export const esfSearchForm = fixture({});
export const esfOneTask = fixture({ values, result: { outcome: 'FOUND', tasks: [task('90000001', ['open', 'open', 'afgerond', 'verwerkt'])] } });
export const esfNotFound = fixture({ values, result: { outcome: 'NOT_FOUND' } });
export const esfInvalidInput = fixture({
  values: { periodenummer: '202613', zoeksoort: 'clientnummer', zoekwaarde: '' },
  errors: ['Vul de periode in als JJJJMM, bijvoorbeeld 202610.', 'Vul een nummer in van maximaal 30 tekens, zonder dubbele underscore.'],
});
export const esfUnavailable = fixture({ values, failure: 'objects' });

function wachtOpVerwerkingFixture(input: Omit<EsfWachtOpVerwerkingViewInput, 'csrfToken'>) {
  return { page, data: buildEsfWachtOpVerwerkingViewModel({ ...input, csrfToken: 'preview-csrf-token', tabs: buildEsfTabs('wacht-op-verwerking', bothRights) }) };
}

function wachtOpVerwerkingTask(n: number, afgerondOp: string): EsfWachtOpVerwerkingTask {
  return {
    objectUuid: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
    afgerondOp,
    ofNummer: `OF-TEST${String(n).padStart(2, '0')}`,
    dossiernummer: `9000000${n}`,
  };
}

export const esfWachtOpVerwerkingForm = wachtOpVerwerkingFixture({});
export const esfWachtOpVerwerkingList = wachtOpVerwerkingFixture({
  periodenummer: '202701',
  tasks: [wachtOpVerwerkingTask(1, '2026-12-18'), wachtOpVerwerkingTask(2, '2026-12-21'), wachtOpVerwerkingTask(3, '2026-12-22')],
});
export const esfWachtOpVerwerkingNone = wachtOpVerwerkingFixture({ periodenummer: '202701', tasks: [] });
