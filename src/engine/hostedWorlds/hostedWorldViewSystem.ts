import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Input} from "../input/input";
import type {PointerButton} from "../input/pointerButton";
import {UiEvents} from "../ui/input/uiEvents";
import {UiFocus} from "../ui/input/uiFocus";
import {isBelowTrap} from "../ui/input/uiInputRoots";
import {UiInputSystemGroup} from "../ui/input/uiInputSystemGroup";
import {UiInteractable} from "../ui/input/uiInteractable";
import {UiKeyboardSystem} from "../ui/input/uiKeyboardSystem";
import {UiKeyHandlers} from "../ui/input/uiKeyHandlers";
import {UiRect} from "../ui/node/uiRect";
import {UiState} from "../ui/node/uiState";
import {NOT_IN_TREE, UiTreeIndex} from "../ui/node/uiTreeIndex";
import {HostedWorldInput} from "./hostedWorldInput";
import {HostedWorldInputQueue} from "./hostedWorldInputQueue";
import {HostedWorldView} from "./hostedWorldView";
import {hostedWorldViewArea} from "./hostedWorldViewArea";
import {HostedWorldViewKeys} from "./hostedWorldViewKeys";

interface ViewInput {
    readonly input: HostedWorldInput;
    readonly queue: HostedWorldInputQueue;
}

const VIEW_COMPONENTS = {read: {rect: UiRect, state: UiState, interactable: UiInteractable, view: HostedWorldView}};
const EVERY_VIEW = {includeEntity: true as const, includeDisabled: true};

export class HostedWorldViewSystem extends System {
    private readonly _views = this.createEntityQuery([UiRect, UiState, UiInteractable, HostedWorldView]);
    private readonly _inputs = new WeakMap<object, ViewInput>();
    private readonly _pressedButtons = new Set<PointerButton>();
    private _keys!: HostedWorldViewKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    protected override onCreate(): void {
        this._keys = new HostedWorldViewKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const resources = this.world.resources, tree = resources.tryGet(UiTreeIndex);
        const input = resources.getOrCreate(Input), keyboardOwner = input.focused ? this.keyboardOwner(tree) : NULL_ENTITY;
        this._views.stream(VIEW_COMPONENTS, EVERY_VIEW).consume(({entity, rect, state, interactable, view}) => {
            if (view.state !== "running") return;
            const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
            const {input: viewInput, queue} = this.inputOf(view);
            viewInput.forward({
                events: input.events,
                areaOrNone: node === NOT_IN_TREE ? undefined : hostedWorldViewArea(rect, tree!.scaleOf(node), view.frames),
                hovered: node !== NOT_IN_TREE && state.hovered,
                focused: entity === keyboardOwner,
                takesWheel: interactable.wheel,
                pressedButtons: this.pressedButtonsOf(entity),
                acceptedKeys: this._keys.accepted,
            }, queue);
            queue.deliver(view.child.resources.getOrCreate(Input), view.child.time.tickCount);
        });
        this._keys.accepted.clear();
    }

    private keyboardOwner(tree: UiTreeIndex | undefined): Entity {
        const resources = this.world.resources, focus = resources.tryGet(UiFocus);
        const node = focus === undefined ? NOT_IN_TREE : tree?.indexOf(focus.focused) ?? NOT_IN_TREE;
        if (node === NOT_IN_TREE || isBelowTrap(tree!, node, focus!.trap) || resources.tryGet(UiKeyHandlers)?.keyboardTaker !== undefined) return NULL_ENTITY;
        return focus!.focused;
    }

    private pressedButtonsOf(view: Entity): ReadonlySet<PointerButton> {
        const pressed = this._pressedButtons;
        pressed.clear();
        for (const {target, button} of this.world.resources.getOrCreate(UiEvents).of("press")) if (target === view) pressed.add(button);
        return pressed;
    }

    private inputOf(view: object): ViewInput {
        let viewInput = this._inputs.get(view);
        if (viewInput === undefined) this._inputs.set(view, viewInput = {input: new HostedWorldInput(), queue: new HostedWorldInputQueue()});
        return viewInput;
    }
}
