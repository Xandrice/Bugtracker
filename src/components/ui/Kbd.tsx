import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export function Kbd({ className, ...rest }: HTMLAttributes<HTMLElement>) {
    return <kbd className={cn("aui-kbd", className)} {...rest} />;
}
