import Link from "next/link";
import { useAuth } from "../auth/AuthProvider";

export default function MarketplaceNav() {
  const { status, logout } = useAuth();
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <Link href="/" className="text-lg font-bold tracking-tight text-slate-950">Service Booking</Link>
        <div className="flex items-center gap-3 text-sm font-semibold">
          <Link href="/services" className="text-slate-600 hover:text-indigo-600">Explore services</Link>
          {status === "authenticated" ? (
            <>
              <Link href="/account" className="hidden text-slate-600 hover:text-indigo-600 sm:inline">My account</Link>
              <button onClick={() => logout()} className="rounded-lg bg-slate-900 px-3 py-2 text-white hover:bg-slate-700">Sign out</button>
            </>
          ) : status === "loading" ? <span className="text-slate-400">Checking…</span> : (
            <>
              <Link href="/login" className="text-slate-600 hover:text-indigo-600">Sign in</Link>
              <Link href="/register" className="rounded-lg bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-700">Join</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
