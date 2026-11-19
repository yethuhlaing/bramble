import ProfileBuilder from "@/components/children/profile-builder";

export const metadata = {
    title: "Build a character",
};

/**
 * The first Child, reached from the Home empty state (W3). The builder runs
 * against `child.create`, and writes nothing until the last question is
 * answered — until then the draft lives in this browser only.
 */
export default function NewChildPage() {
    return <ProfileBuilder />;
}
