import { authorizeOperations } from "./authorize";
import Tools from "./Tools";

export default async function Page() {
  await authorizeOperations("view");
  return <Tools />;
}
