import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { shrinkMarathonImages } from '@/features/marathons/api'

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** Makes every marathon image uploaded before the app shrank uploads itself quicker to load. */
export function ShrinkImagesButton() {
  const [isBusy, setIsBusy] = useState(false)

  async function handleClick() {
    setIsBusy(true)
    try {
      const { processed, failed, bytesBefore, bytesAfter } = await shrinkMarathonImages()
      if (processed > 0) toast.success(`${processed} images sped up: ${mb(bytesBefore)} → ${mb(bytesAfter)}.`)
      if (failed > 0) toast.error(`${failed} images couldn't be processed. They still work as before.`)
      if (processed + failed === 0) toast.success('All images are already fast.')
    } catch (error) {
      console.error(error)
      toast.error('This stopped before finishing. Click Speed Up Images again to continue where it left off.')
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Button variant="outline" loading={isBusy} onClick={handleClick}>
      {isBusy ? 'Speeding Up Images…' : 'Speed Up Images'}
    </Button>
  )
}
