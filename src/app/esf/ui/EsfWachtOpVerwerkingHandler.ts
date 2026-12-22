import { ApiGatewayV2Response, Response } from '@gemeentenijmegen/apigateway-http/lib/V2/Response';
import { isValidPeriodenummer, PERIODENUMMER_ERROR } from './EsfSearchValidation';
import { buildEsfTabs, ESF_WACHT_OP_VERWERKING_CHECK, esfNavigationPath } from './EsfTabs';
import { buildEsfWachtOpVerwerkingViewModel, EsfWachtOpVerwerkingViewInput } from './EsfWachtOpVerwerkingViewModel';
import { logger } from '../../../observability/Logger';
import { xRayTraceId } from '../../../observability/xRayTraceId';
import { AuditTrail } from '../../../shared/audit/AuditTrail';
import { recordAudit } from '../../../shared/audit/recordAudit';
import { EmployeeIdentity } from '../../../shared/auth/EmployeeIdentity';
import { AuthorizationService } from '../../../shared/authorization/AuthorizationService';
import { PermissionEvaluator } from '../../../shared/authorization/PermissionEvaluator';
import { HttpClientError } from '../../../shared/clients/http/HttpClientError';
import { parseFormBody } from '../../../shared/lambda/parseFormBody';
import { visibleFeatures } from '../../../shared/navigation/FeatureRegistry';
import { REGISTERED_FEATURES } from '../../../shared/navigation/RegisteredFeatures';
import { render } from '../../../shared/rendering/Renderer';
import { CSRF_FORM_FIELD, isValidCsrfSubmission, issueCsrfToken } from '../../../shared/security/csrf/CsrfProtection';
import { visiblePermissionsFeature } from '../../permissions/PermissionsNavigationFeature';
import { EsfWachtOpVerwerkingService, EsfWachtOpVerwerkingTask } from '../data/EsfWachtOpVerwerkingService';
import esfWachtOpVerwerkingTemplate from '../templates/esf-wacht-op-verwerking.mustache';

export class EsfWachtOpVerwerkingHandler {
  constructor(
    private readonly authorizationService: AuthorizationService,
    private readonly auditTrail: AuditTrail,
    private readonly createService: () => Promise<EsfWachtOpVerwerkingService>,
  ) { }

  async handlePage(identity: EmployeeIdentity): Promise<ApiGatewayV2Response> {
    const context = await this.authorizationService.loadContext(identity);
    const denied = await this.authorizationService.requireAuthorization(context, ESF_WACHT_OP_VERWERKING_CHECK);
    if (denied) {
      return denied;
    }
    return renderEsfWachtOpVerwerkingPage(identity, context.evaluator, {}, 200);
  }

  async handleList(
    identity: EmployeeIdentity, cookieHeader: string | undefined, body: string | undefined, isBase64Encoded: boolean,
  ): Promise<ApiGatewayV2Response> {
    const context = await this.authorizationService.loadContext(identity);
    const denied = await this.authorizationService.requireAuthorization(context, ESF_WACHT_OP_VERWERKING_CHECK);
    if (denied) {
      return denied;
    }

    const form = parseFormBody(body, isBase64Encoded);
    if (!isValidCsrfSubmission(cookieHeader, form.get(CSRF_FORM_FIELD) ?? undefined)) {
      logger.info('ESF wacht op verwerking rejected: invalid CSRF token');
      return this.authorizationService.denyAccess(context, ESF_WACHT_OP_VERWERKING_CHECK);
    }

    const periodenummer = (form.get('periodenummer') ?? '').trim();
    if (!isValidPeriodenummer(periodenummer)) {
      logger.info('ESF wacht op verwerking rejected: invalid period');
      return renderEsfWachtOpVerwerkingPage(identity, context.evaluator, { periodenummer, errors: [PERIODENUMMER_ERROR] }, 400);
    }

    const startedAt = Date.now();
    const auditBase = {
      correlationId: xRayTraceId(),
      resource: 'esf',
      action: 'wachtopverwerking',
      ...(identity.email ? { actorEmail: identity.email } : {}),
    };

    try {
      await this.auditTrail.record({ ...auditBase, eventType: 'ESF_WACHT_OP_VERWERKING_STARTED', outcome: 'SUCCESS', metadata: { periodenummer } });
    } catch {
      logger.error('ESF wacht op verwerking stopped: audit start could not be written', { periodenummer });
      return renderEsfWachtOpVerwerkingPage(identity, context.evaluator, { periodenummer, failure: 'audit' }, 503);
    }

    let tasks: EsfWachtOpVerwerkingTask[];
    try {
      tasks = await (await this.createService()).list(periodenummer);
    } catch (error) {
      const errorCode = toErrorCode(error);
      logger.error('ESF wacht op verwerking failed', { periodenummer, errorCode, durationMs: Date.now() - startedAt });
      await recordAudit(this.auditTrail, {
        ...auditBase, eventType: 'ESF_WACHT_OP_VERWERKING_FINISHED', outcome: 'FAILURE', metadata: { periodenummer, errorCode },
      });
      return renderEsfWachtOpVerwerkingPage(identity, context.evaluator, { periodenummer, failure: 'objects' }, 503);
    }

    logger.info('ESF wacht op verwerking finished', { periodenummer, taskCount: tasks.length, durationMs: Date.now() - startedAt });
    await recordAudit(this.auditTrail, {
      ...auditBase,
      eventType: 'ESF_WACHT_OP_VERWERKING_FINISHED',
      outcome: 'SUCCESS',
      // The employee did not pick these people, so the audit keeps which tasks were shown. Audit metadata only takes scalar values.
      metadata: {
        periodenummer,
        taskCount: tasks.length,
        objectUuids: tasks.map((task) => task.objectUuid).join(','),
        ofNummers: tasks.flatMap((task) => task.ofNummer ?? []).join(','),
      },
    });
    return renderEsfWachtOpVerwerkingPage(identity, context.evaluator, { periodenummer, tasks }, 200);
  }
}

// The list contains dossiernummers and OF-nummers, so no response of this page may be cached.
function renderEsfWachtOpVerwerkingPage(
  identity: EmployeeIdentity, evaluator: PermissionEvaluator, input: Omit<EsfWachtOpVerwerkingViewInput, 'csrfToken' | 'tabs'>, statusCode: number,
): ApiGatewayV2Response {
  const features = [...visibleFeatures(REGISTERED_FEATURES, evaluator), ...visiblePermissionsFeature(evaluator)];
  const csrfToken = issueCsrfToken();
  const html = render(
    esfWachtOpVerwerkingTemplate,
    { title: 'ESF-controle', features, currentPath: esfNavigationPath(evaluator), actorEmail: identity.email },
    buildEsfWachtOpVerwerkingViewModel({ ...input, csrfToken: csrfToken.value, tabs: buildEsfTabs('wacht-op-verwerking', evaluator) }),
  );
  const response = Response.html(html, statusCode, csrfToken.cookie);
  return { ...response, headers: { ...response.headers, 'Cache-Control': 'private, no-store', 'Pragma': 'no-cache' } };
}

// Only the category: an HttpClientError message or cause can contain the request URL with the filter values.
function toErrorCode(error: unknown): string {
  return error instanceof HttpClientError ? `objects_${error.category.replace(/-/g, '_')}` : 'esf_configuration';
}
