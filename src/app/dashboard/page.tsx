import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

async function DashboardContent() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email, role')
    .eq('id', user.id)
    .maybeSingle()

  const role = profile?.role?.toLowerCase().trim()

  if (role === 'qa') {
    redirect('/dashboard/intake')
  }

  if (role === 'trainer') {
    redirect('/dashboard/coaching')
  }

  if (
    role === 'training_manager' ||
    role === 'training manager' ||
    role === 'manager' ||
    role === 'senior_manager' ||
    role === 'senior manager'
  ) {
    redirect('/dashboard/review')
  }

  async function signOut() {
    'use server'
    const supabase = await createClient()
    await supabase.auth.signOut()
    redirect('/login')
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Pulse</h1>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
            TQ Feedback Loop
          </p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
          >
            Sign out
          </button>
        </form>
      </header>

      <div className="max-w-4xl mx-auto p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Session
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Welcome, {profile?.full_name || user.email}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Role:{' '}
            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold uppercase text-indigo-700">
              {profile?.role || 'Unassigned'}
            </span>
          </p>
        </div>
      </div>
    </main>
  )
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-6 text-sm text-slate-500">
          Loading Pulse dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  )
}