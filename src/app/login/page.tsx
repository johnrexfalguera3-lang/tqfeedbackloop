'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import { Eye, EyeOff, Loader2 } from 'lucide-react'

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
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#EEF2FF] via-[#F8FAFC] to-[#FFFFFF] px-6 py-10 text-slate-900 flex items-center">
      {/* Subtle decorative pulse rings & ECG line accents */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 text-indigo-200/60"
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="260" cy="140" r="150" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="260" cy="140" r="115" stroke="currentColor" strokeWidth="1" />
        <path
          d="M40 165 H155 L175 130 L195 190 L220 95 L245 210 L265 165 H360"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="relative z-10 mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-10 lg:grid-cols-2">
        {/* Left side: Logo + overview */}
        <div className="space-y-5">
          <div className="inline-flex items-center gap-3">
            <Image
              src="/gicf-pulse-logo.png"
              alt="GICF Pulse — TQ Feedback Loop"
              width={220}
              height={72}
              className="h-14 w-auto object-contain"
              priority
            />
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Quality Assurance &amp; Trainer Feedback Loop
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
              Manage QA tickets, trainer coaching sessions, SLA tracking, and closure workflows in one unified workspace.
            </p>
          </div>
        </div>

        {/* Right side: Clean sign-in card without "Welcome back" */}
        <div className="w-full max-w-md justify-self-center lg:justify-self-end">
          <form
            onSubmit={handleSignIn}
            className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm space-y-4"
          >
            {errorMessage && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMessage}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
                {infoMessage}
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Work email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gicf.ph"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-medium text-[#4F46E5] hover:underline"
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
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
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
                  className="h-4 w-4 rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                />
                <span>Remember me</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Signing in...' : 'Sign in'}
            </button>

            <p className="pt-2 text-center text-[11px] text-slate-500">
              Global Integrated Contact Facilities Inc. · Pulse · Secure Sign In
            </p>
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
        <main className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-xs text-slate-500">
          Loading sign-in...
        </main>
      }
    >
      <LoginPageContent />
    </Suspense>
  )
}