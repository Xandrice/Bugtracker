import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "./cn";

export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
    function Card({ className, ...rest }, ref) {
        return <div ref={ref} className={cn("aui-card", className)} {...rest} />;
    }
);

export const CardHeader = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => (
    <div className={cn("aui-card__header", className)} {...rest} />
);

export const CardTitle = ({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className={cn("aui-card__title", className)} {...rest} />
);

export const CardDescription = ({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) => (
    <p className={cn("aui-card__desc", className)} {...rest} />
);

export const CardBody = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => (
    <div className={cn("aui-card__body", className)} {...rest} />
);

export const CardFooter = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => (
    <div className={cn("aui-card__footer", className)} {...rest} />
);
