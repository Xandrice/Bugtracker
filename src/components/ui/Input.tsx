import {
    forwardRef,
    type InputHTMLAttributes,
    type LabelHTMLAttributes,
    type ReactNode,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
    function Input({ className, ...rest }, ref) {
        return <input ref={ref} className={cn("aui-field", className)} {...rest} />;
    }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
    function Textarea({ className, ...rest }, ref) {
        return <textarea ref={ref} className={cn("aui-field aui-field--area", className)} {...rest} />;
    }
);

/** A real <select>, for plain forms and long lists. Use Select when options need icons. */
export const NativeSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
    function NativeSelect({ className, ...rest }, ref) {
        return <select ref={ref} className={cn("aui-field aui-field--select", className)} {...rest} />;
    }
);

export const Checkbox = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(
    function Checkbox({ className, ...rest }, ref) {
        return <input ref={ref} type="checkbox" className={cn("aui-checkbox", className)} {...rest} />;
    }
);

export const Label = ({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) => (
    <label className={cn("aui-label", className)} {...rest} />
);

export const FieldRow = ({
    children,
    label,
    htmlFor,
    hint,
    className,
}: {
    children: ReactNode;
    label: string;
    htmlFor?: string;
    hint?: string;
    className?: string;
}) => (
    <div className={cn("space-y-1.5", className)}>
        <Label htmlFor={htmlFor}>{label}</Label>
        {children}
        {hint && <p className="aui-hint">{hint}</p>}
    </div>
);
