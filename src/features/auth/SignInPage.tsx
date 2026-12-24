import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { getFriendlyErrorMessage } from '@/lib/friendly-error'
import type { Gender } from '@/types'
import { requestPasswordReset, signInWithEmail, signUpWithEmail } from './auth-actions'
import { MAIN_BUTTON, QUIET_BUTTON, StartLine } from './StartLine'

const TITLES = {
  'sign-in': 'Your next start line is waiting.',
  'sign-up': 'Take your place at the start.',
  'forgot-password': 'Reset your password.',
}

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

// Local throttle on top of Firebase's own rate limiting, so a registrant can't
// spam the button into repeated emails while waiting for the first one to arrive.
const RESEND_COOLDOWN_SECONDS = 30
// After this many resends, stop offering the button entirely and point them at
// support instead — if the email still isn't arriving, retrying won't help.
const MAX_RESEND_ATTEMPTS = 3

export function SignInPage() {
  // Waitlist invite emails (functions/src/bulk-waitlist.ts) link here with ?mode=sign-up&email=...,
  // plus any imported details in the fragment (#firstName=...&gender=...) to prefill the form.
  const [searchParams] = useSearchParams()
  const [prefill] = useState(() => new URLSearchParams(window.location.hash.slice(1)))
  const [mode, setMode] = useState<'sign-in' | 'sign-up' | 'forgot-password'>(
    searchParams.get('mode') === 'sign-up' ? 'sign-up' : 'sign-in',
  )
  const [firstName, setFirstName] = useState(prefill.get('firstName') ?? '')
  const [middleName, setMiddleName] = useState(prefill.get('middleName') ?? '')
  const [lastName, setLastName] = useState(prefill.get('lastName') ?? '')
  const [contactNumber, setContactNumber] = useState(prefill.get('contactNumber') ?? '')
  const [dateOfBirth, setDateOfBirth] = useState(prefill.get('dateOfBirth') ?? '')
  const [gender, setGender] = useState<Gender | ''>(
    GENDER_OPTIONS.find((option) => option.value === prefill.get('gender'))?.value ?? '',
  )
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [resetEmailSent, setResetEmailSent] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)
  const [resendCount, setResendCount] = useState(0)
  const navigate = useNavigate()

  useEffect(() => {
    if (resendCooldown === 0) return
    const timer = setTimeout(() => setResendCooldown((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (mode === 'sign-up' && !gender) {
      toast.error('Please select a gender.')
      return
    }
    setIsSubmitting(true)
    try {
      if (mode === 'sign-up') {
        await signUpWithEmail(
          {
            firstName,
            middleName: middleName.trim() || undefined,
            lastName,
            contactNumber,
            dateOfBirth,
            gender: gender as Gender,
          },
          email,
          password,
        )
      } else {
        await signInWithEmail(email, password)
      }
      navigate('/')
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'auth'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function sendResetEmail() {
    setIsSubmitting(true)
    try {
      await requestPasswordReset(email)
      setResetEmailSent(true)
      setResendCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (error) {
      // Never reveal whether an email is registered — treat "no such account" as
      // success too, so this form can't be used to probe for valid accounts.
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      if (code === 'auth/user-not-found') {
        setResetEmailSent(true)
        setResendCooldown(RESEND_COOLDOWN_SECONDS)
      } else {
        toast.error(getFriendlyErrorMessage(error, 'auth'))
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleForgotPassword(event: FormEvent) {
    event.preventDefault()
    await sendResetEmail()
  }

  async function handleResend() {
    if (resendCount >= MAX_RESEND_ATTEMPTS) return
    setResendCount((count) => count + 1)
    await sendResetEmail()
  }

  function backToSignIn() {
    setMode('sign-in')
    setResetEmailSent(false)
    setResendCooldown(0)
    setResendCount(0)
  }

  const descriptions = {
    'sign-in': 'Sign in to join the waitlist for your next race.',
    'sign-up': 'Create an account to join the waitlist for your next race.',
    'forgot-password': resetEmailSent
      ? 'Check your inbox for a link to reset your password. It may take a few minutes to arrive.'
      : "Enter the email on your account and we'll send you a link to reset your password.",
  }

  return (
    <StartLine title={TITLES[mode]} description={descriptions[mode]}>
      {mode === 'forgot-password' ? (
        resetEmailSent ? (
          <div className="flex flex-col gap-3">
            {resendCount >= MAX_RESEND_ATTEMPTS ? (
              <p className="text-center">
                Still nothing? Email{' '}
                <a href="mailto:support@arsdreamsports.com" className="text-white underline underline-offset-4">
                  support@arsdreamsports.com
                </a>{' '}
                and we'll help you get back in.
              </p>
            ) : (
              <Button
                type="button"
                loading={isSubmitting}
                disabled={resendCooldown > 0}
                className={MAIN_BUTTON}
                onClick={handleResend}
              >
                {resendCooldown > 0 ? `Resend link in ${resendCooldown}s` : 'Resend link'}
              </Button>
            )}
            <Button type="button" className={QUIET_BUTTON} onClick={backToSignIn}>
              Back to sign in
            </Button>
          </div>
        ) : (
          <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reset-email">Email</Label>
              <Input
                id="reset-email"
                autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" loading={isSubmitting} className={cn(MAIN_BUTTON, 'mt-2')}>
              Send reset link
            </Button>
            <button
              type="button"
              className="py-2 text-center underline underline-offset-4"
              onClick={backToSignIn}
            >
              Back to sign in
            </button>
          </form>
        )
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {mode === 'sign-up' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="firstName">First name</Label>
                <Input
                  id="firstName"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="middleName">Middle name (optional)</Label>
                <Input
                  id="middleName"
                  autoComplete="additional-name"
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lastName">Last name</Label>
                <Input
                  id="lastName"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contactNumber">Contact number</Label>
                <Input
                  id="contactNumber"
                  autoComplete="tel"
                  type="tel"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dateOfBirth">Date of birth</Label>
                <Input
                  id="dateOfBirth"
                  autoComplete="bday"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="gender">Gender</Label>
                <Select value={gender} onValueChange={(value) => setGender(value as Gender)}>
                  <SelectTrigger id="gender">
                    <SelectValue placeholder="Select…" />
                  </SelectTrigger>
                  <SelectContent className="dark">
                    {GENDER_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              autoComplete="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              {mode === 'sign-in' && (
                <button
                  type="button"
                  className="py-1 text-sm underline underline-offset-4"
                  onClick={() => setMode('forgot-password')}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <Input
              id="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
          </div>
          {mode === 'sign-up' && (
            <p className="text-sm">
              By creating an account, you agree to our{' '}
              <Link to="/terms" className="text-white underline underline-offset-4">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-white underline underline-offset-4">
                Privacy Policy
              </Link>
              .
            </p>
          )}
          <Button type="submit" loading={isSubmitting} className={cn(MAIN_BUTTON, 'mt-2')}>
            {mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
      )}

      {mode !== 'forgot-password' && (
        <p className="mt-3 text-center">
          {mode === 'sign-in' ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            className="font-medium text-white underline underline-offset-4"
            onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          >
            {mode === 'sign-in' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      )}
    </StartLine>
  )
}
