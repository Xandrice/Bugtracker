"use client";

import { useState } from "react";
import { cn } from "./cn";

interface AvatarProps {
    name?: string | null;
    src?: string | null;
    size?: "xs" | "sm" | "md" | "lg";
    className?: string;
}

const SIZES = { xs: "aui-avatar--xs", sm: "", md: "aui-avatar--md", lg: "aui-avatar--lg" };
const HUES = [214, 152, 40, 22, 330, 268, 174, 196];

function hueFor(name: string) {
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) | 0;
    return HUES[Math.abs(hash) % HUES.length];
}

function initials(name: string) {
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length === 0) return "?";
    const last = words.length > 1 ? words[words.length - 1] : "";
    return [words[0], last].map((word) => Array.from(word)[0] ?? "").join("").toUpperCase();
}

/** Initials on a hue taken from the name; the picture fades in over them once it loads. */
export function Avatar({ name, src, size = "sm", className }: AvatarProps) {
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const label = name?.trim() || "";

    return (
        <span
            role="img"
            aria-label={label || "User"}
            className={cn("aui-avatar", SIZES[size], className)}
            style={{ "--hue": hueFor(label) } as React.CSSProperties}
        >
            <span aria-hidden="true">{initials(label)}</span>
            {src && src !== failedSrc && (
                <img src={src} alt="" onError={() => setFailedSrc(src)} className="aui-avatar__img" />
            )}
        </span>
    );
}
