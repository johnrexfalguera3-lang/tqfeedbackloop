'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Users,
} from 'lucide-react'

function getSafeRedirectPath(rawRedirect: string | null): string {
  if (
    rawRedirect &&
    rawRedirect.startsWith('/') &&
    !rawRedirect.startsWith('//')
  ) {
    return rawRedirect
  }
  return '/dashboard'
}

function LoginPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(({ data }: { data: { user: unknown } }) => {
      if (active && data.user) {
        router.replace(getSafeRedirectPath(searchParams.get('redirect')))
      }
    })
    return () => {
      active = false
    }
  }, [router, searchParams, supabase])

  async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setErrorMessage(null)
    setInfoMessage(null)

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) {
      setErrorMessage(error.message)
      setLoading(false)
      return
    }

    const destination = getSafeRedirectPath(searchParams.get('redirect'))
    router.replace(destination)
    router.refresh()
  }

  async function handleForgotPassword() {
    setErrorMessage(null)
    setInfoMessage(null)

    if (!email.trim()) {
      setErrorMessage('Enter your work email first to receive a password reset link.')
      return
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login`,
    })

    if (error) {
      setErrorMessage(error.message)
      return
    }

    setInfoMessage('Password reset instructions sent to your work email.')
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-r from-[#E6EEFF] via-[#F2F6FF] to-[#FFFFFF] px-6 py-10 text-slate-900 flex items-center">
      {/* Subtle decorative pulse rings & waveform accents */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 left-[34%] h-72 w-72 text-indigo-300/45"
        viewBox="0 0 360 360"
        fill="none"
      >
        <circle cx="220" cy="120" r="130" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="220" cy="120" r="95" stroke="currentColor" strokeWidth="1" />
        <path
          d="M30 140 H130 L150 95 L172 175 L196 55 L220 190 L242 140 H335"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-16 h-80 w-80 text-indigo-300/45"
        viewBox="0 0 380 380"
        fill="none"
      >
        <circle cx="140" cy="240" r="145" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="140" cy="240" r="105" stroke="currentColor" strokeWidth="1" />
        <path
          d="M25 250 H125 L145 205 L168 285 L192 165 L216 300 L238 250 H340"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Subtle bottom-left trend chart graphic */}
      <svg
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute bottom-8 left-[28%] h-32 w-52 text-indigo-400/50"
        viewBox="0 0 220 130"
        fill="none"
      >
        <defs>
          <linearGradient id="pulseTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#818CF8" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#EEF2FF" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path
          d="M20 105 L65 82 L105 94 L152 44 L196 22 L196 112 L20 112 Z"
          fill="url(#pulseTrendFill)"
        />
        <polyline
          points="20,105 65,82 105,94 152,44 196,22"
          stroke="#4F46E5"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.6"
        />
        <circle cx="65" cy="82" r="4" fill="#EEF2FF" stroke="#4F46E5" strokeWidth="2" />
        <circle cx="105" cy="94" r="4" fill="#EEF2FF" stroke="#4F46E5" strokeWidth="2" />
        <circle cx="152" cy="44" r="4" fill="#EEF2FF" stroke="#4F46E5" strokeWidth="2" />
        <circle cx="196" cy="22" r="4.5" fill="#EEF2FF" stroke="#4F46E5" strokeWidth="2" />
      </svg>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        {/* Left column: Brand logo, headline, description, and capability badges */}
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center">
            <Image
              src="/gicf-pulse-logo.png"
              alt="GICF Pulse — TQ Feedback Loop"
              width={240}
              height={84}
              className="h-20 w-auto object-contain"
              priority
            />
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
              Quality Assurance &amp; Trainer Feedback Loop
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Manage QA tickets, trainer coaching sessions, and closure workflows in one unified platform.
            </p>
          </div>

          <div className="grid max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-xs font-medium text-slate-700 shadow-2xs backdrop-blur-xs">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-slate-600" />
              <span>QA Intake &amp; Audit Tracking</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-xs font-medium text-slate-700 shadow-2xs backdrop-blur-xs">
              <Users className="h-4 w-4 shrink-0 text-slate-600" />
              <span>Trainer Coaching &amp; Interventions</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-xs font-medium text-slate-700 shadow-2xs backdrop-blur-xs">
              <Clock className="h-4 w-4 shrink-0 text-slate-600" />
              <span>SLA &amp; Escalation Management</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-xs font-medium text-slate-700 shadow-2xs backdrop-blur-xs">
              <BarChart3 className="h-4 w-4 shrink-0 text-slate-600" />
              <span>Real-Time Loop Analytics</span>
            </div>
          </div>
        </div>

        {/* Right column: Clean sign-in card starting directly with Work email */}
        <div className="w-full max-w-md justify-self-center lg:col-span-5 lg:justify-self-end">
          <form
            onSubmit={handleSignIn}
            className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-lg shadow-slate-900/5 space-y-4 sm:p-8"
          >
            {errorMessage && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {errorMessage}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-700">
                {infoMessage}
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Work email
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-xs font-medium text-slate-400">
                  @
                </span>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gicf.ph"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-8 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Remember me</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#EC4899] via-[#8B5CF6] to-[#4338CA] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Signing in...' : 'Sign in'}
            </button>

            <div className="border-t border-slate-100 pt-3 text-center">
              <p className="text-xs text-slate-500">
                Need an sign in ?{' '}
                <button
                  type="button"
                  onClick={() =>
                    setInfoMessage(
                      'Contact your QA or Training administrator to request or reset your Pulse login credentials.'
                    )
                  }
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                >
                  Help help or support?
                </button>
              </p>
              <p className="mt-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <Activity className="h-3.5 w-3.5 text-slate-400" />
                <span>Global Integrated Contact Facilities Inc. · Pulse · Secure Sign In</span>
              </p>
            </div>
          </form>
        </div>
      </div>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-[#F2F6FF] text-xs text-slate-500">
          Loading sign-in...
        </main>
      }
    >
      <LoginPageContent />
    </Suspense>
  )
}