import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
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
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {GhostSendSystem} from "./ghostSendSystem";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {NetworkClient} from "./networkClient";
import {NetworkId} from "./networkId";
import {NetworkServer} from "./networkServer";
import type {NetworkServerConnection} from "./networkServer";
import type {PrivateComponentLayout} from "./privateLayout";
import {IncomingParts} from "./privateParts";
import {decodedPrivateState, PrivateNews} from "./privateState";
import type {PrivateEntry} from "./privateState";
import {plainRecordOf, writeRecordChange, writeWholeRecord} from "./privateValues";
import {PrivateViewers} from "./privateViewers";
import {ReceivedPrivateState} from "./receivedPrivateState";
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
        const {resources, time, loopTiming} = this.world, server = resources.get(NetworkServer), {privateComponents} = server.replicationLayout;
        if (privateComponents.length === 0) return;
        const state = resources.getOrCreate(ServerPrivateState), viewers = resources.getOrCreate(PrivateViewers);
        viewers.keepOnly(id => server.connectionWithId(id) !== undefined);
        state.begin(server.connections, time.tickCount, Math.max(EVERY_TICK, Math.round(MS_PER_SECOND / loopTiming.tickDeltaMs / UPDATES_PER_SECOND)), viewers);
        for (const connection of server.connections) if (state.entriesBeingSentTo(connection.id).some(entry => !this.maySee(connection, entry))) state.giveUpSending(connection.id);
        this.showToOwners(state, privateComponents);
        for (const connection of server.connections) if (state.isDueFor(connection.id)) this.showToViewer(connection, state, privateComponents);
        for (const connection of server.connections) {
            if (state.isDueFor(connection.id)) state.finishRound(connection.id);
            const part = state.nextPartFor(connection);
            if (part !== undefined) server.sendPrivatePart(connection, part);
        }
    }

    private showToOwners(state: ServerPrivateState, components: readonly PrivateComponentLayout[]): void {
        const ghosts = this.world.resources.getOrCreate(ServerGhosts);
        for (const component of components) {
            const {query, spec} = this.streamOf(component);
            query.stream(spec, INCLUDING_DISABLED).consume(({owner, id, component: instance}) => {
                const serial = state.ownerSerialOf(id.id, component, owner.connectionId);
                if (state.isDueFor(owner.connectionId) && ghosts.connectionGhostOf(owner.connectionId, id.id) !== undefined) state.show(owner.connectionId, id.id, component, instance as Component, serial);
            });
        }
    }

    private showToViewer(connection: NetworkServerConnection, state: ServerPrivateState, components: readonly PrivateComponentLayout[]): void {
        const {entityManager, resources} = this.world, ghosts = resources.getOrCreate(ServerGhosts);
        for (const {entity, type, serial} of resources.getOrCreate(PrivateViewers).viewsOf(connection)) {
            if (!entityManager.exists(entity) || this.ownerOf(entity) === connection.id) continue;
            const ghostId = entityManager.getComponent<NetworkId>(entity, NetworkId)?.id, instance = entityManager.getComponent<Component>(entity, type), component = components.find(each => each.type.id === type.id);
            if (ghostId !== undefined && instance !== undefined && component !== undefined && ghosts.connectionGhostOf(connection.id, ghostId) !== undefined) state.show(connection.id, ghostId, component, instance, serial);
        }
    }

    private maySee(connection: NetworkServerConnection, {ghostId, component: {type}, news}: PrivateEntry): boolean {
        if (news === PrivateNews.Forget) return true;
        const {entityManager, resources} = this.world, ghosts = resources.getOrCreate(ServerGhosts), entity = ghosts.ghostWithId(ghostId)?.entity;
        if (entity === undefined || !entityManager.exists(entity) || ghosts.connectionGhostOf(connection.id, ghostId) === undefined || entityManager.getComponent<Component>(entity, type) === undefined) return false;
        return this.ownerOf(entity) === connection.id || resources.getOrCreate(PrivateViewers).isShown(connection, entity, type);
    }

    private ownerOf(entity: Entity): number {
        return this.world.entityManager.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId ?? NO_GHOST_OWNER;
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
    private readonly parts = new IncomingParts();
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
        const client = this.world.resources.get(NetworkClient), ghosts = this.world.resources.tryGet(ClientGhosts), received = this.world.resources.getOrCreate(ReceivedPrivateState);
        if (client.session !== this.session) {
            this.waiting.length = 0;
            this.parts.clear();
            received.clear();
        }
        this.session = client.session;
        try {
            for (const payload of client.receivedPrivateState) {
                const news = this.parts.newsWith(payload);
                if (news !== undefined) this.waiting.push(...decodedPrivateState(news, client.replicationLayout.privateComponents));
            }
            if (ghosts === undefined) return;
            while (this.waiting.length > 0 && this.isTaken(this.waiting[0], ghosts, received)) this.waiting.shift();
            received.keepOnly(ghostId => ghosts.ghostWithId(ghostId) !== undefined);
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            client.closeWithMalformedMessage(error.message);
        }
    }

    private isTaken({ghostId, component: {schema, type}, news, value}: PrivateEntry, ghosts: ClientGhosts, received: ReceivedPrivateState): boolean {
        const {entityManager} = this.world, ghost = ghosts.ghostWithId(ghostId);
        if (ghost === undefined || !ghost.isSpawned) return true;
        if (!entityManager.exists(ghost.root)) return false;
        const known = entityManager.getComponent<Component>(ghost.root, type);
        if (news === PrivateNews.Forget) {
            received.forget(ghostId, type);
            if (known !== undefined) writeWholeRecord(schema.fields, plainRecordOf(schema.fields, schema.create() as unknown as Record<string, unknown>, schema.name), known, schema.name);
            return true;
        }
        const instance = known ?? schema.create();
        if (news === PrivateNews.Whole) writeWholeRecord(schema.fields, value, instance, schema.name);
        else writeRecordChange(schema.fields, value, instance, schema.name);
        if (known === undefined) entityManager.addComponent(ghost.root, instance);
        received.note(ghostId, type);
        return true;
    }
}
