import { Cutout } from "./cutout";
import { HeroChat } from "./hero-chat";

/** The hero gradient, reused by the production and CTA bands. */
export const BAND_GRADIENT =
    "linear-gradient(135deg, var(--sage-mist), var(--canvas-deep) 55%, var(--sage-soft))";

/**
 * The wide band under the headline: a soft sage field, two kids standing
 * at its feet, and the conversation floating between them.
 */
export function HeroBand() {
    return (
        <div
            className="relative aspect-[4/5] overflow-hidden rounded-[28px] md:aspect-[16/6]"
            style={{ background: BAND_GRADIENT }}
        >
            <div
                aria-hidden
                className="absolute inset-0"
                style={{
                    background:
                        "radial-gradient(60% 60% at 85% 10%, white 0%, transparent 70%)",
                }}
            />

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
