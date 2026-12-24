import {clipFrameAt, isClipFinished, LoopMode, loopModeSchemaMembers, SpriteAnimation, SpriteAnimationClip, SpriteAnimator} from "@jsengine/engine/animation";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {ShownClip} from "../text/valueScope";
import {writtenSetting} from "./liveField";
import type {SettableKind, SettableValue} from "./liveField";
import type {LiveValue} from "./liveValue";

const FRAME_MS = "frameMs";
const LOOP = "loop";
const FOLDER_SEPARATOR = "/";
const START_MS = 0;
const EVERY_ANIMATOR = {includeEntity: true as const, includeDisabled: true};
const SETTABLE: ReadonlyMap<string, SettableKind> = new Map<string, SettableKind>([
    [FRAME_MS, {kind: "number", isWhole: false, options: undefined}],
    [LOOP, {kind: "enum", members: Object.entries(loopModeSchemaMembers()).map(([name, value]) => ({name, value}))}],
]);

export function isClipSetting([key, ...inner]: readonly string[]): boolean {
    return inner.length === 0 && SETTABLE.has(key);
}

export function needsLeastAboveZero([key]: readonly string[]): boolean {
    return key === FRAME_MS;
}

function changedClip(clip: SpriteAnimationClip, key: string, wanted: SettableValue): SpriteAnimationClip {
    if (key === LOOP) return new SpriteAnimationClip(clip.name, clip.frames, clip.frameDurationsMs, wanted as LoopMode);
    const isPlayable = typeof wanted === "number" && wanted > 0;
    return isPlayable ? new SpriteAnimationClip(clip.name, clip.frames, clip.frames.map(() => wanted), clip.loop) : clip;
}

function sameMoment(before: SpriteAnimationClip, after: SpriteAnimationClip, timeMs: number): number {
    const isReturning = before.loop === LoopMode.PingPong && timeMs >= before.durationMs;
    const moment = isReturning
        ? after.frameDurationsMs.slice(0, clipFrameAt(before, timeMs)).reduce((total, duration) => total + duration, START_MS)
        : timeMs / before.durationMs * after.durationMs;
    return Number.isFinite(moment) ? moment : START_MS;
}

function playInstead(animator: SpriteAnimator, animation: SpriteAnimation): void {
    const before = animator.animation?.clipNamed(animator.clip), after = animation.clipNamed(animator.clip);
    animator.animation = animation;
    if (before === undefined || after === undefined || before === after) return;
    const hasEnded = !animator.playing && isClipFinished(before, animator.timeMs, animator.speed);
    if (hasEnded && after.loop !== LoopMode.Once) animator.playing = true;
    animator.timeMs = sameMoment(before, after, animator.timeMs);
}

export class ClipValues {
    private readonly _animators: EntityQuery<[typeof SpriteAnimator]>;
    private readonly _wanted = new Map<LiveValue, SettableValue>();
    private readonly _originalOf = new WeakMap<SpriteAnimation, SpriteAnimation>();
    private readonly _changedOf = new Map<SpriteAnimation, SpriteAnimation>();
    private readonly _found: Entity[] = [];

    public constructor(private readonly world: World, private readonly project: string) {
        this._animators = new EntityQuery(world, [SpriteAnimator]);
    }

    public readStart(value: LiveValue): void {
        const {name: {path}, writtenText} = value, settable = path.length === 1 ? SETTABLE.get(path[0]) : undefined;
        const start = settable === undefined ? undefined : writtenSetting(settable, writtenText);
        if (settable !== undefined && start !== undefined) value.startAt({component: undefined, resource: undefined, path, settable}, start);
    }

    public write(value: LiveValue, {file}: ShownClip): void {
        const {wanted} = value, before = this._wanted.get(value);
        if (wanted === undefined && before === undefined) return;
        if (wanted !== before) {
            this._changedOf.clear();
            if (wanted === undefined) this._wanted.delete(value);
            else this._wanted.set(value, wanted);
        }
        this.playChanged(file);
    }

    private playChanged(file: string): void {
        const {entityManager} = this.world;
        this._found.length = 0;
        this._animators.stream({read: {animator: SpriteAnimator}}, EVERY_ANIMATOR).consume(({entity, animator}) => {
            const animation = animator.animation as SpriteAnimation | undefined;
            if (animation !== undefined && this.isOf(animation, file) && this.wantedFor(animation) !== animation) this._found.push(entity);
        });
        for (const entity of this._found) {
            const animator = entityManager.getComponent<SpriteAnimator>(entity, SpriteAnimator)!;
            playInstead(animator, this.wantedFor(animator.animation!));
        }
    }

    private isOf({sourcePath}: SpriteAnimation, file: string): boolean {
        return sourcePath !== undefined && this.project + FOLDER_SEPARATOR + sourcePath === file;
    }

    private wantedFor(shown: SpriteAnimation): SpriteAnimation {
        const original = this._originalOf.get(shown) ?? shown, known = this._changedOf.get(original);
        if (known !== undefined) return known;
        const changes = [...this._wanted].filter(([{scope: {clip}}]) => clip !== undefined && this.isOf(original, clip.file));
        const changed = changes.length === 0 ? original : new SpriteAnimation(original.clips.map(clip => {
            const own = changes.filter(([{scope}]) => scope.clip?.name === clip.name);
            return own.reduce((result, [{name: {path}}, wanted]) => changedClip(result, path[0], wanted), clip);
        }), original.sourcePath);
        if (changed !== original) this._originalOf.set(changed, original);
        this._changedOf.set(original, changed);
        return changed;
    }
}
