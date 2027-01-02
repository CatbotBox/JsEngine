import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, ActionInputSystem, GhostOwner, localGhostOwnerOf} from "@jsengine/engine/network";
import {openScreenOf} from "./openScreen";
import {ScreenName} from "./screenNames";

const INPUT_ROWS = {read: {owner: GhostOwner}, write: {input: ActionInput}};
const RELEASED = 0;

export class StandStillSystem extends System {
    private readonly _inputs = this.createEntityQuery([ActionInput, GhostOwner]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [ActionInputSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup];
    }

    public onUpdate(): void {
        if (!openScreenOf(this.world).is(ScreenName.Bag)) return;
        const own = localGhostOwnerOf(this.world);
        this._inputs.stream(INPUT_ROWS).consume(({owner, input}) => {
            if (owner.connectionId !== own) return Unchanged;
            input.held.fill(RELEASED);
            input.values.fill(RELEASED);
            return undefined;
        });
    }
}
