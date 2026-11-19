import { redirect } from "next/navigation";

/**
 * The scaffold's dashboard is gone: the signed-in surface is the Home scene,
 * not a dashboard (see GLOSSARY.md, "The product surface"). This file stays
 * only as a forward for links and bookmarks from before the rename.
 */
export default function DashboardPage(): never {
    redirect("/home");
}
