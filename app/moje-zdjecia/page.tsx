import Relvo from "@/app/relvo/ui/Relvo";
import { getBuildInfo } from "@/lib/build-info";

export default function History() {
  return <Relvo history buildLabel={getBuildInfo().label} />;
}
