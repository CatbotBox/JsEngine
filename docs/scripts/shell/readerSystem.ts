import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {DocsColours, DocsMenu, DocsReader} from "../../generated/resources";
import {ReaderShell} from "./components";

export abstract class ReaderSystem extends System {
    private readonly _shells = this.createEntityQuery([ReaderShell]);

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(DocsMenu);
        this.requireResourceForUpdate(DocsColours);
        this.requireResourceForUpdate(DocsReader);
        this.requireAnyForUpdate(this._shells);
    }

    protected get shell(): Readonly<ReaderShell> {
        return this._shells.getSingleton({shell: ReaderShell}).shell;
    }
}
