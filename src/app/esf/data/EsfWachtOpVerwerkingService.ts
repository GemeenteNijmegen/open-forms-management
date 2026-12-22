import { z } from 'zod';
import { logger } from '../../../observability/Logger';
import { HttpClientError } from '../../../shared/clients/http/HttpClientError';
import { ObjectsClient } from '../../../shared/clients/objects/ObjectsClient';
import { ObjectResource } from '../../../shared/clients/objects/ObjectsResponse';

export interface EsfWachtOpVerwerkingTask {
  objectUuid: string;
  afgerondOp?: string;
  ofNummer?: string;
  dossiernummer: string;
}

const PAGE_SIZE = 500;

// Only what the page shows plus what the check below needs. BSN, clientnummer, name, e-mail and form data never leave the Objects API.
const FIELDS = [
  ['uuid'],
  ['type'],
  ['record', 'registrationAt'],
  ['record', 'data', 'soort'],
  ['record', 'data', 'status'],
  ['record', 'data', 'formtaak', 'data', 'periodenummer'],
  ['record', 'data', 'formtaak', 'data', 'dossiernummer'],
  ['record', 'data', 'formtaak', 'verzonden_data', 'formulierreferentie'],
];

const wachtOpVerwerkingTaskDataSchema = z.object({
  soort: z.literal('formtaak'),
  status: z.literal('afgerond'),
  formtaak: z.object({
    data: z.object({
      periodenummer: z.string(),
      dossiernummer: z.string(),
    }),
    verzonden_data: z.object({ formulierreferentie: z.string().optional() }).optional(),
  }),
});

export class EsfWachtOpVerwerkingService {
  constructor(private readonly client: ObjectsClient, private readonly objectTypeUrl: string) { }

  /** All tasks of the period that are afgerond now, oldest first. Throws rather than return a list that might be incomplete or wrong. */
  async list(periodenummer: string): Promise<EsfWachtOpVerwerkingTask[]> {
    const objects = await this.client.collectObjects({
      type: this.objectTypeUrl,
      dataFilters: [
        { path: ['soort'], operator: 'exact', value: 'formtaak' },
        { path: ['formtaak', 'data', 'periodenummer'], operator: 'exact', value: periodenummer },
        { path: ['status'], operator: 'exact', value: 'afgerond' },
      ],
      // The API pages with an offset; uuid fixes the order within a day, so a page boundary cannot drop or repeat a task.
      ordering: [{ path: ['record', 'registrationAt'] }, { path: ['uuid'] }],
      pageSize: PAGE_SIZE,
      fields: FIELDS,
    });

    const seen = new Set<string>();
    const tasks = objects.map((object) => {
      const task = this.toTask(object, periodenummer);
      if (seen.has(task.objectUuid)) {
        throw new HttpClientError('invalid-response', 'ESF wacht op verwerking returned an object twice');
      }
      seen.add(task.objectUuid);
      return task;
    });
    logger.debug('ESF wacht op verwerking read', { taskCount: tasks.length });
    return tasks;
  }

  private toTask(object: ObjectResource, periodenummer: string): EsfWachtOpVerwerkingTask {
    const parsed = wachtOpVerwerkingTaskDataSchema.safeParse(object.record.data);
    if (object.type !== this.objectTypeUrl || object.uuid === undefined || !parsed.success
      || parsed.data.formtaak.data.periodenummer !== periodenummer) {
      // A silently skipped task would make the list look shorter than it is.
      logger.warn('ESF wacht op verwerking stopped: object does not match the filter', { objectUuid: object.uuid });
      throw new HttpClientError('invalid-response', 'ESF wacht op verwerking returned an object that does not match the filter');
    }
    return {
      objectUuid: object.uuid,
      afgerondOp: object.record.registrationAt,
      ofNummer: parsed.data.formtaak.verzonden_data?.formulierreferentie,
      dossiernummer: parsed.data.formtaak.data.dossiernummer,
    };
  }
}
