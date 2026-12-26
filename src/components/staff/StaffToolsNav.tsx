import { TabLinks } from "@/components/ui/TabLinks";

type StaffTool = "dashboard" | "players" | "vehicles" | "economy" | "compensation";

/** Moves between the staff tools this person may open. */
export function StaffToolsNav({
  current,
  players,
  vehicles,
  economy,
}: {
  current: StaffTool;
  players: boolean;
  vehicles: boolean;
  economy: boolean;
}) {
  const tools: { id: StaffTool; label: string; allowed: boolean }[] = [
    { id: "dashboard", label: "Dashboard", allowed: true },
    { id: "players", label: "Players", allowed: players },
    { id: "vehicles", label: "Vehicles", allowed: vehicles },
    { id: "economy", label: "Economy", allowed: economy },
    { id: "compensation", label: "Compensation", allowed: players || economy },
  ];
  return (
    <TabLinks
      label="Staff tools"
      items={tools
        .filter((tool) => tool.allowed || tool.id === current)
        .map(({ id, label }) => ({ href: `/staff-tools/${id}`, label, active: id === current }))}
    />
  );
}
