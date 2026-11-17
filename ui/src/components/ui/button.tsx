import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { LoaderCircleIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-body font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity] duration-[140ms] ease-[ease] outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:border-line disabled:bg-sunken disabled:text-ink-3 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-loading:cursor-progress dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-loading:[&>[data-icon=inline-start]:not([data-slot=spinner])]:hidden",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "bg-raised shadow-card hover:bg-sunken hover:text-foreground hover:shadow-card-hover aria-expanded:bg-muted aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-7 gap-1 px-2 text-body has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-5 gap-1 rounded-sm px-2 text-label has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-2.5",
        sm: "h-6 gap-1 px-2 text-body has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-8 gap-1 px-2.5 text-body has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs": "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
        "icon-sm": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-lg": "size-8 [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

// Parts that come in after a change: the label rises out of a blur, an icon grows out of one.
const LABEL_IN =
  "animate-enter [--enter-blur:3px] [--enter-duration:480ms] [--enter-ease:cubic-bezier(0.25,1,0.5,1)] [--enter-y:25%]"
const ICON_IN =
  "animate-enter [--enter-blur:2px] [--enter-duration:520ms] [--enter-ease:cubic-bezier(0.25,1,0.5,1)] [--enter-scale:0.7] [--enter-y:0px]"

function Button({
  className,
  variant = "default",
  size = "default",
  // Shows a spinner in place of the start icon. The button stays focusable and ignores clicks.
  loading = false,
  onClick,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  // Plain text children become one label, so it can take the loading sweep and blur in when it changes.
  const all = React.Children.toArray(children)
  const isText = (child: React.ReactNode) =>
    typeof child === "string" || typeof child === "number"
  const joined = all.filter(isText).join("")
  const [label, setLabel] = React.useState({ text: joined, changed: false })
  if (label.text !== joined) setLabel({ text: joined, changed: true })
  const parts: React.ReactNode[] = []
  let text = ""
  const flush = () => {
    if (!text) return
    parts.push(
      <span
        key={`label-${text}`}
        data-slot="button-label"
        data-text={text}
        className={cn(
          "relative",
          label.changed && LABEL_IN,
          // While loading, the label dims and a band of its full colour sweeps across it.
          loading &&
            "[-webkit-text-fill-color:color-mix(in_srgb,currentColor_50%,transparent)] after:pointer-events-none after:absolute after:inset-0 after:animate-shimmer after:bg-[linear-gradient(90deg,transparent_38%,currentColor_50%,transparent_62%)] after:bg-size-[300%_100%] after:bg-clip-text after:bg-no-repeat after:content-[attr(data-text)] after:[-webkit-text-fill-color:transparent] after:[animation-duration:1040ms] motion-reduce:after:hidden"
        )}
      >
        {text}
      </span>
    )
    text = ""
  }
  for (const child of all) {
    if (isText(child)) text += child
    else {
      flush()
      parts.push(child)
    }
  }
  flush()

  // The start icon grows back in when loading ends.
  const [wasLoading, setWasLoading] = React.useState(loading)
  if (loading && !wasLoading) setWasLoading(true)

  return (
    <ButtonPrimitive
      data-slot="button"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      aria-disabled={loading || props["aria-disabled"]}
      className={cn(
        buttonVariants({ variant, size }),
        wasLoading &&
          "[&>[data-icon=inline-start]]:animate-enter [&>[data-icon=inline-start]]:[--enter-blur:2px] [&>[data-icon=inline-start]]:[--enter-duration:520ms] [&>[data-icon=inline-start]]:[--enter-ease:cubic-bezier(0.25,1,0.5,1)] [&>[data-icon=inline-start]]:[--enter-scale:0.7] [&>[data-icon=inline-start]]:[--enter-y:0px]",
        className
      )}
      onClick={(event) => {
        if (loading) {
          event.preventDefault()
          return
        }
        onClick?.(event)
      }}
      {...props}
    >
      {loading && (
        <span
          aria-hidden
          data-slot="spinner"
          data-icon="inline-start"
          className={cn("inline-flex", ICON_IN)}
        >
          <LoaderCircleIcon className="animate-spin [animation-duration:900ms]" />
        </span>
      )}
      {parts}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
