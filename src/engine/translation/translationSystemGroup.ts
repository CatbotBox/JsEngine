import {EntityCommandBufferSystem, SystemGroup} from "../core";
import type {System, SystemCtor} from "../core";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {ParentTransform} from "./parent";

const DEFAULT_MAX_CASCADE_ITERATIONS = 1000;

export class TranslationSystemGroup extends SystemGroup {
    public maxCascadeIterationsPerUpdate: number = DEFAULT_MAX_CASCADE_ITERATIONS;
    private _parentQuery = this.createEntityQuery([ParentTransform])

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }

    protected override blocksPresentation(): boolean {
        return true;
    }

    onUpdate() {
        let cyclesLeft = this.maxCascadeIterationsPerUpdate;
        do {
            super.onUpdate();
            cyclesLeft--;
            const changed = this._parentQuery.stream({
                read: {parentTransform: ParentTransform},
            }, {
                filterLastUpdated: this.lastUpdateStamp,
            }).hasAny();
            if (!changed) {
                return;
            }
            this.updateLastUpdateStamp();
        }
        while (cyclesLeft > 0)

    }
}