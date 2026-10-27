import type { Metadata } from "next";
import { EntryClient } from "@/components/account/EntryClient";

export const metadata: Metadata = { title: "Your place in a family tree — PAAG Foundation", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function EntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string }> }) {
  const { id } = await params;
  const { n } = await searchParams;
  return <EntryClient treeId={id} secret={typeof n === "string" ? n : ""} contact={process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || ""} />;
}
