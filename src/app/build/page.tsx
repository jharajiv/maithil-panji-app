import type { Metadata } from "next";
import { BuildGate } from "@/components/build/BuildGate";

export const metadata: Metadata = { title: "Build your family tree — PAAG Foundation" };

export default function BuildPage() {
  return <BuildGate />;
}
