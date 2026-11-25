import SignInForm from "@/components/sign-in-form";
import { googleEnabled } from "@/services";

export const metadata = { title: "Sign in" };

/**
 * Linked from the landing page's "Sign in". Sign-up lives on its own
 * `/register` route rather than a toggle on this one, so each has an
 * address a Guardian can be sent.
 */
export default function LoginPage() {
    return <SignInForm googleEnabled={googleEnabled} />;
}
