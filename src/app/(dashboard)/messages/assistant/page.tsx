import type { Metadata } from "next";
import { MaliBot } from "@/components/messaging/mali-bot";

export const metadata: Metadata = { title: "MaliBot" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ human?: string }> }) {
  const { human } = await searchParams;
  return <MaliBot initialHuman={human === "1"} />;
}
