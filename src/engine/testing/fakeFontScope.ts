import type {FontFaceRegistry, FontFaceScope, LoadableFontFace} from "../ui/font/fontFiles";

export interface RegisteredFakeFont {
    readonly family: string;
    readonly text: string;
    readonly weight: string | undefined;
    readonly style: string | undefined;
}

export class FakeFontScope implements FontFaceScope {
    public readonly registered: RegisteredFakeFont[] = [];
    public rejects = false;
    public readonly fonts: FontFaceRegistry;
    public readonly FontFace: NonNullable<FontFaceScope["FontFace"]>;

    public constructor() {
        const fontOf = new Map<LoadableFontFace, RegisteredFakeFont>(), rejects = () => this.rejects;
        this.fonts = {add: face => this.registered.push(fontOf.get(face)!)};
        this.FontFace = class implements LoadableFontFace {
            public constructor(family: string, source: Uint8Array, {weight, style}: {readonly weight?: string, readonly style?: string}) {
                fontOf.set(this, {family, text: new TextDecoder().decode(source), weight, style});
            }

            public async load(): Promise<void> {
                if (rejects()) throw new Error("not a font");
            }
        };
    }
}
