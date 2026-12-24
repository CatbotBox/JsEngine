import {networkInterfaces} from "os";
import {basename} from "path";
import {CollabRole} from "../project/collabProtocol";
import type {SharingRequest, SharingState, ShownPairingCode} from "../project/sharingApi";
import {certificateFingerprint} from "./certificateFingerprints";
import {HttpError} from "./httpError";
import {SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {ProjectShare, shownPairingCode} from "./projectShare";
import type {IssuedPairingCode, ProjectShareOptions} from "./projectShare";
import {listenForSharedEditors} from "./projectShareListener";
import type {ShareListener, ShareListenerOptions, SiteResponder} from "./projectShareListener";
import {shareAddresses, shareBaseUrls} from "./shareAddresses";
import {shareTlsCredentialsOf} from "./shareTerms";
import type {ShareTerms} from "./shareTerms";

export type SharingServer = Pick<ProjectServer, "openProject" | "shareProject" | "unshareProject" | "visitorsOf" | "announceSharing" | "handle" | "sessionJoin">;

export const TakenPort = {
    Refuses: "refuses",
    UsesAnother: "usesAnother",
} as const;

export type TakenPort = typeof TakenPort[keyof typeof TakenPort];

export interface ProjectSharingControlOptions {
    readonly server: SharingServer;
    readonly terms: ShareTerms;
    readonly respondToSite: SiteResponder;
    readonly nowMs?: () => number;
}

export interface SharingStart extends Pick<ProjectShareOptions, "onPairingCode" | "onPaired"> {
    readonly projectFolder: string;
    readonly takenPort: TakenPort;
}

export interface RunningSharing {
    readonly projectId: string;
    readonly projectName: string;
    readonly startedAtMs: number;
    readonly port: number;
    readonly baseUrls: readonly string[];
    readonly fingerprintOrNone: string | undefined;
}

export type PairingCodes = Readonly<Record<CollabRole, IssuedPairingCode>>;

interface OpenSharing {
    readonly running: RunningSharing;
    readonly share: ProjectShare;
    readonly listener: ShareListener;
}

export const NOTHING_SHARED = "no project is shared";

const HTTP_CONFLICT = 409;
const ANY_FREE_PORT = 0;
const SITE_ROOT = "";
const TAKEN_PORT_ERRORS: ReadonlySet<unknown> = new Set(["EADDRINUSE", "EACCES"]);

function isTakenPort(error: unknown): boolean {
    return error instanceof Error && TAKEN_PORT_ERRORS.has((error as NodeJS.ErrnoException).code);
}

async function listenOnFreePort(options: ShareListenerOptions, takenPort: TakenPort): Promise<ShareListener> {
    try {
        return await listenForSharedEditors(options);
    } catch (error) {
        if (takenPort === TakenPort.Refuses || !isTakenPort(error)) throw error;
        return await listenForSharedEditors({...options, port: ANY_FREE_PORT});
    }
}

function shown({code, expiresAtMs}: IssuedPairingCode): ShownPairingCode {
    return {code: shownPairingCode(code), expiresAtMs};
}

export class ProjectSharingControl {
    public readonly terms: ShareTerms;
    private open: OpenSharing | undefined;
    private changes: Promise<unknown> = Promise.resolve();

    public constructor(private readonly options: ProjectSharingControlOptions) {
        this.terms = options.terms;
    }

    public get runningOrNone(): RunningSharing | undefined {
        return this.open?.running;
    }

    public start(start: SharingStart): Promise<RunningSharing> {
        return this.afterEarlierChanges(() => this.startNow(start));
    }

    public stop(): Promise<void> {
        return this.afterEarlierChanges(() => this.stopNow());
    }

    public currentCodes(): PairingCodes {
        const {share} = this.openSharing();
        share.renewExpiredCodes();
        return {editor: share.pairingCodeOf(CollabRole.Editor), guest: share.pairingCodeOf(CollabRole.Guest)};
    }

    public replaceCodes(): void {
        this.openSharing().share.replaceCodes();
    }

    public state(): SharingState {
        const {terms} = this;
        const running = this.runningOrNone;
        const base = {addresses: shareAddresses(terms.host), buildsAllowed: terms.builds === SharedBuilds.Allowed, encrypted: terms.tlsOrNone !== undefined};
        if (running === undefined) return {...base, runningOrNull: null};
        const {projectId, projectName, startedAtMs, baseUrls} = running, {editor, guest} = this.currentCodes();
        const pageUrls = baseUrls.map(url => new URL(terms.pagePathOrNone ?? SITE_ROOT, `${url}/`).href);
        return {...base, runningOrNull: {projectId, projectName, startedAtMs, pageUrls, editorCode: shown(editor), guestCode: shown(guest), visitors: this.options.server.visitorsOf(projectId)}};
    }

    public async change(request: SharingRequest, folderOf: (projectId: string) => string): Promise<SharingState> {
        if (request.action === "start") await this.start({projectFolder: folderOf(request.projectId), takenPort: TakenPort.UsesAnother});
        else if (request.action === "stop") await this.stop();
        else this.replaceCodes();
        return this.state();
    }

    private openSharing(): OpenSharing {
        if (this.open === undefined) throw new HttpError(HTTP_CONFLICT, NOTHING_SHARED);
        return this.open;
    }

    private afterEarlierChanges<T>(change: () => Promise<T>): Promise<T> {
        const changed = this.changes.then(change);
        this.changes = changed.catch(() => undefined);
        return changed;
    }

    private async startNow({projectFolder, takenPort, onPairingCode, onPaired}: SharingStart): Promise<RunningSharing> {
        const {server, terms, respondToSite} = this.options;
        const opened = await server.openProject(projectFolder);
        if (this.open !== undefined) return this.sameProjectOrRefused(this.open.running, opened.id);
        const tlsOrNone = terms.tlsOrNone === undefined ? undefined : await shareTlsCredentialsOf(terms.tlsOrNone);
        const nowMs = this.options.nowMs ?? Date.now;
        const share = new ProjectShare({
            server,
            projectId: opened.id,
            builds: terms.builds,
            onPairingCode: (...renewed) => {
                onPairingCode?.(...renewed);
                server.announceSharing();
            },
            onPaired,
            nowMs,
        });
        const listener = await listenOnFreePort({host: terms.host, port: terms.port, share, respondToSite, tlsOrNone}, takenPort);
        const running: RunningSharing = {
            projectId: opened.id,
            projectName: opened.validation.ok ? opened.validation.manifest.name : basename(opened.path),
            startedAtMs: nowMs(),
            port: listener.port,
            baseUrls: shareBaseUrls(terms.host, listener.port, networkInterfaces(), listener.scheme),
            fingerprintOrNone: tlsOrNone === undefined ? undefined : certificateFingerprint(tlsOrNone.certificate),
        };
        this.open = {running, share, listener};
        server.shareProject(opened.id);
        server.announceSharing();
        return running;
    }

    private sameProjectOrRefused(running: RunningSharing, projectId: string): RunningSharing {
        if (running.projectId === projectId) return running;
        throw new HttpError(HTTP_CONFLICT, `"${running.projectName}" is shared already, and only one project can be shared at a time; stop sharing it first`);
    }

    private async stopNow(): Promise<void> {
        const open = this.open;
        if (open === undefined) return;
        this.open = undefined;
        const {server} = this.options;
        open.share.end();
        server.unshareProject(open.running.projectId);
        await open.listener.close();
        server.announceSharing();
    }
}
