'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'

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

    async function checkExistingUser() {
      const { data } = await supabase.auth.getUser()
      if (active && data?.user) {
        router.replace(getSafeRedirectPath(searchParams.get('redirect')))
      }
    }

    void checkExistingUser()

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
    <main className="relative min-h-screen overflow-hidden bg-[#F5F7FA] flex flex-col items-center justify-center px-4 py-10 text-slate-900">
      {/* Subtle decorative pulse rings & ECG line accents */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 text-slate-300/60"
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

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 text-slate-300/60"
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="140" cy="260" r="150" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="140" cy="260" r="115" stroke="currentColor" strokeWidth="1" />
        <path
          d="M40 250 H120 L140 215 L160 275 L185 180 L210 295 L230 250 H350"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="relative z-10 w-full max-w-md flex flex-col items-center">
        {/* Borderless Brand Logo */}
        <div className="mb-3 flex items-center justify-center bg-transparent">
          <Image
            src="/gicf-pulse-logo.png"
            alt="GICF Pulse TQ Feedback Loop"
            width={360}
            height={130}
            priority
            unoptimized
            className="h-auto w-72 sm:w-80 bg-transparent object-contain select-none"
          />
        </div>

        <p className="mb-7 text-center text-sm sm:text-base text-slate-600">
          Sign in to manage QA tickets and coaching interventions
        </p>

        {/* Sign-In Card */}
        <div className="w-full rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.12)]">
          <form onSubmit={handleSignIn} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Work email
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400 text-sm font-medium">
                  @
                </span>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gicf.ph"
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#5A3FD6] focus:outline-none focus:ring-2 focus:ring-[#5A3FD6]/20 transition"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-medium text-[#5A3FD6] hover:text-[#FF4E7E] transition"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#5A3FD6] focus:outline-none focus:ring-2 focus:ring-[#5A3FD6]/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-3 flex items-center text-slate-400 hover:text-slate-600 transition"
                >
                  {showPassword ? (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorMessage}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800">
                {infoMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-gradient-to-r from-[#FF4E7E] via-[#9B4DCA] to-[#3B5BDB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[#5A3FD6]/40 disabled:opacity-60 transition cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>

            <div className="flex items-center">
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#5A3FD6] focus:ring-[#5A3FD6]"
              />
              <label htmlFor="remember-me" className="ml-2 text-xs text-slate-600">
                Remember me
              </label>
            </div>
          </form>
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-slate-500">
          Global Integrated Contact Facilities Inc. &bull; Pulse &bull; Secure Sign In
        </p>
      </div>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  )
}