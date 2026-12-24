import {responseFailure} from "./httpFetch";
import type {HttpFetch, HttpRequestInit} from "./httpFetch";
import {HTTP_FORBIDDEN, projectApiError, projectApiUrl} from "./projectServerApi";
import {isSharingState, OWNER_KEY_HEADER, PROJECT_SHARING_ROUTE} from "./sharingApi";
import type {SharingRequest, SharingState} from "./sharingApi";

export const OWNER_KEY_OUTDATED = "The project server was started again after this page was loaded, so this page can no longer share the project: save your changes, then reload the page";
export const UNKNOWN_SHARING_ANSWER = "The project server's answer about sharing is not one this editor understands";

const NO_STORE: RequestCache = "no-store";
const JSON_CONTENT = "application/json";

export class OwnerKeyRefusedError extends Error {
    public constructor() {
        super(OWNER_KEY_OUTDATED);
    }
}

export class OwnerSharingClient {
    public constructor(private readonly fetch: HttpFetch, private readonly ownerKey: string) {
    }

    public async state(): Promise<SharingState> {
        return await this.answered({cache: NO_STORE, headers: {[OWNER_KEY_HEADER]: this.ownerKey}});
    }

    public async change(request: SharingRequest): Promise<SharingState> {
        return await this.answered({method: "POST", body: JSON.stringify(request), headers: {[OWNER_KEY_HEADER]: this.ownerKey, "Content-Type": JSON_CONTENT}});
    }

    private async answered(init: HttpRequestInit): Promise<SharingState> {
        const response = await this.fetch(projectApiUrl(PROJECT_SHARING_ROUTE), init);
        if (response.status === HTTP_FORBIDDEN) throw new OwnerKeyRefusedError();
        if (!response.ok) {
            const failure = await responseFailure(response);
            throw projectApiError(failure.message, failure);
        }
        const state = JSON.parse(await response.text()) as unknown;
        if (!isSharingState(state)) throw new Error(UNKNOWN_SHARING_ANSWER);
        return state;
    }
}
