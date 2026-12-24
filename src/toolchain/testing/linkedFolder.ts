import {mkdtempSync, rmSync, symlinkSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";

const LINK_PARENT_PREFIX = join(tmpdir(), "jsengine-link-");
const LINK_NAME = "linked";
const DIRECTORY_LINK = "junction";

export class LinkedFolder {
    public readonly path: string;
    private readonly _parent = mkdtempSync(LINK_PARENT_PREFIX);

    public constructor(target: string, name: string = LINK_NAME) {
        this.path = join(this._parent, name);
        symlinkSync(target, this.path, DIRECTORY_LINK);
    }

    public dispose(): void {
        rmSync(this._parent, {recursive: true, force: true});
    }
}
