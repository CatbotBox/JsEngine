import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import type {EntityQuery} from "../core/entityQuery";
import {INCLUDING_DISABLED} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {Input} from "../input/input";
import {InputMap} from "../input/inputMap";
import type {DeepReadonly} from "../util/tokenUtils";
import {ActionInput} from "./actionInput";
import type {ReadonlyActionInput} from "./actionInput";
import {ClientGhosts, isProvisionalGhostId} from "./clientGhosts";
import {ClientInputCommands} from "./clientInputCommands";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {InputCommandWriter} from "./inputCommandCodec";
import type {InputCommandLayout} from "./inputCommandLayout";
import {InputMapActionOrder} from "./inputMapActionOrder";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {NetworkId} from "./networkId";
import {NetworkStats} from "./networkStats";
import type {ReplicatedComponentLayout} from "./replicationLayout";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {SystemCtor} from "../core/system";

interface OwnedActionInputRow {
    readonly owner: DeepReadonly<GhostOwner>;
    readonly id: DeepReadonly<NetworkId>;
    readonly input: ReadonlyActionInput;
}

interface OwnedComponentRow {
    readonly owner: DeepReadonly<GhostOwner>;
    readonly id: DeepReadonly<NetworkId>;
    readonly component: unknown;
}

interface OwnedComponentStream {
    readonly query: EntityQuery<[typeof GhostOwner, typeof NetworkId, ComponentType<Component>]>;
    readonly spec: {readonly read: {readonly owner: typeof GhostOwner, readonly id: typeof NetworkId, readonly component: ComponentType<Component>}};
}

const OWNED_ACTION_INPUT_ROWS = {read: {owner: GhostOwner, id: NetworkId, input: ActionInput}};
const NO_SECTIONS = 0;
const ONE_SECTION = 1;
const NO_ENTRIES = 0;

export class InputCommandSendSystem extends System {
    private readonly ownedActionInputs = this.createEntityQuery([GhostOwner, NetworkId, ActionInput]);
    private readonly componentStreams = new Map<number, OwnedComponentStream>();
    private readonly order = new InputMapActionOrder();
    private readonly writer = new InputCommandWriter();
    private readonly actionInputIds: number[] = [];
    private readonly actionInputs: ReadonlyActionInput[] = [];
    private componentIds: number[][] = [];
    private componentInstances: Component[][] = [];
    private collectedIds: number[] | undefined;
    private collectedInstances: Component[] | undefined;
    private localOwner = NO_GHOST_OWNER;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const client = resources.get(NetworkClient);
        const commands = resources.getOrCreate(ClientInputCommands);
        if (commands.session !== client.session) commands.reset(client.connectionId, client.session);
        const reports = client.receivedSnapshotMessages;
        for (let i = 0; i < reports.length; i++) commands.receiveReport(reports[i].reportedInputTick, reports[i].inputMarginTicks, reports[i].lateInputCount);
        const ghosts = resources.tryGet(ClientGhosts);
        if (client.state === NetworkClientState.Connected && ghosts !== undefined && ghosts.hasServerTick) {
            if (commands.isSendDue) this.send(client, commands, ghosts);
            commands.advance(ghosts.newestServerTick, client.roundTripMs, this.world.loopTiming.tickDeltaMs);
        }
        const stats = resources.getOrCreate(NetworkStats);
        stats.inputMarginTicks = commands.inputMarginTicks;
        stats.lateInputCount = commands.lateInputCount;
    }

    private send(client: NetworkClient, commands: ClientInputCommands, ghosts: ClientGhosts): void {
        const resources = this.world.resources;
        const layout = client.inputCommandLayout, tick = commands.predictedTick;
        this.order.bind(resources.getOrCreate(Input), resources.tryGet(InputMap));
        this.localOwner = client.connectionId;
        const sectionCount = this.collect(layout);
        if (sectionCount !== NO_SECTIONS || commands.wasViewTickReadAt(tick)) {
            const viewTick = ghosts.viewTick;
            const body = this.write(layout, tick, ghosts.newestServerTick, viewTick, sectionCount);
            if (client.sendInputCommands(body)) commands.recordSent(tick, body, viewTick);
        }
        this.release();
    }

    private collect(layout: InputCommandLayout): number {
        this.ownedActionInputs.stream(OWNED_ACTION_INPUT_ROWS, INCLUDING_DISABLED).consume(this.collectActionInput);
        let sectionCount = this.actionInputIds.length === NO_ENTRIES ? NO_SECTIONS : ONE_SECTION;
        const components = layout.components;
        this.sizeComponentLists(components.length);
        for (let c = 0; c < components.length; c++) {
            const {query, spec} = this.componentStreamOf(components[c]);
            this.collectedIds = this.componentIds[c];
            this.collectedInstances = this.componentInstances[c];
            query.stream(spec, INCLUDING_DISABLED).consume(this.collectComponent);
            if (this.componentIds[c].length !== NO_ENTRIES) sectionCount++;
        }
        this.collectedIds = undefined;
        this.collectedInstances = undefined;
        return sectionCount;
    }

    private write(layout: InputCommandLayout, tick: number, ackedSnapshotTick: number, viewTick: number, sectionCount: number): Uint8Array {
        const writer = this.writer, order = this.order, ids = this.actionInputIds, inputs = this.actionInputs;
        writer.begin(tick, ackedSnapshotTick, viewTick, sectionCount);
        if (ids.length !== NO_ENTRIES) {
            writer.actionInputSection(order.count, ids.length);
            for (let i = 0; i < ids.length; i++) writer.actionInput(ids[i], inputs[i], order);
        }
        const components = layout.components;
        for (let c = 0; c < components.length; c++) {
            const componentIds = this.componentIds[c], instances = this.componentInstances[c];
            if (componentIds.length === NO_ENTRIES) continue;
            writer.componentSection(components[c], componentIds.length);
            for (let i = 0; i < componentIds.length; i++) writer.component(componentIds[i], components[c], instances[i]);
        }
        return writer.finish();
    }

    private release(): void {
        this.actionInputIds.length = NO_ENTRIES;
        this.actionInputs.length = NO_ENTRIES;
        for (let c = 0; c < this.componentIds.length; c++) {
            this.componentIds[c].length = NO_ENTRIES;
            this.componentInstances[c].length = NO_ENTRIES;
        }
    }

    private readonly collectActionInput = ({owner, id, input}: OwnedActionInputRow): void => {
        if (owner.connectionId !== this.localOwner || isProvisionalGhostId(id.id)) return;
        this.actionInputIds.push(id.id);
        this.actionInputs.push(input);
    };

    private readonly collectComponent = ({owner, id, component}: OwnedComponentRow): void => {
        if (owner.connectionId !== this.localOwner || isProvisionalGhostId(id.id)) return;
        this.collectedIds!.push(id.id);
        this.collectedInstances!.push(component as Component);
    };

    private sizeComponentLists(count: number): void {
        while (this.componentIds.length < count) {
            this.componentIds.push([]);
            this.componentInstances.push([]);
        }
    }

    private componentStreamOf(component: ReplicatedComponentLayout): OwnedComponentStream {
        const type = component.type;
        let stream = this.componentStreams.get(type.id);
        if (stream === undefined) {
            stream = {query: this.createEntityQuery([GhostOwner, NetworkId, type]), spec: {read: {owner: GhostOwner, id: NetworkId, component: type}}};
            this.componentStreams.set(type.id, stream);
        }
        return stream;
    }
}
