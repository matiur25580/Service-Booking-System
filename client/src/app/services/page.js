"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import MarketplaceNav from "../../components/marketplace/MarketplaceNav";
import { apiRequest } from "../../lib/api";

const initialFilters = { q: "", category: "", sort: "newest", currency: "" };

export default function ServicesPage() {
  const [filters, setFilters] = useState(initialFilters);
  const [draft, setDraft] = useState(initialFilters);
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("/categories")
      .then((result) => { if (active) setCategories(result.data.categories || []); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "12", sort: filters.sort });
    if (filters.q) query.set("q", filters.q);
    if (filters.category) query.set("category", filters.category);
    if (filters.currency) query.set("currency", filters.currency);
    setLoading(true);
    setError("");
    apiRequest(`/services?${query.toString()}`)
      .then((result) => {
        if (!active) return;
        setServices(result.data.services || []);
        setPagination(result.data.pagination || null);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, page]);

  function submitSearch(event) {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draft, q: draft.q.trim() });
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <MarketplaceNav />
      <section className="bg-slate-950 px-5 py-14 text-white">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-indigo-300">Local services marketplace</p>
          <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">Find the right help for your next task.</h1>
          <p className="mt-4 max-w-xl leading-7 text-slate-300">Explore approved service listings, compare prices and choose a time that works for you.</p>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-10">
        <form onSubmit={submitSearch} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[minmax(0,1fr)_180px_150px_120px_auto]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Search services</span>
            <input value={draft.q} onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))} placeholder="e.g. plumbing, home cleaning" maxLength={100} className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Category</span>
            <select value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm">
              <option value="">All categories</option>
              {categories.map((category) => <option key={category._id} value={category.slug}>{category.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Sort by</span>
            <select value={draft.sort} onChange={(event) => setDraft((current) => ({ ...current, sort: event.target.value, currency: event.target.value === "newest" ? current.currency : (current.currency || "INR") }))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm">
              <option value="newest">Newest</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Currency</span>
            <select value={draft.currency} onChange={(event) => setDraft((current) => ({ ...current, currency: event.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm">
              <option value="">Any</option><option value="INR">INR</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option>
            </select>
          </label>
          <button type="submit" className="self-end rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700">Search</button>
        </form>
        <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Available services</h2>
            <p className="mt-1 text-sm text-slate-500">{pagination ? `${pagination.total} approved listings` : "Explore approved local services"}</p>
          </div>
          <button onClick={() => { setDraft(initialFilters); setFilters(initialFilters); setPage(1); }} className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">Clear filters</button>
        </div>
        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading ? <p role="status" className="py-16 text-center text-slate-500">Loading services…</p> : (
          <>
            {services.length ? (
              <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {services.map((service) => (
                  <article key={service._id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div className="flex h-36 items-end bg-gradient-to-br from-indigo-100 via-slate-100 to-sky-100 p-5">
                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-indigo-700">{service.category?.name || "Local service"}</span>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="text-lg font-bold text-slate-900">{service.title}</h3>
                      <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{service.description}</p>
                      <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                        <span className="font-bold text-slate-900">{service.currency} {Number(service.priceAmount).toLocaleString()}</span>
                        <span className="text-slate-500">{service.durationMinutes} min</span>
                      </div>
                      <p className="mt-2 text-xs text-slate-500">Provided by {service.provider?.name || "Local professional"}{service.provider?.isVerified && <span className="ml-2 font-semibold text-emerald-700">✓ Verified provider</span>}</p>
                      <Link href={`/services/${service._id}`} className="mt-5 inline-flex justify-center rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700">View details & availability</Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                <h3 className="font-semibold text-slate-900">No services found</h3>
                <p className="mt-2 text-sm text-slate-500">Try another search term or choose a different category.</p>
              </div>
            )}
            {pagination?.totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-4">
                <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40">Previous</button>
                <span className="text-sm text-slate-600">Page {page} of {pagination.totalPages}</span>
                <button disabled={page >= pagination.totalPages} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40">Next</button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
