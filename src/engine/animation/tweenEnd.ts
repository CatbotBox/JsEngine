export enum TweenEnd {
    RemoveComponent,
    Keep,
    DestroyEntity,
}

export const TWEEN_END_SCHEMA_MEMBERS: Readonly<Record<string, TweenEnd>> = {
    RemoveComponent: TweenEnd.RemoveComponent,
    Keep: TweenEnd.Keep,
    DestroyEntity: TweenEnd.DestroyEntity,
};
