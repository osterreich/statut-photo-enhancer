import { Suspense } from "react";
import { connection } from "next/server";
import Relvo from "@/app/relvo/ui/Relvo";
import { getBuildInfo } from "@/lib/build-info";
import { getPhotoPrice } from "@/lib/stripe-client";

async function HistoryPage() {
  await connection();
  const price = await getPhotoPrice();
  return <Relvo history buildLabel={getBuildInfo().label} unitAmount={price?.unitAmount ?? null} />;
}

export default function History() {
  return <Suspense><HistoryPage/></Suspense>;
}
