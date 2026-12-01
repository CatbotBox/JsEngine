import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {Input} from "../input/input";
import type {InputAction} from "../input/input";
import {InputMap} from "../input/inputMap";
import type {DeepReadonly} from "../util/tokenUtils";
import {ACTION_HELD, ACTION_NOT_HELD, ActionInput, quantizedActionValue, sizeActionInput} from "./actionInput";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {InputMapActionOrder} from "./inputMapActionOrder";
import {localGhostOwnerOf} from "./localGhostOwner";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {GamepadInputSystem} from "../input/gamepadInputSystem";
import {GhostInterpolationSystem} from "./ghostInterpolationSystem";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {InputCommandApplySystem} from "./inputCommandApplySystem";
import {InputSystem} from "../input/inputSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {UiInputSystemGroup} from "../ui/uiInputSystemGroup";
import type {SystemCtor} from "../core/system";

interface LocalInputRow {
    readonly input: ActionInput;
    readonly owner: DeepReadonly<GhostOwner> | undefined;
}

const LOCAL_INPUT_ROWS = {write: {input: ActionInput}, optional: {owner: GhostOwner}};
const INCLUDING_DISABLED: EntityStreamOptions = {includeDisabled: true};
const NO_ACTIONS = 0;

export class ActionInputSystem extends System {
    private readonly inputs = this.createEntityQuery([ActionInput]);
    private readonly order = new InputMapActionOrder();
    private held = new Uint8Array(NO_ACTIONS);
    private values = new Uint8Array(NO_ACTIONS);
    private actionCount = NO_ACTIONS;
    private localOwner = NO_GHOST_OWNER;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem, UiInputSystemGroup, GamepadInputSystem, GhostReceiveSystem, GhostInterpolationSystem, InputCommandApplySystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, SimulationSystemGroup];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.inputs);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const input = resources.getOrCreate(Input);
        this.order.bind(input, resources.tryGet(InputMap));
        this.sample(input);
        this.localOwner = localGhostOwnerOf(this.world);
        this.inputs.stream(LOCAL_INPUT_ROWS, INCLUDING_DISABLED).consume(this.fill);
    }

    private sample(input: Input): void {
        const count = input.actionCount;
        if (this.held.length < count) {
            this.held = new Uint8Array(count);
            this.values = new Uint8Array(count);
        }
        const held = this.held, values = this.values;
        for (let i = 0; i < count; i++) {
            const action = i as InputAction;
            held[i] = input.actionHeld(action) ? ACTION_HELD : ACTION_NOT_HELD;
            values[i] = quantizedActionValue(input.actionValue(action));
        }
        this.actionCount = count;
    }

    private readonly fill = ({input, owner}: LocalInputRow): typeof Unchanged | undefined => {
        if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this.localOwner) return Unchanged;
        const count = this.actionCount, held = this.held, values = this.values;
        let changed = input.held.length !== count;
        sizeActionInput(input, count);
        for (let i = 0; i < count; i++) {
            if (input.held[i] === held[i] && input.values[i] === values[i]) continue;
            input.held[i] = held[i];
            input.values[i] = values[i];
            changed = true;
        }
        return changed ? undefined : Unchanged;
    };
}
