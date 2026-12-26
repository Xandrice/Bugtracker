import { UserCircle } from "lucide-react";
import { signInWithDiscord } from "@/app/auth-actions";
import { Button } from "@/components/ui/Button";

type SignInButtonProps = {
    callbackUrl?: string;
    label?: string;
    className?: string;
};

export function SignInButton({
    callbackUrl = "/",
    label = "Sign in",
    className,
}: SignInButtonProps) {
    const action = signInWithDiscord.bind(null, callbackUrl);

    return (
        <form action={action}>
            <Button type="submit" variant="outline" className={className}>
                <UserCircle />
                {label}
            </Button>
        </form>
    );
}
