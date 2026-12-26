const SIGN_IN_PATH = "/api/auth/signin";

/**
 * Sign-in page to redirect to. Auth.js only accepts a POST on /signin/discord, so a
 * redirect there fails; the "Sign in" button posts through signInWithDiscord instead.
 */
export function discordSignInUrl(callbackUrl = "/") {
    const params = new URLSearchParams();
    if (callbackUrl && callbackUrl !== "/") {
        params.set("callbackUrl", callbackUrl);
    }
    const query = params.toString();
    return query ? `${SIGN_IN_PATH}?${query}` : SIGN_IN_PATH;
}
