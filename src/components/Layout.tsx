import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LogOutIcon, MoonIcon, SunIcon, UserPenIcon } from 'lucide-react'

import { BottomNav } from '@/components/BottomNav'
import { InstallAppButton } from '@/components/InstallAppButton'
import { LogoBadge } from '@/components/LogoBadge'
import { NotificationBell } from '@/components/NotificationBell'
import { NotificationPrompt } from '@/components/NotificationPrompt'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { signOutUser } from '@/features/auth/auth-actions'
import { useAuthStore } from '@/features/auth/auth-store'
import { useThemeStore } from '@/lib/theme-store'
import { cn } from '@/lib/utils'

function ThemeToggle() {
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggleTheme)

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const firebaseUser = useAuthStore((state) => state.firebaseUser)
  const isLoading = useAuthStore((state) => state.isLoading)
  const { pathname } = useLocation()
  // These pages are one night scene whatever the theme, so the header and footer join it.
  const isForm = pathname === '/sign-in' || pathname === '/reset-password'
  const isNight = (pathname === '/' || isForm) && !firebaseUser && !isLoading

  return (
    <div className="flex min-h-svh flex-col">
      <header
        className={cn(
          // Solid, in the blue of the city headers: see-through, it turns murky once they scroll under it.
          'dark text-foreground sticky top-0 z-40',
          isNight ? 'bg-[#04122b]' : 'bg-[#1d67cd]',
        )}
      >
        <div
          className={cn(
            'mx-auto flex h-16 items-center justify-between px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))]',
            isNight ? 'max-w-7xl' : 'max-w-6xl',
          )}
        >
          <Link to="/" aria-label="ARS Dream">
            {isNight ? (
              // The logo file is dark on solid white: inverted and screened, the white drops out and the letters turn white.
              <LogoBadge
                className="rounded-none bg-transparent p-0 shadow-none"
                imgClassName="h-12 w-auto mix-blend-screen [filter:invert(1)_hue-rotate(180deg)_brightness(1.25)]"
              />
            ) : (
              <LogoBadge className="rounded-xl p-1.5 shadow-md" imgClassName="h-8 w-auto" />
            )}
          </Link>

          {isLoading ? null : firebaseUser ? (
            <div className="flex items-center gap-1">
              <InstallAppButton />
              <ThemeToggle />
              <NotificationBell />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button>
                    <Avatar>
                      <AvatarImage src={firebaseUser.photoURL ?? undefined} />
                      <AvatarFallback>
                        {(firebaseUser.displayName ?? firebaseUser.email ?? '?')[0].toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem asChild>
                    <Link to="/profile">
                      <UserPenIcon /> My profile
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => signOutUser()}>
                    <LogOutIcon /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <InstallAppButton />
              {!isNight && <ThemeToggle />}
              {pathname !== '/sign-in' && (
                <Button
                  size={isNight ? 'default' : 'sm'}
                  asChild
                  className="bg-[#17386f] bg-none text-white hover:bg-[#25509a]"
                >
                  <Link to="/sign-in">Sign in</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </header>
      <NotificationPrompt />
      <main className={cn('flex-1', firebaseUser && 'pb-16', isForm && 'flex flex-col')}>{children}</main>
      <footer
        className={cn(
          'border-border text-muted-foreground border-t px-4 py-6 text-center text-xs',
          firebaseUser && 'pb-16',
          isNight && 'dark border-transparent bg-[#04122b]',
          // The account forms are meant to fit on one screen.
          isForm && 'py-3',
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span>© {new Date().getFullYear()} ARS Dream Sports</span>
          <Link to="/terms" className="hover:text-foreground hover:underline">
            Terms of Service
          </Link>
          <Link to="/privacy" className="hover:text-foreground hover:underline">
            Privacy Policy
          </Link>
          <span>v{__APP_VERSION__}</span>
        </div>
      </footer>
      {firebaseUser && <BottomNav />}
    </div>
  )
}
