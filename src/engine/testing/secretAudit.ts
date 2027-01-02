import type {Component, Entity} from "../core";
import {GhostOwner, NO_GHOST_OWNER} from "../network/ghostOwner";
import {NetworkId} from "../network/networkId";
import {NetworkLinkState} from "../network/networkLink";
import type {NetworkLink} from "../network/networkLink";
import {NetworkMessageKind} from "../network/networkMessages";
import {decodedPrivateState, PrivateNews} from "../network/privateState";
import {plainRecordOf, writeRecordChange, writeWholeRecord} from "../network/privateValues";
import type {PlainValue} from "../network/privateValues";
import type {ReplicationLayout} from "../network/replicationLayout";
import type {ReplicationRig} from "./replicationRig";
import {Purse} from "./replicationComponents";
import {serverGhostsOf} from "./snapshotProbe";

const SECRET = /secret-\d+-/g;

interface Mirror {
    readonly link: NetworkLink;
    readonly purses: Map<number, Purse>;
}

interface Handed {
    readonly connectionId: number;
    readonly payload: Uint8Array;
}

export class SecretAudit {
    public audited = 0;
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
        for (const [, {ownerId, purse}] of this.owned()) {
            for (const secret of JSON.stringify(purse).match(SECRET) ?? []) {
                const owners = this.ownersBySecret.get(secret) ?? new Set();
                this.ownersBySecret.set(secret, owners.add(ownerId));
            }
        }
    }

    public audit(connectionId: number, payload: Uint8Array): void {
        if (payload[0] !== NetworkMessageKind.PrivateState) return;
        const link = this.rig.server.server.connectionWithId(connectionId)!.link, known = this.mirrors.get(connectionId), mirror = known?.link === link ? known : {link, purses: new Map<number, Purse>()};
        this.mirrors.set(connectionId, mirror);
        const owned = this.owned();
        for (const {ghostId, component: {schema}, news, value} of decodedPrivateState(payload.subarray(1), this.layout.privateComponents)) {
            this.audited++;
            if (news === PrivateNews.Forget) {
                mirror.purses.delete(ghostId);
                continue;
            }
            const truth = owned.get(ghostId);
            if (truth?.ownerId !== connectionId) throw new Error(`connection ${connectionId} gets private state of ghost ${ghostId}, which belongs to ${truth?.ownerId}`);
            const purse = mirror.purses.get(ghostId) ?? new Purse();
            if (news === PrivateNews.Change && !mirror.purses.has(ghostId)) throw new Error(`connection ${connectionId} gets news of kind ${news} about ghost ${ghostId}`);
            if (news === PrivateNews.Whole) writeWholeRecord(schema.fields, value, purse, schema.name);
            else writeRecordChange(schema.fields, value, purse, schema.name);
            mirror.purses.set(ghostId, purse);
            if (JSON.stringify(this.plain(purse)) !== JSON.stringify(truth.purse)) throw new Error(`connection ${connectionId} now has ${JSON.stringify(purse)} for ghost ${ghostId} instead of ${JSON.stringify(truth.purse)}`);
        }
    }

    public leaksIn(handed: readonly Handed[]): string[] {
        return handed.flatMap(({connectionId, payload}) => (Buffer.from(payload).toString("latin1").match(SECRET) ?? [])
            .filter(secret => this.ownersBySecret.get(secret)?.has(connectionId) !== true).map(secret => `${secret} went to connection ${connectionId}`));
    }

    public differencesAtRest(): string[] {
        const ghosts = serverGhostsOf(this.rig), owned = this.owned(), {connections} = this.rig.server.server;
        return connections.filter(({link}) => link.state === NetworkLinkState.Open).flatMap(({id, link}) => {
            const expected = [...owned].filter(([ghostId, {ownerId}]) => ownerId === id && ghosts.connectionGhostOf(id, ghostId) !== undefined).map(([ghostId, {purse}]) => `${ghostId} ${JSON.stringify(purse)}`).sort();
            const mirror = this.mirrors.get(id), held = mirror?.link === link ? [...mirror.purses].map(([ghostId, purse]) => `${ghostId} ${JSON.stringify(this.plain(purse))}`).sort() : [];
            return expected.join("\n") === held.join("\n") ? [] : [`connection ${id} holds ${held.join(", ")} instead of ${expected.join(", ")}`];
        });
    }

    private plain(purse: Component): PlainValue {
        return plainRecordOf(this.layout.privateComponents.find(({schema}) => schema.ctor === Purse)!.schema.fields, purse as unknown as Record<string, unknown>, "Purse");
    }

    private owned(): Map<number, {readonly ownerId: number, readonly purse: PlainValue}> {
        const {entityManager} = this.rig.server.world, owned = new Map<number, {readonly ownerId: number, readonly purse: PlainValue}>();
        for (const entity of this.identified) {
            const id = entityManager.getComponent<NetworkId>(entity, NetworkId)?.id, ownerId = entityManager.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId ?? NO_GHOST_OWNER, purse = entityManager.getComponent<Purse>(entity, Purse);
            if (id !== undefined && ownerId !== NO_GHOST_OWNER && purse !== undefined) owned.set(id, {ownerId, purse: this.plain(purse)});
        }
        return owned;
    }
}
