import AuthForm from "../../components/auth/AuthForm";

export const metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-16">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <a href="/" className="text-sm font-semibold text-indigo-600">← Service Booking</a>
        <h1 className="mt-8 text-3xl font-bold tracking-tight text-slate-900">Create your account</h1>
        <p className="mt-2 mb-8 text-sm leading-6 text-slate-600">Join as a customer or start offering your services.</p>
        <AuthForm mode="register" />
      </section>
    </main>
  );
}
