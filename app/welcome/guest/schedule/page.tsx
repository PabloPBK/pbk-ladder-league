import type { Metadata } from "next";
import MemberSchedule from "../../MemberSchedule";

export const metadata: Metadata = { title: "Today’s Schedule | PBK Northwest" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <MemberSchedule />;
}
