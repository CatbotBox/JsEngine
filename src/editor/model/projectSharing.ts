import {OwnerKeyRefusedError} from "../project/ownerSharingClient";
import type {SharingRequest, SharingState, SharingVisitor} from "../project/sharingApi";
import type {EditorPrompts} from "./editorPrompts";
import type {OwnedProjectSharing} from "./projectSharingAccess";
import {stopSharingQuestion} from "./stopSharingQuestion";
import {errorText} from "../../engine/debugging/errorText";

export interface ProjectSharingView {
    readonly stateOrNone: SharingState | undefined;
    readonly problemOrNone: string | undefined;
    readonly changing: boolean;
}

export interface SharingClock {
    now(): number;

    after(delayMs: number, call: () => void): () => void;
}

export const NOTHING_KNOWN: ProjectSharingView = {stateOrNone: undefined, problemOrNone: undefined, changing: false};
export const SHORTEST_CODE_CHECK_MS = 1_000;

const NOBODY: readonly SharingVisitor[] = [];

const REAL_CLOCK: SharingClock = {
    now: () => Date.now(),
    after: (delayMs, call) => {
        const timer = setTimeout(call, delayMs);
        return () => clearTimeout(timer);
    },
};

function noCodeCheck(): void {
}

export class ProjectSharing {
    private shown = NOTHING_KNOWN;
    private requests: Promise<void> = Promise.resolve();
    private refreshWaits = false;
    private visible = false;
    private disposed = false;
    private asking = false;
    private stopCodeCheck: () => void = noCodeCheck;
    private readonly stopFollowing: () => void;

    public constructor(private readonly sharing: Pick<OwnedProjectSharing, "client" | "onChanged">, private readonly clock: SharingClock = REAL_CLOCK) {
        this.stopFollowing = sharing.onChanged(() => this.refresh());
    }

    public get view(): ProjectSharingView {
        return this.shown;
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) this.refresh();
        else this.checkNoCodes();
    }

    public change(request: SharingRequest): Promise<void> {
        if (this.shown.changing || this.disposed) return Promise.resolve();
        this.shown = {...this.shown, problemOrNone: undefined, changing: true};
        return this.afterEarlierRequests(async () => {
            const view = await this.answeredView(() => this.sharing.client.change(request));
            this.show({...view, changing: false});
        });
    }

    public async stop(prompts: Pick<EditorPrompts, "askForChoice">): Promise<void> {
        if (this.asking || this.shown.changing || this.disposed) return;
        this.asking = true;
        try {
            await this.afterEarlierRequests(async () => this.show(await this.answeredView(() => this.sharing.client.state())));
            const visitors = this.shown.stateOrNone?.runningOrNull?.visitors ?? NOBODY;
            if (this.shown.problemOrNone !== undefined) return;
            if (visitors.length > 0 && await prompts.askForChoice(stopSharingQuestion(visitors)) !== true) return;
        } finally {
            this.asking = false;
        }
        await this.change({action: "stop"});
    }

    public dispose(): void {
        this.disposed = true;
        this.stopFollowing();
        this.checkNoCodes();
    }

    private refresh(): void {
        if (!this.visible || this.refreshWaits || this.disposed) return;
        this.refreshWaits = true;
        void this.afterEarlierRequests(async () => {
            this.refreshWaits = false;
            this.show(await this.answeredView(() => this.sharing.client.state()));
        });
    }

    private afterEarlierRequests(request: () => Promise<void>): Promise<void> {
        return this.requests = this.requests.then(request);
    }

    private async answeredView(ask: () => Promise<SharingState>): Promise<ProjectSharingView> {
        try {
            const state = await ask();
            return {...this.shown, stateOrNone: state, problemOrNone: undefined};
        } catch (error) {
            const stateOrNone = error instanceof OwnerKeyRefusedError ? undefined : this.shown.stateOrNone;
            return {...this.shown, stateOrNone, problemOrNone: errorText(error)};
        }
    }

    private show(view: ProjectSharingView): void {
        if (this.disposed) return;
        this.shown = view;
        this.checkNoCodes();
        const running = view.stateOrNone?.runningOrNull ?? null;
        if (running === null || !this.visible || view.problemOrNone !== undefined) return;
        const expiresAtMs = Math.min(running.editorCode.expiresAtMs, running.guestCode.expiresAtMs);
        this.stopCodeCheck = this.clock.after(Math.max(SHORTEST_CODE_CHECK_MS, expiresAtMs - this.clock.now()), () => this.refresh());
    }

    private checkNoCodes(): void {
        this.stopCodeCheck();
        this.stopCodeCheck = noCodeCheck;
    }
}
