"use server";

import { cookies } from "next/headers";
import { LOCALE_COOKIE } from "@/server/services/locale";
import { isLocale } from "@/shared/i18n";

export async function changeLocale(value: string) {
  if (!isLocale(value)) return;
  (await cookies()).set(LOCALE_COOKIE, value, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 365 * 24 * 60 * 60,
  });
}
