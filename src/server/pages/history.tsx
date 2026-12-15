import { Suspense } from "react";
import { connection } from "next/server";
import Relvo from "@/client/components/Relvo";
import { getBuildInfo } from "@/server/helpers/build-info";
import { getPhotoPrice } from "@/server/services/stripe-client";

async function HistoryPage() {
  await connection();
  const price = await getPhotoPrice();
  return <Relvo history buildLabel={getBuildInfo().label} unitAmount={price?.unitAmount ?? null} />;
}

export default function History() {
  return <Suspense><HistoryPage/></Suspense>;
}
