import SignUpForm from "@/components/sign-up-form";
import { googleEnabled } from "@/services";

export const metadata = { title: "Create an account" };

/** Direct-URL only, like `/login` — see the note there. */
export default function RegisterPage() {
    return <SignUpForm googleEnabled={googleEnabled} />;
}
