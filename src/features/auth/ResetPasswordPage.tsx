import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageSpinner } from '@/components/ui/spinner'
import { auth } from '@/firebase/config'
import { cn } from '@/lib/utils'
import { getFriendlyErrorMessage } from '@/lib/friendly-error'
import { MAIN_BUTTON, StartLine } from './StartLine'

type Status = 'verifying' | 'ready' | 'invalid' | 'success'

/**
 * Self-hosted handler for Firebase's password-reset email links, so the flow
 * stays on-brand instead of dropping registrants on Firebase's default hosted
 * page. Only takes effect once Firebase Console → Authentication → Templates
 * → Password reset → "customize action URL" is pointed at this route
 * (`/reset-password`) — see the production deployment notes in CLAUDE.md.
 * Until that's configured (and always on the local emulator, which ignores
 * that setting), reset links open the emulator/default Firebase page instead.
 */
export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const oobCode = searchParams.get('oobCode')
  const navigate = useNavigate()

  const [status, setStatus] = useState<Status>('verifying')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!oobCode) {
      setStatus('invalid')
      return
    }
    verifyPasswordResetCode(auth, oobCode)
      .then((verifiedEmail) => {
        setEmail(verifiedEmail)
        setStatus('ready')
      })
      .catch(() => setStatus('invalid'))
  }, [oobCode])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!oobCode) return
    setIsSubmitting(true)
    try {
      await confirmPasswordReset(auth, oobCode, password)
      setStatus('success')
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'auth'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const descriptions: Record<Status, string> = {
    verifying: 'Checking your reset link…',
    ready: `Choose a new password for ${email}.`,
    invalid: 'This reset link is invalid or has expired. Please request a new one.',
    success: 'Your password has been reset. You can now sign in.',
  }

  return (
    <StartLine title="Reset your password." description={descriptions[status]}>
      {status === 'verifying' && <PageSpinner label="Verifying…" />}
      {status === 'invalid' && (
        <Button className={MAIN_BUTTON} onClick={() => navigate('/sign-in')}>
          Back to sign in
        </Button>
      )}
      {status === 'success' && (
        <Button className={MAIN_BUTTON} onClick={() => navigate('/sign-in')}>
          Continue to sign in
        </Button>
      )}
      {status === 'ready' && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              autoComplete="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
              autoFocus
            />
          </div>
          <Button type="submit" loading={isSubmitting} className={cn(MAIN_BUTTON, 'mt-2')}>
            Reset password
          </Button>
        </form>
      )}
    </StartLine>
  )
}
