const highlights = [
  {
    title: "Find trusted professionals",
    description: "Explore local service providers and compare the services they offer."
  },
  {
    title: "Book with confidence",
    description: "Choose an available time slot and keep your booking details in one place."
  },
  {
    title: "Stay up to date",
    description: "Follow booking progress with real-time status updates as the service develops."
  }
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <section className="mx-auto flex min-h-[72vh] max-w-6xl flex-col justify-center px-6 py-20">
        <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-indigo-600">
          Local services, made simpler
        </p>
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
          Book the right professional, at the right time.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">
          Service Booking is being built to connect customers with reliable local
          professionals through a clear, convenient booking experience.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <span className="rounded-full bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">
            Project in development
          </span>
          <span className="rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">
            Customer · Provider · Admin
          </span>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-5 px-6 pb-20 md:grid-cols-3">
        {highlights.map((item) => (
          <article key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <p className="mt-3 leading-7 text-slate-600">{item.description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
