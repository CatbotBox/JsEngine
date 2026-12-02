import {System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {Children} from "../../translation/children";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const NOT_A_CHILD = -1;

function hasEveryPart(children: Readonly<Children>, parts: readonly (readonly Entity[])[]): boolean {
    return parts.every(list => list.every(part => children.indexOf(part) !== NOT_A_CHILD));
}

function orderedParts(state: Readonly<UiVectorFieldState>): Entity[] {
    const ordered: Entity[] = [];
    for (let axis = 0; axis < state.values.length; axis++) {
        ordered.push(state.labels[axis], state.values[axis]);
        if (axis < state.units.length) ordered.push(state.units[axis]);
    }
    return ordered;
}

export class UiVectorFieldOrderSystem extends System {
    private readonly _fields = this.createEntityQuery([UiVectorFieldState, Children]);
    private readonly _changedFields = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
    }

    onUpdate() {
        this._changedFields.filterLastUpdated = this.lastUpdateStamp;
        this._fields.stream({read: {state: UiVectorFieldState}, write: {children: Children}}, this._changedFields).consume(({state, children}) => {
            if (!hasEveryPart(children, [state.labels, state.values, state.units])) return Unchanged;
            const ordered = orderedParts(state);
            let moved = false;
            for (let index = 0; index < ordered.length; index++) {
                if (children.indexOf(ordered[index]) === index) continue;
                children.moveChild(ordered[index], index);
                moved = true;
            }
            return moved ? undefined : Unchanged;
        });
    }
}
