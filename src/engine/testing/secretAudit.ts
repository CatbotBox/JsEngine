import {ComponentType} from "../core";
import type {Component, Entity} from "../core";
import {GhostOwner, NO_GHOST_OWNER} from "../network/ghostOwner";
import {NetworkId} from "../network/networkId";
import {NetworkLinkState} from "../network/networkLink";
import type {NetworkLink} from "../network/networkLink";
import {NetworkMessageKind} from "../network/networkMessages";
import {IncomingParts} from "../network/privateParts";
import {PrivateViewers} from "../network/privateViewers";
import {decodedPrivateState, PrivateNews} from "../network/privateState";
import {plainRecordOf, writeRecordChange, writeWholeRecord} from "../network/privateValues";
import type {PlainValue} from "../network/privateValues";
import type {ReplicationLayout} from "../network/replicationLayout";
import type {ReplicationRig} from "./replicationRig";
import {Purse} from "./replicationComponents";
import {serverGhostsOf} from "./snapshotProbe";

const SECRET = /secret-\d+-/g;
const FLAGS_OFFSET = 1;
const FIRST_PART = 1;

interface Mirror {
    readonly link: NetworkLink;
    readonly purses: Map<number, Purse>;
    readonly parts: IncomingParts;
    begun: BegunNews;
}

interface OwnedPurse {
    readonly viewerIds: ReadonlySet<number>;
    readonly purse: PlainValue;
}

interface BegunNews {
    readonly truths: ReadonlyMap<number, OwnedPurse>;
    readonly allowed: readonly ReadonlySet<number>[];
}

interface Handed {
    readonly connectionId: number;
    readonly payload: Uint8Array;
}

export class SecretAudit {
    public audited = 0;
    public joined = 0;
    private readonly whole: Handed[] = [];
    private secrets = 0;
    private identified: readonly Entity[] = [];
    private readonly ownersBySecret = new Map<string, Set<number>>();
    private readonly mirrors = new Map<number, Mirror>();

    public constructor(private readonly rig: ReplicationRig, private readonly layout: ReplicationLayout) {
    }

    public newSecret(): string {
        return `secret-${this.secrets++}-`;
    }

    public noteOwners(identified: readonly Entity[]): void {
        this.identified = identified;
        for (const [, {viewerIds, purse}] of this.owned()) {
            for (const secret of JSON.stringify(purse).match(SECRET) ?? []) {
                const owners = this.ownersBySecret.get(secret) ?? new Set();
                this.ownersBySecret.set(secret, owners);
                for (const id of viewerIds) owners.add(id);
            }
        }
    }

    public audit(connectionId: number, payload: Uint8Array): void {
        if (payload[0] !== NetworkMessageKind.PrivateState) return;
        const link = this.rig.server.server.connectionWithId(connectionId)!.link, known = this.mirrors.get(connectionId), owned = this.owned(), isFirst = (payload[FLAGS_OFFSET] & FIRST_PART) !== 0;
        const mirror = known?.link === link ? known : {link, purses: new Map<number, Purse>(), parts: new IncomingParts(), begun: {truths: owned, allowed: []}};
        this.mirrors.set(connectionId, mirror);
        const allowedNow = new Set([...owned].filter(([, {viewerIds}]) => viewerIds.has(connectionId)).map(([ghostId]) => ghostId));
        mirror.begun = isFirst ? {truths: owned, allowed: [allowedNow]} : {...mirror.begun, allowed: [...mirror.begun.allowed, allowedNow]};
        const news = mirror.parts.newsWith(payload.subarray(1));
        if (news === undefined) return;
        if (!isFirst) this.joined++;
        this.whole.push({connectionId, payload: news});
        const told = new Map<number, Purse>();
        for (const {ghostId, component: {schema}, news: kind, value} of decodedPrivateState(news, this.layout.privateComponents)) {
            this.audited++;
            if (kind === PrivateNews.Forget) {
                mirror.purses.delete(ghostId);
                continue;
            }
            const truth = mirror.begun.truths.get(ghostId);
            if (truth === undefined || mirror.begun.allowed.some(allowed => !allowed.has(ghostId))) throw new Error(`connection ${connectionId} gets private state of ghost ${ghostId}, which only ${[...truth?.viewerIds ?? []].join(", ")} may see`);
            const purse = mirror.purses.get(ghostId) ?? new Purse();
            if (kind === PrivateNews.Change && !mirror.purses.has(ghostId)) throw new Error(`connection ${connectionId} gets news of kind ${kind} about ghost ${ghostId}`);
            if (kind === PrivateNews.Whole) writeWholeRecord(schema.fields, value, purse, schema.name);
            else writeRecordChange(schema.fields, value, purse, schema.name);
            mirror.purses.set(ghostId, purse);
            told.set(ghostId, purse);
        }
        for (const [ghostId, purse] of told) {
            const truth = mirror.begun.truths.get(ghostId)!.purse;
            if (mirror.purses.has(ghostId) && JSON.stringify(this.plain(purse)) !== JSON.stringify(truth)) throw new Error(`connection ${connectionId} now has ${JSON.stringify(purse)} for ghost ${ghostId} instead of ${JSON.stringify(truth)}`);
        }
    }

    public leaksIn(handed: readonly Handed[]): string[] {
        return [...handed, ...this.whole].flatMap(({connectionId, payload}) => (Buffer.from(payload).toString("latin1").match(SECRET) ?? [])
            .filter(secret => this.ownersBySecret.get(secret)?.has(connectionId) !== true).map(secret => `${secret} went to connection ${connectionId}`));
    }

    public differencesAtRest(): string[] {
        const ghosts = serverGhostsOf(this.rig), owned = this.owned(), {connections} = this.rig.server.server;
        return connections.filter(({link}) => link.state === NetworkLinkState.Open).flatMap(({id, link}) => {
            const expected = [...owned].filter(([ghostId, {viewerIds}]) => viewerIds.has(id) && ghosts.connectionGhostOf(id, ghostId) !== undefined).map(([ghostId, {purse}]) => `${ghostId} ${JSON.stringify(purse)}`).sort();
            const mirror = this.mirrors.get(id), held = mirror?.link === link ? [...mirror.purses].map(([ghostId, purse]) => `${ghostId} ${JSON.stringify(this.plain(purse))}`).sort() : [];
            return expected.join("\n") === held.join("\n") ? [] : [`connection ${id} holds ${held.join(", ")} instead of ${expected.join(", ")}`];
        });
    }

    private plain(purse: Component): PlainValue {
        return plainRecordOf(this.layout.privateComponents.find(({schema}) => schema.ctor === Purse)!.schema.fields, purse as unknown as Record<string, unknown>, "Purse");
    }

    private owned(): Map<number, OwnedPurse> {
        const {entityManager, resources} = this.rig.server.world, owned = new Map<number, OwnedPurse>(), viewers = resources.getOrCreate(PrivateViewers), type = ComponentType.of(Purse);
        for (const entity of this.identified) {
            if (!entityManager.exists(entity)) continue;
            const id = entityManager.getComponent<NetworkId>(entity, NetworkId)?.id, ownerId = entityManager.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId ?? NO_GHOST_OWNER, purse = entityManager.getComponent<Purse>(entity, Purse);
            const viewerIds = new Set(this.rig.server.server.connections.filter(connection => connection.id === ownerId || viewers.isShown(connection, entity, type)).map(connection => connection.id));
            if (id !== undefined && viewerIds.size > 0 && purse !== undefined) owned.set(id, {viewerIds, purse: this.plain(purse)});
        }
        return owned;
    }
}
