import {ShareReach} from "../project/sharingApi";
import type {RunningSharingState, ShareAddress, SharingRequest, SharingState, ShownPairingCode} from "../project/sharingApi";
import type {OwnedProjectSharing} from "./projectSharingAccess";

export const FAKE_PROJECT_ID = "marble";
export const FAKE_PROJECT_NAME = "Marble";
export const FAKE_SHARED_AT_MS = new Date(2026, 11, 4, 14, 5).getTime();
export const FAKE_CODE_LIFETIME_MS = 600_000;
export const HOME_ADDRESS: ShareAddress = {host: "192.168.1.20", interfaceNameOrNull: "wlan0", reach: ShareReach.PrivateNetwork};
export const TAILSCALE_ADDRESS: ShareAddress = {host: "100.64.1.5", interfaceNameOrNull: "tailscale0", reach: ShareReach.PrivateNetwork};
export const INTERNET_ADDRESS: ShareAddress = {host: "203.0.113.7", interfaceNameOrNull: "eth0", reach: ShareReach.Internet};
export const NOT_SHARED: SharingState = {addresses: [HOME_ADDRESS, TAILSCALE_ADDRESS], buildsAllowed: false, encrypted: false, runningOrNull: null};

const FIRST_ROUND = 1;

function codeOf(kind: string, round: number, expiresAtMs: number): ShownPairingCode {
    return {code: `${kind}-CODE-${round}`, expiresAtMs};
}

export function fakeRunning(round: number = FIRST_ROUND, expiresAtMs: number = FAKE_SHARED_AT_MS + FAKE_CODE_LIFETIME_MS): RunningSharingState {
    return {
        projectId: FAKE_PROJECT_ID, projectName: FAKE_PROJECT_NAME, startedAtMs: FAKE_SHARED_AT_MS, pageUrls: [`http://${HOME_ADDRESS.host}:8090/app/?backend=pixels`],
        editorCode: codeOf("EDIT", round, expiresAtMs), guestCode: codeOf("LOOK", round, expiresAtMs), visitors: [],
    };
}

export class FakeProjectSharing implements OwnedProjectSharing {
    public readonly kind = "owner";
    public readonly projectId = FAKE_PROJECT_ID;
    public state: SharingState = NOT_SHARED;
    public failure: Error | undefined;
    public asked = 0;
    public readonly changes: SharingRequest[] = [];
    public readonly client = {
        state: () => this.answer(),
        change: (request: SharingRequest) => {
            this.changes.push(request);
            if (this.failure === undefined) this.state = this.stateAfter(request);
            return this.answer();
        },
    };
    private readonly listeners = new Set<() => void>();
    private round = FIRST_ROUND;

    public get followers(): number {
        return this.listeners.size;
    }

    public onChanged(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public announce(): void {
        for (const listener of [...this.listeners]) listener();
    }

    private stateAfter(request: SharingRequest): SharingState {
        if (request.action === "stop") return {...this.state, runningOrNull: null};
        if (request.action === "replaceCodes") this.round++;
        return {...this.state, runningOrNull: fakeRunning(this.round)};
    }

    private answer(): Promise<SharingState> {
        this.asked++;
        return this.failure === undefined ? Promise.resolve(this.state) : Promise.reject(this.failure);
    }
}
