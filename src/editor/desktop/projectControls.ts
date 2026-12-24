import {createHash} from "crypto";
import {join, relative, resolve, sep} from "path";
import {isProjectDataDocument} from "../../engine/project/projectManifest";
import type {ControlsChange, HeldControls} from "../project/heldControls";
import type {NotedWrite, OthersWrites} from "./othersWrites";
import {choosesBuiltFiles, isBuildInput, slashed} from "./projectBuildInputs";
import {isInsideDirectory} from "./projectPaths";

export interface ControlsBundle {
    readonly source: Uint8Array<ArrayBuffer>;
    readonly inputs: readonly string[];
    readonly generatedFiles: readonly string[];
}

export const SOMEBODY = "Somebody";
export const UNREADABLE_NOTE = "a file whose name could not be read";

const HASH = "sha256";
const HEX = "hex";
const ID_SEPARATOR = "\n";

function comparable(path: string): string {
    return resolve(path).toLowerCase();
}

function revisionOf(notes: readonly NotedWrite[]): string {
    return createHash(HASH).update(notes.map(({id}) => id).sort().join(ID_SEPARATOR)).digest(HEX);
}

function byPathAndPerson(a: ControlsChange, b: ControlsChange): number {
    return a.path.localeCompare(b.path) || a.who.localeCompare(b.who);
}

export class ProjectControls {
    private bundle: ControlsBundle | undefined;

    public constructor(private readonly folder: string, private readonly writes: OthersWrites) {
    }

    public get sourceOrNone(): Uint8Array<ArrayBuffer> | undefined {
        return this.bundle?.source;
    }

    public get heldOrNone(): HeldControls | undefined {
        return this.heldBy(this.notesOnBundle());
    }

    public built(bundleOrNone: ControlsBundle | undefined): void {
        this.bundle = bundleOrNone;
    }

    public allow(revision: string): HeldControls | undefined {
        const notes = this.notesOnBundle();
        if (revisionOf(notes) !== revision) return this.heldBy(notes);
        this.writes.forget(notes.map(({id}) => id));
        return undefined;
    }

    private heldBy(notes: readonly NotedWrite[]): HeldControls | undefined {
        return notes.length === 0 ? undefined : {revision: revisionOf(notes), changes: notes.map(note => this.changeOf(note)).sort(byPathAndPerson)};
    }

    private changeOf({writeOrUnreadable}: NotedWrite): ControlsChange {
        if (writeOrUnreadable === undefined) return {who: SOMEBODY, path: UNREADABLE_NOTE};
        return {who: writeOrUnreadable.who, path: slashed(relative(this.folder, writeOrUnreadable.absolutePath))};
    }

    private notesOnBundle(): readonly NotedWrite[] {
        const bundle = this.bundle;
        if (bundle === undefined) return [];
        const inputs = bundle.inputs.map(comparable), known = new Set(inputs);
        const usesGeneratedFiles = bundle.generatedFiles.some(path => known.has(comparable(join(this.folder, path))));
        return this.writes.all().filter(({writeOrUnreadable}) => {
            if (writeOrUnreadable === undefined) return true;
            const {absolutePath} = writeOrUnreadable, written = comparable(absolutePath);
            if (known.has(written) || inputs.some(input => input.startsWith(written + sep))) return true;
            if (!isInsideDirectory(this.folder, absolutePath)) return false;
            const path = relative(this.folder, absolutePath);
            return choosesBuiltFiles(path) || (usesGeneratedFiles && (isBuildInput(path) || isProjectDataDocument(path)));
        });
    }
}
