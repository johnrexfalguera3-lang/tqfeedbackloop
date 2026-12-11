import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { QaRosterDrillDown } from '@/components/QaRosterDrillDown'

function formatRole(role?: string | null) {
  const normalized = (role || "").trim().toLowerCase()
  const labels: Record<string, string> = {
    qa: "QA",
    qa_manager: "QA Manager",
    qa_team_leader: "QA Team Leader",
    qa_specialist: "QA Specialist",
    senior_manager: "Senior Manager",
    "senior manager": "Senior Manager",
    trainer: "Trainer",
  }
  return labels[normalized] || "Unassigned"
}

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

  if (role === 'qa' || role === 'qa_specialist' || role === 'qa_team_leader') {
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

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Session
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Welcome, {profile?.full_name || user.email}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Role:{' '}
            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
              {formatRole(profile?.role)}
            </span>
          </p>
        </div>

        {role === 'qa_manager' && (
          <>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/dashboard/intake"
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 transition"
              >
                QA Intake
              </Link>
              <Link
                href="/dashboard/review"
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                QA Review
              </Link>
            </div>
            <QaRosterDrillDown
              viewerRole="qa_manager"
              viewerEmail={profile?.email || user.email}
            />
          </>
        )}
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