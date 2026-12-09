import type { Metadata } from "next";
import { staffFacilities } from "@/lib/data/staff-facilities";
import { WelcomeChoices } from "./WelcomeChoices";

export const metadata: Metadata = {
  title: "Choose a Location | PBK Northwest",
  description: "Choose Pickleball Kingdom Lynnwood or Poulsbo.",
};

export default function AccessPage() {
  return (
    <>
      <h1 className="mb-3 text-center text-4xl font-black tracking-tight sm:text-5xl">PBK Northwest</h1>
      <p className="mb-8 text-center text-pbk-muted">Choose your club location.</p>
      <WelcomeChoices
        label="Club locations"
        choices={staffFacilities.map(({ code, label }) => ({
          title: label,
          href: `/welcome/${code}`,
        }))}
      />
    </>
  );
}
