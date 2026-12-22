import type {TankSoundLog} from "./tankSoundLog";

export const MOVE_SOUND = "menuMove.wav";
export const CONFIRM_SOUND = "menuConfirm.wav";
export const BACK_SOUND = "menuBack.wav";
export const DENIED_SOUND = "menuDenied.wav";

const MENU_SOUNDS: readonly string[] = [MOVE_SOUND, CONFIRM_SOUND, BACK_SOUND, DENIED_SOUND];
const NONE_HEARD = 0;
const SEPARATOR = "+";

export class MenuSoundTracker {
    private heard = NONE_HEARD;

    public constructor(private readonly log: TankSoundLog) {
    }

    public takeHeard(): string {
        const files = this.log.allPlays().map(play => play.file).filter(file => MENU_SOUNDS.includes(file));
        const fresh = files.slice(this.heard);
        this.heard = files.length;
        return fresh.join(SEPARATOR);
    }
}
