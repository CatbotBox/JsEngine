export enum TouchStickStyle {
    Stick,
    TrackLevers,
}

export function touchStickStyleSchemaMembers(): Readonly<Record<string, TouchStickStyle>> {
    return {Stick: TouchStickStyle.Stick, TrackLevers: TouchStickStyle.TrackLevers};
}

export function isTouchStickStyle(value: number): value is TouchStickStyle {
    return value === TouchStickStyle.Stick || value === TouchStickStyle.TrackLevers;
}
