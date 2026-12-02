import type {EditorSystemDetails, EditorSystemNode} from "../editorProtocol";
import {EditorClientClosedError, EditorRequestError} from "./editorClient";
import {IntervalPoll} from "./intervalPoll";
import {LatestOnly} from "./latestOnly";
import type {EditorRequester} from "./undoStack";

export type SystemSelectionTopic = "systems" | "selectedSystem";

export interface SystemSelectionTarget {
    readonly client: () => EditorRequester;
    readonly emit: (topic: SystemSelectionTopic) => void;
    readonly reportError: (error: unknown) => void;
}

export const SYSTEM_POLL_INTERVAL_MS = 500;

export class SystemSelection {
    public readonly polling = new IntervalPoll(SYSTEM_POLL_INTERVAL_MS, () => this.poll());
    public selected: string | undefined;
    public tree: readonly EditorSystemNode[] | undefined;
    public details: EditorSystemDetails | undefined;
    private treeShown = false;
    private treeText: string | undefined;
    private detailsText: string | undefined;
    private readonly treeFetch = new LatestOnly();
    private readonly detailsFetch = new LatestOnly();

    public constructor(private readonly target: SystemSelectionTarget) {
    }

    public showTree(shown: boolean): void {
        if (shown === this.treeShown) return;
        this.treeShown = shown;
        if (shown) this.fetchTree();
    }

    public select(name: string | undefined): void {
        if (name === this.selected) return;
        this.selected = name;
        this.details = undefined;
        this.detailsText = undefined;
        this.target.emit("selectedSystem");
        if (name !== undefined) this.fetchDetails(name);
    }

    public poll(): void {
        if (this.treeShown || this.details?.isGroup === true) this.fetchTree();
        if (this.selected !== undefined) this.fetchDetails(this.selected);
    }

    private fetchTree(): void {
        const client = this.target.client();
        this.treeFetch.run(async () => {
            try {
                const {systems} = await client.request({op: "listSystems"});
                if (client === this.target.client()) this.acceptTree(systems);
            } catch (error) {
                this.fail(client, error);
            }
        });
    }

    private fetchDetails(name: string): void {
        const client = this.target.client();
        this.detailsFetch.run(async () => {
            try {
                const details = await client.request({op: "getSystem", name});
                if (client === this.target.client() && name === this.selected) this.acceptDetails(details);
            } catch (error) {
                if (error instanceof EditorRequestError && client === this.target.client() && name === this.selected) this.select(undefined);
                else this.fail(client, error);
            }
        });
    }

    private acceptTree(systems: readonly EditorSystemNode[]): void {
        const text = JSON.stringify(systems);
        if (text !== this.treeText) {
            this.tree = systems;
            this.treeText = text;
            this.target.emit("systems");
        }
        if (this.selected !== undefined && !systems.some(node => node.name === this.selected)) this.select(undefined);
    }

    private acceptDetails(details: EditorSystemDetails): void {
        const text = JSON.stringify(details);
        if (text === this.detailsText) return;
        const becameGroup = details.isGroup && this.details?.isGroup !== true;
        this.details = details;
        this.detailsText = text;
        this.target.emit("selectedSystem");
        if (becameGroup) this.fetchTree();
    }

    private fail(client: EditorRequester, error: unknown): void {
        if (client !== this.target.client() || error instanceof EditorClientClosedError) return;
        this.target.reportError(error);
    }
}
