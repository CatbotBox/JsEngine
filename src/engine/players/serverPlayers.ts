import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {PlayerProof} from "../network/clientIdentity";
import {NetworkRejectReason} from "../network/networkMessages";
import type {AdmittedPlayer, MoveCode, PlayerChallenge, ServerIdentity} from "../network/serverIdentity";
import {LimitedRequests} from "../online/limitedRequests";
import {MoveCodes} from "./moveCodes";
import {bytesOfHex, firstPlayerIdOf, hexOf, PLAYER_HASH_BYTES, PLAYER_NONCE_BYTES, playerTagOf, provesPlayer, randomBytes, sameBytes} from "./playerCredential";
import {MemoryPlayerKeyStore} from "./playerKeyStore";
import type {PlayerKeyRecord, PlayerKeyStore} from "./playerKeyStore";
import {playerSettingsOf} from "./playerSettings";
import type {PlayerSettings} from "./playerSettings";

const MS_PER_SECOND = 1000;
const MINUTE_MS = 60 * MS_PER_SECOND;
const MOVE_WINDOW_MS = 10 * MINUTE_MS;
const NEW_PLAYER_WINDOW_MS = 60 * MINUTE_MS;
const NO_MOVE_CODE = "";

export class PlayerKeyPlace extends Resource {
    public constructor(public readonly store: PlayerKeyStore = new MemoryPlayerKeyStore()) {
        super();
    }
}

export class ServerPlayers extends Resource implements ServerIdentity {
    public readonly rejoinMs: number;
    private readonly codes: MoveCodes;
    private readonly codeRequests: LimitedRequests;
    private readonly moveTries: LimitedRequests;
    private readonly newPlayers: LimitedRequests;

    public constructor(settings: PlayerSettings, private readonly storeNow: () => PlayerKeyStore, now: () => number) {
        super();
        this.rejoinMs = settings.rejoinSeconds * MS_PER_SECOND;
        this.codes = new MoveCodes(now, settings.moveCodeMinutes);
        this.codeRequests = new LimitedRequests({perClient: settings.moveCodesEachPlayer, total: Number.POSITIVE_INFINITY, windowMs: MOVE_WINDOW_MS}, now);
        this.moveTries = new LimitedRequests({perClient: settings.moveTriesEachAddress, total: settings.moveTriesInTotal, windowMs: MOVE_WINDOW_MS}, now);
        this.newPlayers = new LimitedRequests({perClient: settings.newPlayersEachAddress, total: settings.newPlayersInTotal, windowMs: NEW_PLAYER_WINDOW_MS}, now);
    }

    public challengeFor(tag: Uint8Array): PlayerChallenge {
        return {nonce: randomBytes(PLAYER_NONCE_BYTES), isKnown: this.storeNow().get(hexOf(tag)) !== undefined};
    }

    public admit(tag: Uint8Array, {nonce}: PlayerChallenge, {proof, verifierOrNone, moveCode}: PlayerProof, addressOrNone: string | undefined): AdmittedPlayer | NetworkRejectReason {
        const store = this.storeNow(), tagText = hexOf(tag), record = store.get(tagText), verifier = record === undefined ? verifierOrNone : bytesOfHex(record.verifier);
        if (verifier?.length !== PLAYER_HASH_BYTES || !sameBytes(playerTagOf(verifier), tag) || !provesPlayer(proof, verifier, nonce)) return NetworkRejectReason.PlayerNotProven;
        if (record !== undefined) return record.hasMoved ? NetworkRejectReason.PlayerMoved : {playerId: record.playerId, tag};
        const playerId = moveCode === NO_MOVE_CODE ? this.newPlayerId(tag, addressOrNone) : this.movedPlayerId(moveCode, addressOrNone);
        if (typeof playerId === "number") return playerId;
        store.set(tagText, {verifier: hexOf(verifier), playerId, hasMoved: false});
        return {playerId, tag};
    }

    public newMoveCodeFor(tag: Uint8Array): MoveCode | undefined {
        const tagText = hexOf(tag);
        if (this.recordThatPlays(tagText) === undefined || this.codeRequests.secondsToWaitOrCount(tagText) !== undefined) return undefined;
        return this.codes.newCodeFor(tagText);
    }

    private newPlayerId(tag: Uint8Array, addressOrNone: string | undefined): string | NetworkRejectReason {
        return this.newPlayers.secondsToWaitOrCount(addressOrNone) === undefined ? firstPlayerIdOf(tag) : NetworkRejectReason.TooManyNewPlayers;
    }

    private movedPlayerId(moveCode: string, addressOrNone: string | undefined): string | NetworkRejectReason {
        if (this.moveTries.secondsToWaitOrCount(addressOrNone) !== undefined) return NetworkRejectReason.TooManyMoveTries;
        const oldTag = this.codes.take(moveCode), old = oldTag === undefined ? undefined : this.recordThatPlays(oldTag);
        if (oldTag === undefined || old === undefined) return NetworkRejectReason.MoveCodeWrong;
        this.storeNow().set(oldTag, {...old, hasMoved: true});
        return old.playerId;
    }

    private recordThatPlays(tag: string): PlayerKeyRecord | undefined {
        const record = this.storeNow().get(tag);
        return record?.hasMoved === false ? record : undefined;
    }
}

export function serverPlayersOf(world: World): ServerPlayers {
    return world.resources.tryGet(ServerPlayers)
        ?? world.resources.insert(new ServerPlayers(playerSettingsOf(world), () => world.resources.getOrCreate(PlayerKeyPlace).store, world.platform.now));
}
