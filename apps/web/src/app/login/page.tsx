import SignInForm from "@/components/sign-in-form";
import { googleEnabled } from "@/services";

export const metadata = { title: "Sign in" };

/**
 * Reachable by direct URL only: while the public site is the waitlist (W2),
 * nothing links here. Sign-up moved to its own `/register` route rather than
 * a toggle on this one, so each has an address a Guardian can be sent.
 */
export default function LoginPage() {
    return <SignInForm googleEnabled={googleEnabled} />;
}
