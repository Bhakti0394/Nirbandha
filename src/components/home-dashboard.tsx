import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { HomeHero } from "@/components/home-hero";
import { HomeLiveStrip } from "@/components/home-live-strip";
import { HomeRoles } from "@/components/home-roles";
import { HomeControlBand } from "@/components/home-control-band";
import { HomeTrust } from "@/components/home-trust";
import { greetingName } from "@/lib/home-dashboard";

/**
 * The home dashboard. Signed-out visitors see the hero and a "Create an
 * account" card; signed-in users get live cards, roles, the control band and
 * the trust section. Nothing here is shared across users.
 */
export function HomeDashboard() {
  const { user, isLoading } = useAuth();
  const [needsOpen, setNeedsOpen] = useState(false);

  const name = isLoading ? "" : greetingName(user?.fullName, user?.email);

  return (
    <div data-home="true" className="nb-page-bg min-w-0 pb-6">
      <HomeHero name={name} onSetNeeds={() => setNeedsOpen(true)} />
      <HomeLiveStrip onSetNeeds={() => setNeedsOpen(true)} />
      <HomeRoles onSetNeeds={() => setNeedsOpen(true)} />
      <HomeControlBand />
      <HomeTrust />
      <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
    </div>
  );
}
