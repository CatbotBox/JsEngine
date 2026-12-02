import type {Input, InputAction} from "../input/input";
import type {InputMap, InputMapAction} from "../input/inputMap";

const NO_ACTIONS = 0;
const UNBOUND_ACTION_COUNT = -1;

export class InputMapActionOrder {
    private input: Input | undefined;
    private map: InputMap | undefined;
    private actions: readonly InputMapAction[] | undefined;
    private boundActionCount = UNBOUND_ACTION_COUNT;
    private handles = new Int32Array(NO_ACTIONS);
    private _count = NO_ACTIONS;

    public get count(): number {
        return this._count;
    }

    public handleAt(mapIndex: number): InputAction {
        return this.handles[mapIndex] as InputAction;
    }

    public bind(input: Input, map: InputMap | undefined): void {
        const actions = map?.actions;
        if (input === this.input && map === this.map && actions === this.actions && input.actionCount === this.boundActionCount) return;
        this.input = input;
        this.map = map;
        this.actions = actions;
        if (map === undefined || actions === undefined) {
            this._count = NO_ACTIONS;
            this.boundActionCount = input.actionCount;
            return;
        }
        input.useInputMap(map);
        if (this.handles.length < actions.length) this.handles = new Int32Array(actions.length);
        for (let i = 0; i < actions.length; i++) this.handles[i] = input.action(actions[i].name);
        this._count = actions.length;
        this.boundActionCount = input.actionCount;
    }
}
