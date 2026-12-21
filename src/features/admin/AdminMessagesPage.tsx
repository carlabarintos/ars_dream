import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { EyeIcon, PaperclipIcon, PenLineIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { RichTextEditor } from '@/features/admin/RichTextEditor'
import { useAuthStore } from '@/features/auth/auth-store'
import { formatUserName, useAllUsers, useUserProfilesByIds } from '@/features/auth/use-user-profiles'
import { useAllMarathons } from '@/features/marathons/use-marathons'
import {
  createAnnouncement,
  deleteAnnouncement,
  getGroupEmailSettings,
  saveGroupEmailSettings,
  sendGroupEmail,
  subscribeToGroupEmailLog,
  uploadGroupEmailAttachment,
  uploadGroupEmailImage,
  markPersonalThreadRead,
  sendPersonalMessage,
  uploadAnnouncementBanner,
  type AnnouncementInput,
  type GroupEmailSettings,
} from '@/features/messages/api'
import { ThreadView } from '@/features/messages/ThreadView'
import { useAllPersonalThreads, useAnnouncements, usePersonalThreadMessages } from '@/features/messages/use-messages'
import type { AnnouncementAudience, GroupEmailLog, PersonalThread } from '@/types'

import { DEFAULT_GROUP_EMAIL_FROM_NAME, groupEmailHtml, stripUnsafeHtml } from '../../../functions/src/email-template'

function formatThreadTime(timestamp: PersonalThread['lastMessageAt']) {
  if (!timestamp) return '—'
  return timestamp.toDate().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function PersonalThreadDialog({ thread, adminUid }: { thread: PersonalThread; adminUid: string }) {
  const [open, setOpen] = useState(false)
  const { messages, isLoading } = usePersonalThreadMessages(thread.userId)
  const profiles = useUserProfilesByIds([
    thread.userId,
    ...messages.filter((m) => m.senderRole === 'admin').map((m) => m.senderId),
  ])
  const userName = formatUserName(profiles[thread.userId])

  useEffect(() => {
    if (open) void markPersonalThreadRead(thread.userId, 'admin')
  }, [open, thread.userId])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {thread.unreadByAdmin ? 'Reply (new)' : 'Reply'}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{userName}</DialogTitle>
          <DialogDescription>Private support thread with this user.</DialogDescription>
        </DialogHeader>
        <ThreadView
          messages={messages}
          isLoading={isLoading}
          currentUserId={adminUid}
          ownRole="admin"
          getSenderLabel={(message) =>
            (message.senderRole === 'admin' ? `Admin (${formatUserName(profiles[message.senderId])})` : userName) +
            (message.registrationLabel ? ` · re: ${message.registrationLabel}` : '')
          }
          showEventLabels
          placeholder="Reply to this user…"
          onSend={(text) => sendPersonalMessage(thread.userId, adminUid, 'admin', text)}
        />
      </DialogContent>
    </Dialog>
  )
}

function SupportInboxTab() {
  const adminUid = useAuthStore((state) => state.firebaseUser?.uid)
  const { threads, isLoading } = useAllPersonalThreads()
  const profiles = useUserProfilesByIds(threads.map((t) => t.userId))

  if (!adminUid) return null
  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>
  if (threads.length === 0) return <p className="text-muted-foreground text-sm">No support conversations yet.</p>

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>User</TableHead>
          <TableHead>Last message</TableHead>
          <TableHead>When</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {threads.map((thread) => (
          <TableRow key={thread.userId}>
            <TableCell className="font-medium">
              <div className="flex items-center gap-2">
                {formatUserName(profiles[thread.userId])}
                {thread.unreadByAdmin && <Badge variant="success">New</Badge>}
              </div>
            </TableCell>
            <TableCell className="text-muted-foreground max-w-xs truncate">{thread.lastMessageText ?? '—'}</TableCell>
            <TableCell className="text-muted-foreground">{formatThreadTime(thread.lastMessageAt)}</TableCell>
            <TableCell className="text-right">
              <PersonalThreadDialog thread={thread} adminUid={adminUid} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const AUDIENCE_OPTIONS: { value: AnnouncementAudience; label: string }[] = [
  { value: 'all', label: 'All users' },
  { value: 'marathon', label: 'Registrants of a marathon' },
  { value: 'marathon_confirmed', label: 'Confirmed registrants of a marathon' },
  { value: 'users', label: 'Specific users' },
]

function UserMultiSelect({
  selectedUserIds,
  onChange,
}: {
  selectedUserIds: string[]
  onChange: (userIds: string[]) => void
}) {
  const { profiles } = useAllUsers()
  const [search, setSearch] = useState('')
  const selectedProfiles = useUserProfilesByIds(selectedUserIds)

  const filteredProfiles = profiles
    .filter((profile) => !selectedUserIds.includes(profile.uid))
    .filter((profile) => {
      if (!search.trim()) return true
      const query = search.trim().toLowerCase()
      return (
        formatUserName(profile).toLowerCase().includes(query) ||
        (profile.email ?? '').toLowerCase().includes(query)
      )
    })

  function toggleUser(uid: string) {
    onChange([...selectedUserIds, uid])
  }

  function removeUser(uid: string) {
    onChange(selectedUserIds.filter((id) => id !== uid))
  }

  return (
    <div className="flex flex-col gap-2">
      {selectedUserIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedUserIds.map((uid) => (
            <Badge key={uid} variant="secondary" className="gap-1">
              {formatUserName(selectedProfiles[uid])}
              <button type="button" onClick={() => removeUser(uid)} aria-label="Remove user">
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <Input
        placeholder="Search users by name or email…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="max-h-40 overflow-y-auto rounded-md border border-border">
        {filteredProfiles.length === 0 ? (
          <p className="text-muted-foreground p-3 text-center text-xs">No matching users.</p>
        ) : (
          filteredProfiles.map((profile) => (
            <button
              key={profile.uid}
              type="button"
              onClick={() => toggleUser(profile.uid)}
              className="hover:bg-secondary flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-sm last:border-b-0"
            >
              <span>{formatUserName(profile)}</span>
              <span className="text-muted-foreground text-xs">{profile.email}</span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

function AnnouncementsTab() {
  const adminUid = useAuthStore((state) => state.firebaseUser?.uid)
  const { announcements, isLoading } = useAnnouncements()
  const { marathons } = useAllMarathons()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [bannerFile, setBannerFile] = useState<File | null>(null)
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState('')
  const [feedDeadline, setFeedDeadline] = useState('')
  const [audience, setAudience] = useState<AnnouncementAudience>('all')
  const [targetMarathonId, setTargetMarathonId] = useState('')
  const [targetUserIds, setTargetUserIds] = useState<string[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const marathonById = useMemo(() => new Map(marathons.map((m) => [m.id, m])), [marathons])

  function resetForm() {
    setTitle('')
    setBody('')
    setBannerFile(null)
    setBannerPreviewUrl('')
    setFeedDeadline('')
    setAudience('all')
    setTargetMarathonId('')
    setTargetUserIds([])
  }

  function handleBannerFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBannerFile(file)
    setBannerPreviewUrl(URL.createObjectURL(file))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!adminUid) return
    if ((audience === 'marathon' || audience === 'marathon_confirmed') && !targetMarathonId) {
      toast.error('Choose a marathon to target.')
      return
    }
    if (audience === 'users' && targetUserIds.length === 0) {
      toast.error('Choose at least one user to target.')
      return
    }

    setIsSubmitting(true)
    try {
      const bannerImageUrl = bannerFile ? await uploadAnnouncementBanner(bannerFile) : undefined
      const input: AnnouncementInput = {
        title: title.trim(),
        body: body.trim(),
        audience,
        ...(bannerImageUrl ? { bannerImageUrl } : {}),
        ...(feedDeadline ? { feedDeadline: new Date(feedDeadline) } : {}),
        ...(audience === 'marathon' || audience === 'marathon_confirmed' ? { targetMarathonId } : {}),
        ...(audience === 'users' ? { targetUserIds } : {}),
      }
      await createAnnouncement(input, adminUid)
      resetForm()
      toast.success('Announcement posted.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleDelete(announcementId: string) {
    setDeletingId(announcementId)
    try {
      await deleteAnnouncement(announcementId)
      toast.success('Announcement removed.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-md border border-border p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="announcement-title">Title</Label>
          <Input id="announcement-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="announcement-body">Message</Label>
          <Textarea id="announcement-body" value={body} onChange={(e) => setBody(e.target.value)} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="announcement-banner">Banner image (optional)</Label>
          {bannerPreviewUrl && (
            <img
              src={bannerPreviewUrl}
              alt=""
              className="h-32 w-full rounded-md border border-border object-cover"
            />
          )}
          <Input id="announcement-banner" type="file" accept="image/*" onChange={handleBannerFileChange} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="announcement-feed-deadline">Show in feed until (optional)</Label>
          <Input
            id="announcement-feed-deadline"
            type="date"
            value={feedDeadline}
            onChange={(e) => setFeedDeadline(e.target.value)}
          />
          <p className="text-muted-foreground text-xs">
            After this date the announcement drops off the Home feed, but stays visible in Messages →
            Announcements. Leave blank to show indefinitely.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Send to</Label>
          <Select value={audience} onValueChange={(value) => setAudience(value as AnnouncementAudience)}>
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUDIENCE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {(audience === 'marathon' || audience === 'marathon_confirmed') && (
          <div className="flex flex-col gap-1.5">
            <Label>Marathon</Label>
            <Select value={targetMarathonId} onValueChange={setTargetMarathonId}>
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue placeholder="Choose a marathon…" />
              </SelectTrigger>
              <SelectContent>
                {marathons.map((marathon) => (
                  <SelectItem key={marathon.id} value={marathon.id}>
                    {marathon.title} ({marathon.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {audience === 'marathon_confirmed' && (
              <p className="text-muted-foreground text-xs">
                Registrants whose deposit has been approved and whose booking isn't cancelled.
              </p>
            )}
          </div>
        )}

        {audience === 'users' && (
          <div className="flex flex-col gap-1.5">
            <Label>Users</Label>
            <UserMultiSelect selectedUserIds={targetUserIds} onChange={setTargetUserIds} />
          </div>
        )}

        <Button type="submit" className="self-start" loading={isSubmitting}>
          Post announcement
        </Button>
      </form>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : announcements.length === 0 ? (
        <p className="text-muted-foreground text-sm">No announcements posted yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {announcements.map((announcement) => (
            <div key={announcement.id} className="flex items-start justify-between gap-3 rounded-md border border-border p-4">
              <div className="flex gap-3">
                {announcement.bannerImageUrl && (
                  <img
                    src={announcement.bannerImageUrl}
                    alt=""
                    className="size-16 shrink-0 rounded-md object-cover"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{announcement.title}</h3>
                    <Badge variant="secondary">
                      {announcement.audience === 'all'
                        ? 'All users'
                        : announcement.audience === 'marathon'
                          ? `Marathon: ${marathonById.get(announcement.targetMarathonId ?? '')?.title ?? 'Unknown'}`
                          : announcement.audience === 'marathon_confirmed'
                            ? `Confirmed: ${marathonById.get(announcement.targetMarathonId ?? '')?.title ?? 'Unknown'}`
                            : `${announcement.targetUserIds?.length ?? 0} ${announcement.targetUserIds?.length === 1 ? 'user' : 'users'}`}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm whitespace-pre-wrap">{announcement.body}</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={deletingId === announcement.id}
                onClick={() => handleDelete(announcement.id)}
              >
                Delete
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Edits the From name and the signature (text and images, e.g. a banner) of every group email. */
function GroupEmailSettingsDialog({
  settings,
  onSaved,
}: {
  settings: GroupEmailSettings
  onSaved: (settings: GroupEmailSettings) => void
}) {
  const [open, setOpen] = useState(false)
  const [fromName, setFromName] = useState(settings.fromName)
  const [draft, setDraft] = useState(settings.signatureHtml)
  const [isSaving, setIsSaving] = useState(false)
  const [uploadingImages, setUploadingImages] = useState(0)

  async function uploadImage(file: File) {
    setUploadingImages((count) => count + 1)
    try {
      return await uploadGroupEmailImage(file)
    } finally {
      setUploadingImages((count) => count - 1)
    }
  }

  async function handleSave() {
    const empty = !new DOMParser().parseFromString(draft, 'text/html').body.textContent?.trim() && !/<img\b/i.test(draft)
    setIsSaving(true)
    try {
      const saved = { fromName: fromName.trim(), signatureHtml: empty ? '' : draft }
      await saveGroupEmailSettings(saved)
      onSaved(saved)
      toast.success('Email settings saved.')
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setFromName(settings.fromName)
          setDraft(settings.signatureHtml)
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <PenLineIcon />
          From &amp; signature
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>From &amp; signature</DialogTitle>
          <DialogDescription>Used on every group email, for all admins.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-email-from-name">From name</Label>
          <Input
            id="group-email-from-name"
            placeholder={DEFAULT_GROUP_EMAIL_FROM_NAME}
            value={fromName}
            onChange={(e) => setFromName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Signature</Label>
          <RichTextEditor initialHtml={settings.signatureHtml} onChange={setDraft} onUploadImage={uploadImage} />
          <p className="text-muted-foreground text-xs">
            Added to the end of the message. Insert an image for a banner. Leave it empty for no signature.
          </p>
        </div>
        {uploadingImages > 0 && <p className="text-muted-foreground text-xs">Uploading image…</p>}
        <div className="flex justify-end">
          <Button type="button" loading={isSaving} disabled={uploadingImages > 0} onClick={handleSave}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The email as recipients will see it, built by the same groupEmailHtml the server sends. */
function GroupEmailPreview({
  subject,
  html,
  settings,
  to,
  cc,
  attachments,
  disabled,
}: {
  subject: string
  html: string
  settings: GroupEmailSettings
  to: string
  cc: string
  attachments: File[]
  disabled: boolean
}) {
  const profile = useAuthStore((state) => state.profile)
  const [frameHeight, setFrameHeight] = useState(200)

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          <EyeIcon />
          Preview
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{subject.trim() || '(no subject)'}</DialogTitle>
          <DialogDescription>Preview: this is how the email will look to recipients.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-border pb-3 text-sm">
          <dt className="text-muted-foreground">From</dt>
          <dd>
            {settings.fromName.trim() || DEFAULT_GROUP_EMAIL_FROM_NAME} <span className="text-muted-foreground">(replies to {profile?.email ?? 'you'})</span>
          </dd>
          <dt className="text-muted-foreground">Bcc</dt>
          <dd>{to}</dd>
          {cc.trim() && (
            <>
              <dt className="text-muted-foreground">Cc</dt>
              <dd className="break-all">{cc}</dd>
            </>
          )}
        </dl>
        <iframe
          title="Email preview"
          // No scripts; same-origin only so the frame can be sized to its content.
          sandbox="allow-same-origin"
          srcDoc={`<!doctype html><html><body style="margin: 0;">${groupEmailHtml(stripUnsafeHtml(html), stripUnsafeHtml(settings.signatureHtml))}</body></html>`}
          className="w-full rounded-md border border-border bg-white"
          style={{ height: frameHeight }}
          onLoad={(event) => setFrameHeight((event.currentTarget.contentDocument?.body.scrollHeight ?? 184) + 16)}
        />
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((file, index) => (
              <Badge key={`${file.name}-${index}`} variant="secondary" className="gap-1">
                <PaperclipIcon className="size-3" />
                {file.name} ({Math.ceil(file.size / 1024)} KB)
              </Badge>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function GroupEmailTab() {
  const { marathons } = useAllMarathons()
  const [audience, setAudience] = useState<AnnouncementAudience>('all')
  const [targetMarathonId, setTargetMarathonId] = useState('')
  const [targetUserIds, setTargetUserIds] = useState<string[]>([])
  const [cc, setCc] = useState('')
  const [subject, setSubject] = useState('')
  const [html, setHtml] = useState('')
  const [editorKey, setEditorKey] = useState(0)
  const [attachments, setAttachments] = useState<File[]>([])
  const [isSending, setIsSending] = useState(false)
  const [uploadingImages, setUploadingImages] = useState(0)
  const [settings, setSettings] = useState<GroupEmailSettings>({ fromName: '', signatureHtml: '' })

  useEffect(() => {
    getGroupEmailSettings().then(setSettings, () => toast.error("Couldn't load the email settings."))
  }, [])

  const [sentEmails, setSentEmails] = useState<GroupEmailLog[] | null>(null)
  useEffect(() => subscribeToGroupEmailLog(setSentEmails), [])
  const marathonTitle = (id: string | undefined) => marathons.find((m) => m.id === id)?.title ?? 'Unknown'

  async function uploadImage(file: File) {
    setUploadingImages((count) => count + 1)
    try {
      return await uploadGroupEmailImage(file)
    } finally {
      setUploadingImages((count) => count - 1)
    }
  }

  function handleAttach(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    const total = [...attachments, ...files].reduce((sum, file) => sum + file.size, 0)
    if (total > 25 * 1024 * 1024) {
      toast.error('Attachments can add up to 25MB.')
      return
    }
    setAttachments([...attachments, ...files])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const message = new DOMParser().parseFromString(html, 'text/html').body
    if (!message.textContent?.trim() && !message.querySelector('img')) {
      toast.error('Write a message.')
      return
    }
    if ((audience === 'marathon' || audience === 'marathon_confirmed') && !targetMarathonId) {
      toast.error('Choose a marathon to email.')
      return
    }
    if (audience === 'users' && targetUserIds.length === 0) {
      toast.error('Choose at least one user to email.')
      return
    }
    const ccList = cc.split(/[\s,;]+/).filter(Boolean)
    const invalidCc = ccList.filter((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    if (invalidCc.length > 0) {
      toast.error(`Invalid CC email(s): ${invalidCc.join(', ')}`)
      return
    }
    if (!window.confirm(`Send "${subject.trim()}" by email now? This can't be undone.`)) return

    setIsSending(true)
    try {
      const attachmentPaths = await Promise.all(attachments.map(uploadGroupEmailAttachment))
      const { sent, failed } = await sendGroupEmail({
        audience,
        ...(audience === 'marathon' || audience === 'marathon_confirmed' ? { targetMarathonId } : {}),
        ...(audience === 'users' ? { targetUserIds } : {}),
        cc: ccList,
        subject: subject.trim(),
        html,
        attachmentPaths,
      })
      if (failed > 0) {
        toast.error(`Sent to ${sent}, but ${failed} failed. Check the function logs before resending.`)
      } else {
        toast.success(`Email sent to ${sent} ${sent === 1 ? 'person' : 'people'}.`)
        setSubject('')
        setHtml('')
        setEditorKey((key) => key + 1)
        setAttachments([])
        setCc('')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-md border border-border p-4">
        <div className="flex flex-col gap-1.5">
          <Label>To</Label>
          <Select value={audience} onValueChange={(value) => setAudience(value as AnnouncementAudience)}>
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUDIENCE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {(audience === 'marathon' || audience === 'marathon_confirmed') && (
          <div className="flex flex-col gap-1.5">
            <Label>Marathon</Label>
            <Select value={targetMarathonId} onValueChange={setTargetMarathonId}>
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue placeholder="Choose a marathon…" />
              </SelectTrigger>
              <SelectContent>
                {marathons.map((marathon) => (
                  <SelectItem key={marathon.id} value={marathon.id}>
                    {marathon.title} ({marathon.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {audience === 'marathon_confirmed' && (
              <p className="text-muted-foreground text-xs">
                Registrants whose deposit has been approved and whose booking isn't cancelled.
              </p>
            )}
          </div>
        )}

        {audience === 'users' && (
          <div className="flex flex-col gap-1.5">
            <Label>Users</Label>
            <UserMultiSelect selectedUserIds={targetUserIds} onChange={setTargetUserIds} />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-email-cc">Cc (optional)</Label>
          <Input
            id="group-email-cc"
            placeholder="name@example.com, other@example.com"
            value={cc}
            onChange={(e) => setCc(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-email-subject">Subject</Label>
          <Input id="group-email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-email-body">Message</Label>
          <RichTextEditor key={editorKey} id="group-email-body" onChange={setHtml} onUploadImage={uploadImage} />
          {uploadingImages > 0 && <p className="text-muted-foreground text-xs">Uploading image…</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((file, index) => (
                <Badge key={`${file.name}-${index}`} variant="secondary" className="gap-1">
                  <PaperclipIcon className="size-3" />
                  {file.name} ({Math.ceil(file.size / 1024)} KB)
                  <button
                    type="button"
                    onClick={() => setAttachments(attachments.filter((_, i) => i !== index))}
                    aria-label={`Remove ${file.name}`}
                  >
                    <XIcon className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          <Label className="self-start">
            <span className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-primary hover:underline">
              <PaperclipIcon className="size-4" />
              Attach files
            </span>
            <input type="file" multiple className="sr-only" onChange={handleAttach} />
          </Label>
        </div>
        <p className="text-muted-foreground text-xs">
          Sent as a plain email with the shared From name and signature. Recipients are BCC'd so they can't see each other; Cc'd
          addresses are visible to everyone. Replies go to your email.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={isSending} disabled={uploadingImages > 0}>
            Send email
          </Button>
          <GroupEmailPreview
            subject={subject}
            html={html}
            settings={settings}
            to={
              audience === 'users'
                ? `${targetUserIds.length} selected ${targetUserIds.length === 1 ? 'user' : 'users'}`
                : audience === 'all'
                  ? 'All users'
                  : `${AUDIENCE_OPTIONS.find((option) => option.value === audience)!.label}: ${marathons.find((m) => m.id === targetMarathonId)?.title ?? '(no marathon chosen)'}`
            }
            cc={cc}
            attachments={attachments}
            disabled={uploadingImages > 0}
          />
          <GroupEmailSettingsDialog settings={settings} onSaved={setSettings} />
        </div>
      </form>

      <div className="flex flex-col gap-3">
        <h3 className="font-medium">Sent emails</h3>
        {sentEmails === null ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : sentEmails.length === 0 ? (
          <p className="text-muted-foreground text-sm">No group emails sent yet.</p>
        ) : (
          sentEmails.map((email) => (
            <details key={email.id} className="rounded-md border border-border p-4">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <span className="font-medium">{email.subject}</span>
                <Badge variant="secondary">
                  {email.audience === 'all'
                    ? 'All users'
                    : email.audience === 'marathon'
                      ? `Marathon: ${marathonTitle(email.targetMarathonId)}`
                      : email.audience === 'marathon_confirmed'
                        ? `Confirmed: ${marathonTitle(email.targetMarathonId)}`
                        : 'Specific users'}
                </Badge>
                <span className="text-muted-foreground text-sm">
                  {formatThreadTime(email.sentAt)} · {email.recipients.length} sent
                  {email.cc.length > 0 && `, ${email.cc.length} CC`}
                </span>
                {email.failedEmails.length > 0 && <Badge variant="destructive">{email.failedEmails.length} failed</Badge>}
              </summary>
              <div className="mt-3 flex flex-col gap-2 text-sm">
                {email.cc.length > 0 && <p><span className="text-muted-foreground">CC:</span> {email.cc.join(', ')}</p>}
                <p className="break-words"><span className="text-muted-foreground">To (BCC):</span> {email.recipients.join(', ')}</p>
                {email.failedEmails.length > 0 && (
                  <p className="text-destructive break-words">Failed: {email.failedEmails.join(', ')}</p>
                )}
              </div>
            </details>
          ))
        )}
      </div>
    </div>
  )
}

export function AdminMessagesPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="font-display text-3xl tracking-wide">Messages</h1>
        <p className="text-muted-foreground mt-1">Reply to user support threads, post announcements and email groups.</p>
      </div>

      <Tabs defaultValue="support">
        <TabsList>
          <TabsTrigger value="support">Support inbox</TabsTrigger>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
          <TabsTrigger value="email">Email</TabsTrigger>
        </TabsList>
        <TabsContent value="support">
          <SupportInboxTab />
        </TabsContent>
        <TabsContent value="announcements">
          <AnnouncementsTab />
        </TabsContent>
        <TabsContent value="email">
          <GroupEmailTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
