import {errorText} from "../../engine/debugging/errorText";
import type {HeldControls} from "../project/heldControls";
import {changedControlsQuestion} from "./changedControlsQuestion";
import type {EditorNoticeLevel} from "./editorSession";
import type {ChoicePrompts} from "./fileConflicts";

export interface ControlsBuild {
    readonly editorExtensionsUrl?: string;
    readonly heldControls?: HeldControls;
}

export type ControlsAccess =
    | {readonly kind: "visitor"}
    | {readonly kind: "refused"}
    | {readonly kind: "owner"; allow(revision: string): Promise<HeldControls | undefined>};

export interface OwnControlsOptions {
    readonly access: ControlsAccess;
    readonly promptsOrNone: ChoicePrompts | undefined;
    readonly load: (bundleUrlOrNone: string | undefined) => Promise<void>;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
}

export const CONTROLS_STAY_OFF = "This project's own inspector controls stay off. You are asked again when you open the project the next time.";
export const CONTROLS_NEED_THE_OWNER = "Somebody changed this project's own inspector controls, so they stay off here until the owner's editor has allowed them.";
export const CONTROLS_NOT_ALLOWED = "The changed inspector controls were not loaded";

export const NO_CONTROLS: ControlsBuild = {};

export class OwnControls {
    private newest = NO_CONTROLS;
    private readonly allowed = new Set<string>();
    private loading: Promise<void> = Promise.resolve();
    private asking = false;
    private stayOff = false;
    private disposed = false;

    public constructor(private readonly options: OwnControlsOptions) {
    }

    public show(build: ControlsBuild): Promise<void> {
        this.newest = build;
        return this.loadNewest();
    }

    public async askAboutChanges(): Promise<void> {
        if (this.heldNow() === undefined || this.asking || this.stayOff || this.disposed) return;
        this.asking = true;
        try {
            await this.ask();
        } catch (error) {
            this.options.report("error", `${CONTROLS_NOT_ALLOWED}: ${errorText(error)}`);
        } finally {
            this.asking = false;
        }
    }

    public dispose(): void {
        this.disposed = true;
    }

    private async ask(): Promise<void> {
        const {access, promptsOrNone, report} = this.options;
        if (access.kind !== "owner" || promptsOrNone === undefined) {
            this.stayOff = true;
            report("warn", CONTROLS_NEED_THE_OWNER);
            return;
        }
        for (let held = this.heldNow(); held !== undefined;) {
            const answer = await promptsOrNone.askForChoice(changedControlsQuestion(held));
            if (this.disposed || this.newest.heldControls === undefined) return;
            if (answer !== true) {
                this.stayOff = true;
                report("warn", CONTROLS_STAY_OFF);
                return;
            }
            const stillHeld = await access.allow(held.revision);
            this.allowed.add(held.revision);
            held = stillHeld ?? this.heldNow();
        }
        await this.loadNewest();
    }

    private heldNow(): HeldControls | undefined {
        const held = this.options.access.kind === "visitor" ? undefined : this.newest.heldControls;
        return held === undefined || this.allowed.has(held.revision) ? undefined : held;
    }

    private loadNewest(): Promise<void> {
        const loaded = this.loading.then(async () => {
            if (!this.disposed) await this.options.load(this.heldNow() === undefined ? this.newest.editorExtensionsUrl : undefined);
        });
        this.loading = loaded.catch(() => undefined);
        return loaded;
    }
}
