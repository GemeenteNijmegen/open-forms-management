import { logger } from '../../../../observability/Logger';
import { ObjectsClient } from '../../../../shared/clients/objects/ObjectsClient';
import { BASE_URL, CONFIG, jsonResponse, page } from '../../../../shared/clients/objects/test/fixtures';
import { EsfWachtOpVerwerkingService } from '../EsfWachtOpVerwerkingService';

const TYPE_URL = 'https://example.com/objecttypes/api/v2/objecttypes/00000000-0000-4000-8000-000000000001';
const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

// Fictieve taak zoals de API hem met fields teruggeeft.
type Overrides = { periodenummer?: string; status?: string; registrationAt?: string };

function wachtOpVerwerkingObject(uuid: string, overrides: Overrides = {}): Record<string, unknown> {
  return {
    uuid,
    type: TYPE_URL,
    record: {
      registrationAt: overrides.registrationAt ?? '2026-12-20',
      data: {
        soort: 'formtaak',
        status: overrides.status ?? 'afgerond',
        formtaak: {
          data: { periodenummer: overrides.periodenummer ?? '202701', dossiernummer: '90000001' },
          verzonden_data: { formulierreferentie: 'OF-TEST01' },
        },
      },
    },
  };
}

describe('EsfWachtOpVerwerkingService', () => {
  let fetchMock: jest.Mock;
  let service: EsfWachtOpVerwerkingService;

  beforeEach(() => {
    fetchMock = jest.fn();
    service = new EsfWachtOpVerwerkingService(new ObjectsClient(CONFIG, { fetch: fetchMock as unknown as typeof fetch }), TYPE_URL);
    jest.spyOn(logger, 'debug').mockImplementation(() => {});
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  it('asks only for afgerond tasks of the period with the fields it shows, oldest first', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([wachtOpVerwerkingObject(UUID_1, { registrationAt: '2026-12-19' }), wachtOpVerwerkingObject(UUID_2)])));

    const tasks = await service.list('202701');

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.href.startsWith(`${BASE_URL}objects?`)).toBe(true);
    expect(url.searchParams.get('type')).toBe(TYPE_URL);
    expect(url.searchParams.getAll('data_attr')).toEqual([
      'soort__exact__formtaak', 'formtaak__data__periodenummer__exact__202701', 'status__exact__afgerond',
    ]);
    expect(url.searchParams.get('ordering')).toBe('record__registrationAt,uuid');
    expect(url.searchParams.get('pageSize')).toBe('500');
    expect(url.searchParams.get('fields')).toBe([
      'uuid', 'type', 'record__registrationAt', 'record__data__soort', 'record__data__status',
      'record__data__formtaak__data__periodenummer', 'record__data__formtaak__data__dossiernummer',
      'record__data__formtaak__verzonden_data__formulierreferentie',
    ].join(','));
    expect(tasks).toEqual([
      { objectUuid: UUID_1, afgerondOp: '2026-12-19', ofNummer: 'OF-TEST01', dossiernummer: '90000001' },
      { objectUuid: UUID_2, afgerondOp: '2026-12-20', ofNummer: 'OF-TEST01', dossiernummer: '90000001' },
    ]);
  });

  it.each([
    ['another period', [wachtOpVerwerkingObject(UUID_1, { periodenummer: '202612' })]],
    ['another status', [wachtOpVerwerkingObject(UUID_1, { status: 'verwerkt' })]],
    ['the same object twice', [wachtOpVerwerkingObject(UUID_1), wachtOpVerwerkingObject(UUID_1)]],
  ])('fails instead of showing a wrong list when the API returns %s', async (_label, objects) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page(objects)));

    await expect(service.list('202701')).rejects.toMatchObject({ category: 'invalid-response' });
  });
});
