import { Cutout } from "./cutout";
import { HeroChat } from "./hero-chat";

/**
 * The band field, reused by the comparison, production, included and CTA
 * bands. `.band-dawn` is the light field — off-centre radials over a base,
 * dawn in the top-left corner, sage held back to a mist — and `.grain`
 * breaks up the banding a wide gradient otherwise shows. Both live in the
 * UI package's globals.css.
 */
export const BAND_CLASS = "band-dawn grain";

/** The dark counterpart: a lamp low on the left, ember over plum night. */
export const BAND_NIGHT_CLASS = "band-night grain";

/**
 * The wide band under the headline: a soft dawn field, two kids standing
 * at its feet, and the conversation floating between them.
 */
export function HeroBand() {
    return (
        <div
            className={`relative aspect-[4/5] overflow-hidden rounded-[28px] md:aspect-[16/6] ${BAND_CLASS}`}
        >
            <div className="absolute bottom-0 left-[4%] hidden h-[42%] w-[22%] drop-shadow-[0_20px_30px_oklch(0_0_0/0.12)] md:block">
                <Cutout n={5} priority />
            </div>
            <div className="absolute right-[4%] bottom-0 h-[38%] w-[40%] drop-shadow-[0_20px_30px_oklch(0_0_0/0.12)] md:h-[46%] md:w-[24%]">
                <Cutout n={2} priority />
            </div>

            <div className="absolute inset-0 flex items-start justify-center p-5 md:items-center">
                <HeroChat />
            </div>
        </div>
    );
}
