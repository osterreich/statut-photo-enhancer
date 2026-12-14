import { Suspense } from "react";
import Relvo from "@/app/relvo/ui/Relvo";
import { getBuildInfo } from "@/lib/build-info";

async function RelvoPage({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { job_id, payment, auth } = await searchParams;
  const initialJobId = typeof job_id === "string" ? job_id : undefined;
  return <Relvo
    key={initialJobId ?? (auth === "failed" ? "auth-failed" : "home")}
    buildLabel={getBuildInfo().label}
    initialJobId={initialJobId}
    payment={payment === "success" || payment === "cancelled" ? payment : undefined}
    signInFailed={auth === "failed"}
  />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return <Suspense><RelvoPage searchParams={searchParams}/></Suspense>;
}
