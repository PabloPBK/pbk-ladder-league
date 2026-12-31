import ScheduleEditor from "@/app/admin/facility-schedule/ScheduleEditor";
import { authorizeOperations } from "../authorize";

export default async function Page() {
  await authorizeOperations("operate");
  return <ScheduleEditor facility="poulsbo" />;
}
