import PublicEditorialColumnRunLayout from "./PublicEditorialColumnRunLayout";
import { editorialVisualFamilyDefinition } from "@/lib/editorial-visual-families";
import PublicMatchdayEditorialSectionFrame from "./PublicMatchdayEditorialSectionFrame";
import {
  PublicFlexibleZoneContent,
  type PublicFlexibleZone,
} from "./PublicFlexibleZoneRenderers";

export {
  createPublicFlexibleZone,
} from "./PublicFlexibleZoneRenderers";
export type {
  PublicFlexibleZone,
  PublicFlexibleZoneInput,
  PublicFlexibleZoneItem,
  PublicFlexibleZoneSlot,
} from "./PublicFlexibleZoneRenderers";

export default function PublicFlexibleZoneLayout({
  zone,
  anchor,
  matchdayNumber,
}: {
  zone: PublicFlexibleZone;
  anchor?: string;
  matchdayNumber: number;
}) {
  if (editorialVisualFamilyDefinition(zone.visualFamily)?.columnRun) {
    return <PublicEditorialColumnRunLayout zones={[zone]} anchor={anchor} matchdayNumber={matchdayNumber} />;
  }
  return (
    <PublicMatchdayEditorialSectionFrame kind="zone" anchor={anchor}>
      <PublicFlexibleZoneContent
        matchdayNumber={matchdayNumber}
        zone={zone}
      />
    </PublicMatchdayEditorialSectionFrame>
  );
}
