import Placeholder from "../../_placeholder";

export default async function ChildProfilePage({
    params,
}: {
    params: Promise<{ childId: string }>;
}) {
    const { childId } = await params;

    return (
        <Placeholder
            title="Profile builder"
            ticket="W4"
            detail={`This is where the profile for ${childId} is edited.`}
        />
    );
}
