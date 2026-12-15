import { Suspense } from "react";
import { connection } from "next/server";
import Relvo from "@/client/components/Relvo";
import { getBuildInfo } from "@/server/helpers/build-info";
import { getPhotoPrice } from "@/server/services/stripe-client";

async function RelvoPage({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection();
  const { job_id, payment, auth } = await searchParams;
  const price = await getPhotoPrice();
  const initialJobId = typeof job_id === "string" ? job_id : undefined;
  return <Relvo
    key={initialJobId ?? (auth === "failed" ? "auth-failed" : "home")}
    buildLabel={getBuildInfo().label}
    unitAmount={price?.unitAmount ?? null}
    initialJobId={initialJobId}
    payment={payment === "success" || payment === "cancelled" ? payment : undefined}
    signInFailed={auth === "failed"}
  />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return <Suspense><RelvoPage searchParams={searchParams}/></Suspense>;
}
