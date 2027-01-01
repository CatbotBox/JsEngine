import {responseFailure} from "./httpFetch";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {projectApiError, projectApiUrl} from "./projectServerApi";
import {isWebsiteStepResult, PROJECT_WEBSITE_ROUTE, WebsiteStep} from "./websiteExportApi";
import type {ExportedWebsite, WebsiteStepResult} from "./websiteExportApi";

const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const STEPS: readonly WebsiteStep[] = [WebsiteStep.Code, WebsiteStep.Files];

async function answered(fetch: HttpFetch, projectId: string, init?: HttpRequestInit): Promise<HttpResponseLike> {
    const response = await fetch(projectApiUrl(`${encodeURIComponent(projectId)}/${PROJECT_WEBSITE_ROUTE}`), init);
    if (response.ok) return response;
    const failure = await responseFailure(response);
    throw projectApiError(failure.message, failure);
}

async function stepResult(fetch: HttpFetch, projectId: string, step: WebsiteStep): Promise<WebsiteStepResult> {
    const response = await answered(fetch, projectId, {method: "POST", body: JSON.stringify({step}), headers: JSON_HEADERS}), result = JSON.parse(await response.text()) as unknown;
    if (!isWebsiteStepResult(result)) throw new Error(`the project server answered ${PROJECT_WEBSITE_ROUTE} with ${JSON.stringify(result)}`);
    return result;
}

export async function exportedWebsite(fetch: HttpFetch, projectId: string, onStep: (step: WebsiteStep) => void): Promise<ExportedWebsite> {
    let warnings: readonly string[] = [];
    for (const step of STEPS) {
        onStep(step);
        const result = await stepResult(fetch, projectId, step);
        if (result.errors.length > 0) return {errors: result.errors};
        warnings = result.warnings;
    }
    return {zip: new Uint8Array(await (await answered(fetch, projectId)).arrayBuffer()), warnings};
}
