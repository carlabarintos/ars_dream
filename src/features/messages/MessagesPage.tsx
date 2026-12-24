import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Spinner } from '@/components/ui/spinner'
import { useAuthStore } from '@/features/auth/auth-store'
import { formatUserName, useUserProfilesByIds } from '@/features/auth/use-user-profiles'
import { CityHeader } from '@/features/marketing/CityFlight'
import { useUserRegistrations } from '@/features/registrations/use-registrations'

import { isAnnouncementVisibleTo, markPersonalThreadRead, sendGroupMessage, sendPersonalMessage } from './api'
import { ThreadView } from './ThreadView'
import { useAnnouncements, useGroupMessages, usePersonalThreadMessages } from './use-messages'

function formatAnnouncementDate(timestamp: { toDate: () => Date } | null) {
  if (!timestamp) return 'just now'
  return timestamp.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function SupportTab({ uid }: { uid: string }) {
  const { messages, isLoading } = usePersonalThreadMessages(uid)

  useEffect(() => {
    if (!isLoading && messages.length > 0) {
      void markPersonalThreadRead(uid, 'user')
    }
  }, [uid, isLoading, messages.length])

  return (
    <ThreadView
      messages={messages}
      isLoading={isLoading}
      currentUserId={uid}
      getSenderLabel={(message) =>
        (message.senderRole === 'admin' ? 'Support team' : 'You') +
        (message.registrationLabel ? ` · re: ${message.registrationLabel}` : '')
      }
      showEventLabels
      placeholder="Ask us anything about your booking…"
      emptyMessage="No messages yet — send us a question and our team will get back to you."
      onSend={(text) => sendPersonalMessage(uid, uid, 'user', text)}
    />
  )
}

function AnnouncementsTab({ uid }: { uid: string }) {
  const { announcements, isLoading } = useAnnouncements()
  const { registrations } = useUserRegistrations(uid)

  const visibleAnnouncements = announcements.filter((a) => isAnnouncementVisibleTo(a, uid, registrations))

  if (isLoading) return (
    <div className="flex justify-center py-8">
      <Spinner />
    </div>
  )
  if (visibleAnnouncements.length === 0) {
    return <p className="text-muted-foreground text-sm">No announcements yet.</p>
  }

  return (
    <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
      {visibleAnnouncements.map((announcement) => (
        <div
          key={announcement.id}
          className="border-border bg-card overflow-hidden rounded-2xl border shadow-sm"
        >
          {announcement.bannerImageUrl && (
            <div
              className="h-32 w-full bg-cover bg-center"
              style={{ backgroundImage: `url(${announcement.bannerImageUrl})` }}
            />
          )}
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-medium">{announcement.title}</h3>
              <span className="text-muted-foreground shrink-0 text-xs">{formatAnnouncementDate(announcement.createdAt)}</span>
            </div>
            <p className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">{announcement.body}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function CommunityTab({ uid }: { uid: string }) {
  const { messages, isLoading } = useGroupMessages()
  const profiles = useUserProfilesByIds(messages.map((m) => m.senderId))
  const role = useAuthStore((state) => state.profile?.role)

  return (
    <ThreadView
      messages={messages}
      isLoading={isLoading}
      currentUserId={uid}
      getSenderLabel={(message) =>
        message.senderId === uid
          ? 'You'
          : formatUserName(profiles[message.senderId]) + (message.senderRole === 'admin' ? ' (Staff)' : '')
      }
      placeholder="Share something with the community…"
      emptyMessage="No messages yet — be the first to say hello."
      onSend={(text) => sendGroupMessage(uid, role === 'admin' ? 'admin' : 'user', text)}
    />
  )
}

export function MessagesPage() {
  const { state } = useLocation()
  const uid = useAuthStore((state) => state.firebaseUser?.uid)
  const role = useAuthStore((state) => state.profile?.role)

  if (!uid) return null

  return (
    <>
      <CityHeader
        title="Let's Talk"
        description="Chat with our team, catch up on announcements, or say hi to other travelers."
      />

      <Tabs defaultValue={state?.tab ?? (role === 'admin' ? 'announcements' : 'support')}>
        <div className="relative z-10 mx-auto -mt-10 max-w-2xl px-4 sm:-mt-12">
          <TabsList className="border-border bg-card h-auto w-full gap-1 rounded-2xl border p-1.5 shadow-lg sm:p-2">
            {role !== 'admin' && (
              <TabsTrigger value="support" className="rounded-xl py-2">
                Support
              </TabsTrigger>
            )}
            <TabsTrigger value="announcements" className="rounded-xl py-2">
              Announcements
            </TabsTrigger>
            <TabsTrigger value="community" className="rounded-xl py-2">
              Community
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-8">
          {role !== 'admin' && (
            <TabsContent value="support">
              <SupportTab uid={uid} />
            </TabsContent>
          )}
          <TabsContent value="announcements">
            <AnnouncementsTab uid={uid} />
          </TabsContent>
          <TabsContent value="community">
            <CommunityTab uid={uid} />
          </TabsContent>
        </div>
      </Tabs>
    </>
  )
}
