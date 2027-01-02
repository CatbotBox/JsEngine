import type {Component} from "../core/component";
import {Resource} from "../core/resource";
import type {NetworkLink} from "./networkLink";
import {NetworkLinkState} from "./networkLink";
import type {NetworkServerConnection} from "./networkServer";
import type {PrivateComponentLayout} from "./privateLayout";
import {PrivateNews} from "./privateState";
import type {PrivateEntry} from "./privateState";
import {plainRecordOf, takeRecordChange, UNCHANGED} from "./privateValues";
import type {PlainValue} from "./privateValues";

type PlainRecord = {[key: string]: PlainValue};

interface SentState {
    readonly ghostId: number;
    readonly component: PrivateComponentLayout;
    known: PlainRecord | undefined;
    seenRound: number;
}

interface OwnerState {
    readonly link: NetworkLink;
    readonly sent: Map<string, SentState>;
    readonly news: PrivateEntry[];
    round: number;
    seenTick: number;
    isDue: boolean;
}

const FIRST_ROUND = 0;
const NOT_KNOWN = undefined;

function keyOf(ghostId: number, {index}: PrivateComponentLayout): string {
    return `${ghostId} ${index}`;
}

export class ServerPrivateState extends Resource {
    private readonly owners = new Map<number, OwnerState>();

    public begin(connections: readonly NetworkServerConnection[], tick: number, ticksBetween: number): void {
        for (const {id, link} of connections) {
            let owner = this.owners.get(id);
            if (owner?.link !== link) this.owners.set(id, owner = {link, sent: new Map(), news: [], round: FIRST_ROUND, seenTick: tick, isDue: false});
            owner.seenTick = tick;
            owner.isDue = link.state === NetworkLinkState.Open && (id + tick) % ticksBetween === 0;
            if (owner.isDue) owner.round++;
        }
        for (const [id, {seenTick}] of this.owners) if (seenTick !== tick) this.owners.delete(id);
    }

    public isDueFor(connectionId: number): boolean {
        return this.owners.get(connectionId)?.isDue === true;
    }

    public show(connectionId: number, ghostId: number, component: PrivateComponentLayout, instance: Component): void {
        const owner = this.owners.get(connectionId)!, key = keyOf(ghostId, component), {schema} = component, sent = owner.sent.get(key), record = instance as unknown as Record<string, unknown>;
        if (sent?.known === undefined) {
            const known = plainRecordOf(schema.fields, record, schema.name);
            owner.sent.set(key, {ghostId, component, known, seenRound: owner.round});
            owner.news.push({ghostId, component, news: PrivateNews.Whole, value: structuredClone(known)});
            return;
        }
        sent.seenRound = owner.round;
        const change = takeRecordChange(schema.fields, record, sent.known, schema.name);
        if (change !== UNCHANGED) owner.news.push({ghostId, component, news: PrivateNews.Change, value: change});
    }

    public takeNewsFor(connectionId: number): readonly PrivateEntry[] {
        const owner = this.owners.get(connectionId)!;
        for (const [key, {ghostId, component, seenRound}] of owner.sent) {
            if (seenRound === owner.round) continue;
            owner.sent.delete(key);
            owner.news.push({ghostId, component, news: PrivateNews.Forget, value: null});
        }
        return owner.news.splice(0);
    }

    public tellAgain(connectionId: number, unsent: readonly PrivateEntry[]): void {
        const {sent} = this.owners.get(connectionId)!;
        for (const {ghostId, component} of unsent) {
            const key = keyOf(ghostId, component), {seenRound} = sent.get(key) ?? {seenRound: FIRST_ROUND};
            sent.set(key, {ghostId, component, known: NOT_KNOWN, seenRound});
        }
    }
}
