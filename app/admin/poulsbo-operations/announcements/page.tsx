import Announcements from "@/app/admin/facility-schedule/announcements/Announcements";
import { authorizeOperations } from "../authorize";

export default async function Page() {
  await authorizeOperations("manage");
  return <Announcements facility="poulsbo" />;
}
