import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PrimaryButtonProps extends React.ComponentProps<typeof Button> {
  /** Optional icon rendered inside the button. */
  icon?: LucideIcon;
  iconPosition?: "left" | "right";
}

/**
 * PrimaryButton is the main call-to-action. It uses the brand (emerald)
 * primary token via the default Button variant.
 */
const PrimaryButton = React.forwardRef<
  HTMLButtonElement,
  PrimaryButtonProps
>(({ icon: Icon, iconPosition = "left", children, ...props }, ref) => (
  <Button ref={ref} {...props}>
    {Icon && iconPosition === "left" ? <Icon /> : null}
    {children}
    {Icon && iconPosition === "right" ? <Icon /> : null}
  </Button>
));
PrimaryButton.displayName = "PrimaryButton";

export { PrimaryButton, type PrimaryButtonProps };
