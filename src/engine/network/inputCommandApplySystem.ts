import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import type {EntityQuery} from "../core/entityQuery";
import {Unchanged} from "../core/entityQueryStream";
import {INCLUDING_DISABLED} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {Input} from "../input/input";
import {InputMap} from "../input/inputMap";
import type {DeepReadonly} from "../util/tokenUtils";
import {ActionInput} from "./actionInput";
import {GhostOwner} from "./ghostOwner";
import {InputCommandReader} from "./inputCommandCodec";
import type {InputCommandLayout} from "./inputCommandLayout";
import {InputMapActionOrder} from "./inputMapActionOrder";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkId} from "./networkId";
import {NetworkLinkState} from "./networkLink";
import {NetworkServer} from "./networkServer";
import type {NetworkServerConnection} from "./networkServer";
import type {ReplicatedComponentLayout} from "./replicationLayout";
import {releaseActionInput, releaseComponentInput, writeStagedActionInput, writeStagedComponentInput} from "./stagedInputs";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {GhostInterpolationSystem} from "./ghostInterpolationSystem";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {InputSystem} from "../input/inputSystem";
import {GcSystem} from "../core/gcSystem";
import type {SystemCtor} from "../core/system";

interface OwnedActionInputRow {
    readonly owner: DeepReadonly<GhostOwner>;
    readonly id: DeepReadonly<NetworkId>;
    readonly input: ActionInput;
}

interface OwnedComponentRow {
    readonly owner: DeepReadonly<GhostOwner>;
    readonly id: DeepReadonly<NetworkId>;
    readonly component: unknown;
}

interface OwnedComponentStream {
    readonly query: EntityQuery<[typeof GhostOwner, typeof NetworkId, ComponentType<Component>]>;
    readonly spec: {readonly read: {readonly owner: typeof GhostOwner, readonly id: typeof NetworkId}, readonly write: {readonly component: ComponentType<Component>}};
}

type WriteResult = typeof Unchanged | undefined;

const OWNED_ACTION_INPUT_ROWS = {read: {owner: GhostOwner, id: NetworkId}, write: {input: ActionInput}};
const NO_ACTIONS = 0;

export class InputCommandApplySystem extends System {
    private readonly ownedActionInputs = this.createEntityQuery([GhostOwner, NetworkId, ActionInput]);
    private readonly componentStreams = new Map<number, OwnedComponentStream>();
    private readonly order = new InputMapActionOrder();
    private readonly reader = new InputCommandReader();
    private server: NetworkServer | undefined;
    private component: ReplicatedComponentLayout | undefined;
    private handleCount = NO_ACTIONS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem, GhostReceiveSystem, GhostInterpolationSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, GcSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const server = resources.get(NetworkServer);
        const connections = server.connections;
        if (connections.length === 0) return;
        const tick = this.world.time.tickCount, layout = server.inputCommandLayout;
        for (let i = 0; i < connections.length; i++) this.stage(connections[i], tick, layout);
        const input = resources.getOrCreate(Input);
        this.order.bind(input, resources.tryGet(InputMap));
        this.handleCount = input.actionCount;
        this.server = server;
        this.ownedActionInputs.stream(OWNED_ACTION_INPUT_ROWS, INCLUDING_DISABLED).consume(this.applyActionInput);
        const components = layout.components;
        for (let c = 0; c < components.length; c++) {
            const {query, spec} = this.componentStreamOf(components[c]);
            this.component = components[c];
            query.stream(spec, INCLUDING_DISABLED).consume(this.applyComponent);
        }
        server.markInputsReleased();
        this.server = undefined;
        this.component = undefined;
    }

    private stage(connection: NetworkServerConnection, tick: number, layout: InputCommandLayout): void {
        if (connection.link.state !== NetworkLinkState.Open) return;
        try {
            connection.inputs.stageTick(tick, this.reader, layout);
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            connection.inputs.stage.clear();
            connection.link.closeWith(NetworkCloseReason.MalformedMessage, error.message);
        }
    }

    private readonly applyActionInput = ({owner, id, input}: OwnedActionInputRow): WriteResult => {
        const staged = this.server!.connectionWithId(owner.connectionId)?.inputs.stage.actionInputOf(id.id);
        if (staged === undefined) return this.server!.mustReleaseInputsOf(owner.connectionId) && releaseActionInput(input) ? undefined : Unchanged;
        return writeStagedActionInput(staged, input, this.order, this.handleCount) ? undefined : Unchanged;
    };

    private readonly applyComponent = ({owner, id, component}: OwnedComponentRow): WriteResult => {
        const layout = this.component!;
        const staged = this.server!.connectionWithId(owner.connectionId)?.inputs.stage.componentInputOf(layout.index, id.id);
        if (staged === undefined) {
            if (!this.server!.mustReleaseInputsOf(owner.connectionId)) return Unchanged;
            releaseComponentInput(layout, component as Component);
            return undefined;
        }
        writeStagedComponentInput(staged, layout, component as Component);
        return undefined;
    };

    private componentStreamOf(component: ReplicatedComponentLayout): OwnedComponentStream {
        const type = component.type;
        let stream = this.componentStreams.get(type.id);
        if (stream === undefined) {
            stream = {query: this.createEntityQuery([GhostOwner, NetworkId, type]), spec: {read: {owner: GhostOwner, id: NetworkId}, write: {component: type}}};
            this.componentStreams.set(type.id, stream);
        }
        return stream;
    }
}
