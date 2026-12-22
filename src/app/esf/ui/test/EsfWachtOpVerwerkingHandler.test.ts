import { logger } from '../../../../observability/Logger';
import { FakeAuditTrail } from '../../../../shared/audit/tests/FakeAuditTrail';
import { AuthorizationService } from '../../../../shared/authorization/AuthorizationService';
import { FakePermissionRepository } from '../../../../shared/authorization/tests/FakePermissionRepository';
import { HttpClientError } from '../../../../shared/clients/http/HttpClientError';
import { EsfWachtOpVerwerkingService, EsfWachtOpVerwerkingTask } from '../../data/EsfWachtOpVerwerkingService';
import { EsfWachtOpVerwerkingHandler } from '../EsfWachtOpVerwerkingHandler';

const identity = { principalId: 'employee-1', email: 'medewerker@nijmegen.nl' };
const CSRF = 'test-csrf-token';
const COOKIE = `__Host-csrf=${CSRF}`;
const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const TASKS: EsfWachtOpVerwerkingTask[] = [
  { objectUuid: UUID_1, afgerondOp: '2026-12-19', ofNummer: 'OF-TEST01', dossiernummer: '90000001' },
  { objectUuid: UUID_2, afgerondOp: '2026-12-20', ofNummer: 'OF-TEST02', dossiernummer: '90000002' },
];

function body(fields: Record<string, string> = {}): string {
  return new URLSearchParams({ csrfToken: CSRF, periodenummer: '202701', ...fields }).toString();
}

function setup(list: () => Promise<EsfWachtOpVerwerkingTask[]>, grants = [{ resource: 'esf', actions: ['wachtopverwerking'] }]) {
  const auditTrail = new FakeAuditTrail();
  const repository = new FakePermissionRepository();
  repository.seedGrants(identity.email, grants);
  const listMock = jest.fn(list);
  const handler = new EsfWachtOpVerwerkingHandler(
    new AuthorizationService(repository, auditTrail), auditTrail, async () => ({ list: listMock }) as unknown as EsfWachtOpVerwerkingService,
  );
  return { handler, listMock, auditTrail };
}

describe('EsfWachtOpVerwerkingHandler', () => {
  let logs: unknown[];

  beforeEach(() => {
    logs = [];
    for (const level of ['debug', 'info', 'warn', 'error'] as const) {
      jest.spyOn(logger, level).mockImplementation((...args: unknown[]) => { logs.push(args); });
    }
  });

  it('shows the period form and the explanation with esf:wachtopverwerking, without tabs when it is the only ESF right', async () => {
    const { handler } = setup(async () => TASKS);

    const response = await handler.handlePage(identity);

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('action="/esf/wacht-op-verwerking"');
    expect(response.body).toContain('De lijst toont geen persoonsgegevens.');
    expect(response.body).not.toContain('esf-tabs');
  });

  it('shows both tabs with both ESF rights', async () => {
    const { handler } = setup(async () => TASKS, [{ resource: 'esf', actions: ['view', 'wachtopverwerking'] }]);

    const response = await handler.handlePage(identity);

    expect(response.body).toContain('href="/esf">Zoeken</a>');
    expect(response.body).toContain('href="/esf/wacht-op-verwerking" aria-current="page">Wacht op verwerking</a>');
  });

  it('shows the tasks with no-store, audits the shown tasks with their OF-nummers and keeps numbers out of logs', async () => {
    const { handler, auditTrail } = setup(async () => TASKS);

    const response = await handler.handleList(identity, COOKIE, body(), false);

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Cache-Control']).toBe('private, no-store');
    expect(response.body).toContain('Periode 202701: 2 ESF-taken wachten op verwerking');
    expect(response.body).toContain('<td>OF-TEST02</td>');
    expect(auditTrail.events.map((event) => [event.eventType, event.outcome])).toEqual([
      ['ESF_WACHT_OP_VERWERKING_STARTED', 'SUCCESS'], ['ESF_WACHT_OP_VERWERKING_FINISHED', 'SUCCESS'],
    ]);
    expect(auditTrail.events[1].metadata).toEqual({
      periodenummer: '202701', taskCount: 2, objectUuids: `${UUID_1},${UUID_2}`, ofNummers: 'OF-TEST01,OF-TEST02',
    });
    expect(JSON.stringify(auditTrail.events)).not.toContain('90000002');
    for (const nummer of ['90000002', 'OF-TEST01']) {
      expect(JSON.stringify(logs)).not.toContain(nummer);
    }
  });

  it('says so when no task is waiting', async () => {
    const { handler } = setup(async () => []);

    const response = await handler.handleList(identity, COOKIE, body(), false);

    expect(response.body).toContain('Periode 202701: geen ESF-taken die wachten op verwerking.');
  });

  it('shows the Objects failure message and no list when Objects fails', async () => {
    const { handler, auditTrail } = setup(async () => { throw new HttpClientError('invalid-response', 'wrong object'); });

    const response = await handler.handleList(identity, COOKIE, body(), false);

    expect(response.statusCode).toBe(503);
    expect(response.body).toContain('Er lijkt een probleem met de Objects API te zijn.');
    expect(auditTrail.events[1]).toMatchObject({ outcome: 'FAILURE', metadata: { periodenummer: '202701', errorCode: 'objects_invalid_response' } });
  });

  it('does not call Objects for an invalid period, an invalid CSRF token or without esf:wachtopverwerking', async () => {
    const invalid = setup(async () => TASKS);
    expect((await invalid.handler.handleList(identity, COOKIE, body({ periodenummer: '202613' }), false)).statusCode).toBe(400);
    expect((await invalid.handler.handleList(identity, COOKIE, body({ csrfToken: 'other' }), false)).statusCode).toBe(403);
    expect(invalid.listMock).not.toHaveBeenCalled();

    const noRight = setup(async () => TASKS, [{ resource: 'esf', actions: ['view'] }]);
    expect((await noRight.handler.handleList(identity, COOKIE, body(), false)).statusCode).toBe(403);
    expect((await noRight.handler.handlePage(identity)).statusCode).toBe(403);
    expect(noRight.listMock).not.toHaveBeenCalled();
  });
});
