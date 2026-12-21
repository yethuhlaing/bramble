import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@bramble/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

/*
 * One button shape: a full pill, no shadow, no tilt. Black is the one loud
 * action on a light screen; everything else is an outline or plain text.
 * Sage is never a button background — it is the focus ring.
 *
 * On a night band ink is invisible, so `ember` is the loud action there,
 * and it is the only place ember fills a shape.
 */
const buttonVariants = cva(
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
        variants: {
            variant: {
                primary: "bg-ink text-white hover:bg-ink/90 active:bg-ink",
                ember: "bg-ember text-night hover:bg-ember-glow active:bg-ember focus-visible:ring-ember-glow focus-visible:ring-offset-night",
                outline:
                    "border border-hairline bg-paper text-ink hover:bg-canvas-deep",
                ghost: "text-ink-2 hover:bg-canvas-deep hover:text-ink",
                soft: "bg-sage-soft text-sage-deep hover:bg-sage-soft/80",
                danger: "bg-danger-soft text-danger hover:bg-danger/15",
                link: "text-ink underline-offset-4 hover:underline",
            },
            size: {
                sm: "h-8 px-3.5 text-[13px]",
                md: "h-10 px-5 text-[14px]",
                lg: "h-12 px-6 text-[15px]",
                xl: "h-14 px-7 text-[16px]",
                icon: "size-10",
                "icon-sm": "size-8",
            },
        },
        defaultVariants: {
            variant: "primary",
            size: "md",
        },
    },
);

function Button({
    className,
    variant = "primary",
    size = "md",
    render,
    nativeButton,
    ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
    return (
        <ButtonPrimitive
            data-slot="button"
            className={cn(buttonVariants({ variant, size, className }))}
            render={render}
            // A `render` swap (Link, <a>) is not a <button>; Base UI then adds
            // role="button" and key handling itself. Pass `nativeButton` to override.
            nativeButton={nativeButton ?? render === undefined}
            {...props}
        />
    );
}

export { Button, buttonVariants };
