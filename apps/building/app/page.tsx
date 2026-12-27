import { BuildingScreen } from "@building/components/BuildingScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string | string[] }> }) {
  const { erro } = await searchParams;
  return <BuildingScreen problem={typeof erro === "string" ? erro : null} />;
}
