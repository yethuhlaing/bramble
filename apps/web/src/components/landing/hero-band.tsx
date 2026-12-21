import { Cutout } from "./cutout";
import { HeroChat } from "./hero-chat";

/**
 * The dark band field: flat plum night, with `.grain` for a printed-paper
 * texture. Both live in the UI package's globals.css.
 */
export const BAND_NIGHT_CLASS = "band-night grain";

/**
 * The wide band under the headline: two kids standing at its feet on the
 * page background, and the conversation floating between them.
 */
export function HeroBand() {
    return (
        <div className="relative aspect-[4/5] overflow-hidden md:aspect-[16/6]">
            <div className="absolute bottom-0 left-0 hidden h-[78%] w-[26%] drop-shadow-[0_20px_30px_oklch(0_0_0/0.12)] md:block">
                <Cutout n={5} priority />
            </div>
            <div className="absolute right-0 bottom-0 h-[48%] w-[50%] drop-shadow-[0_20px_30px_oklch(0_0_0/0.12)] md:h-[78%] md:w-[26%]">
                <Cutout n={2} priority />
            </div>

            <div className="absolute inset-0 flex items-start justify-center p-5 md:items-center">
                <HeroChat />
            </div>
        </div>
    );
}
