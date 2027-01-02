import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import type {EntityQuery} from "../core/entityQuery";
import {INCLUDING_DISABLED} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {MS_PER_SECOND} from "../math/units";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {ClientGhosts} from "./clientGhosts";
import {GhostInterpolationSystem} from "./ghostInterpolationSystem";
import {GhostOwner} from "./ghostOwner";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {GhostSendSystem} from "./ghostSendSystem";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {NetworkClient} from "./networkClient";
import {NetworkId} from "./networkId";
import {NetworkServer} from "./networkServer";
import type {PrivateComponentLayout} from "./privateLayout";
import {decodedPrivateState, PrivateNews} from "./privateState";
import type {PrivateEntry} from "./privateState";
import {plainRecordOf, writeRecordChange, writeWholeRecord} from "./privateValues";
import {ServerGhosts} from "./serverGhosts";
import {ServerPrivateState} from "./serverPrivateState";

const UPDATES_PER_SECOND = 10;
const EVERY_TICK = 1;

interface OwnedStream {
    readonly query: EntityQuery<[typeof GhostOwner, typeof NetworkId, ComponentType<Component>]>;
    readonly spec: {readonly read: {readonly owner: typeof GhostOwner, readonly id: typeof NetworkId, readonly component: ComponentType<Component>}};
}

export class PrivateSendSystem extends System {
    private readonly streams = new Map<number, OwnedStream>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [GhostSendSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const {resources, time, loopTiming} = this.world, server = resources.get(NetworkServer), components = server.replicationLayout.privateComponents;
        if (components.length === 0) return;
        const state = resources.getOrCreate(ServerPrivateState), ghosts = resources.getOrCreate(ServerGhosts);
        state.begin(server.connections, time.tickCount, Math.max(EVERY_TICK, Math.round(MS_PER_SECOND / loopTiming.tickDeltaMs / UPDATES_PER_SECOND)));
        for (const component of components) {
            const {query, spec} = this.streamOf(component);
            query.stream(spec, INCLUDING_DISABLED).consume(({owner, id, component: instance}) => {
                if (state.isDueFor(owner.connectionId) && ghosts.connectionGhostOf(owner.connectionId, id.id) !== undefined) state.show(owner.connectionId, id.id, component, instance as Component);
            });
        }
        for (const {id} of server.connections) if (state.isDueFor(id)) state.tellAgain(id, server.unsentPrivateState(id, state.takeNewsFor(id)));
    }

    private streamOf({type}: PrivateComponentLayout): OwnedStream {
        let stream = this.streams.get(type.id);
        if (stream === undefined) {
            stream = {query: this.createEntityQuery([GhostOwner, NetworkId, type]), spec: {read: {owner: GhostOwner, id: NetworkId, component: type}}};
            this.streams.set(type.id, stream);
        }
        return stream;
    }
}

export class PrivateReceiveSystem extends System {
    private readonly waiting: PrivateEntry[] = [];
    private session = 0;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [GhostReceiveSystem, GhostInterpolationSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient), ghosts = this.world.resources.tryGet(ClientGhosts);
        if (client.session !== this.session) this.waiting.length = 0;
        this.session = client.session;
        try {
            for (const payload of client.receivedPrivateState) this.waiting.push(...decodedPrivateState(payload, client.replicationLayout.privateComponents));
            while (this.waiting.length > 0 && ghosts !== undefined && this.isTaken(this.waiting[0], ghosts)) this.waiting.shift();
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            client.closeWithMalformedMessage(error.message);
        }
    }

    private isTaken({ghostId, component: {schema, type}, news, value}: PrivateEntry, ghosts: ClientGhosts): boolean {
        const {entityManager} = this.world, ghost = ghosts.ghostWithId(ghostId);
        if (ghost === undefined || !ghost.isSpawned) return true;
        if (!entityManager.exists(ghost.root)) return false;
        const known = entityManager.getComponent<Component>(ghost.root, type);
        if (news === PrivateNews.Forget) {
            if (known !== undefined) writeWholeRecord(schema.fields, plainRecordOf(schema.fields, schema.create() as unknown as Record<string, unknown>, schema.name), known, schema.name);
            return true;
        }
        const instance = known ?? schema.create();
        if (news === PrivateNews.Whole) writeWholeRecord(schema.fields, value, instance, schema.name);
        else writeRecordChange(schema.fields, value, instance, schema.name);
        if (known === undefined) entityManager.addComponent(ghost.root, instance);
        return true;
    }
}
