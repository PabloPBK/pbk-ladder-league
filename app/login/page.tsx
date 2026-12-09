import type { Metadata } from "next";
import { staffLoginLocation, staffLoginRedirectPath } from "@/lib/data/staff-login";
import { LoginForm } from "./LoginForm";

type LoginPageProps = {
  searchParams: Promise<{ location?: string | string[]; next?: string | string[] }>;
};

export async function generateMetadata({ searchParams }: LoginPageProps): Promise<Metadata> {
  const location = staffLoginLocation((await searchParams).location);
  return { title: location ? `${location.label} Staff Login | PBK Northwest` : "Staff Login | PBK Northwest" };
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { location, next } = await searchParams;
  return (
    <LoginForm
      location={staffLoginLocation(location)}
      nextPath={staffLoginRedirectPath(typeof next === "string" ? next : null)}
    />
  );
}
