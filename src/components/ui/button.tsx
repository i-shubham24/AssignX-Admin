import { forwardRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex cursor-pointer shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 ease-[var(--ease-spring)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pos-accent disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-pos-ink text-pos-surface hover:opacity-90",
        accent: "bg-pos-accent text-white hover:bg-pos-accent-deep dark:text-[#141416]",
        mint: "bg-mint text-[#141416] hover:opacity-90",
        outline: "border border-pos-line bg-pos-surface text-pos-ink hover:bg-pos-muted",
        ghost: "text-pos-ink/70 hover:bg-pos-muted hover:text-pos-ink",
        soft: "bg-pos-tint text-pos-accent hover:brightness-95",
        danger: "bg-danger-ink text-white hover:brightness-110",
        "danger-soft": "bg-danger-bg text-danger-ink hover:brightness-95",
      },
      size: {
        xs: "h-9 px-3 text-[13px] sm:h-7 sm:px-2.5 [&_svg]:size-3.5",
        sm: "h-10 px-4 text-[14px] sm:h-8 sm:px-3.5 sm:text-[13px]",
        md: "h-11 px-4 text-[14px] sm:h-9",
        lg: "h-11 px-5 text-[14px] sm:h-10",
        icon: "h-11 w-11 p-0 sm:h-9 sm:w-9",
        "icon-sm": "h-9 w-9 p-0 sm:h-7 sm:w-7 [&_svg]:size-3.5",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, loading = false, disabled, children, type = "button", ...props },
  ref,
) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {children}
        </>
      )}
    </Comp>
  );
});
