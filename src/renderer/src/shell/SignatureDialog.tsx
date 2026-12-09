import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  makeStyles,
  Tab,
  TabList,
  Text,
  tokens
} from '@fluentui/react-components'
import { useSignatures } from '../viewer/signatures'
import { useWorkspace } from '../store/workspace'

const CANVAS_WIDTH = 520
const CANVAS_HEIGHT = 180
const INK = '#1b1b1b'

const FONTS = ['Segoe Script', 'Ink Free', 'Brush Script MT', 'Lucida Handwriting', 'Segoe UI']

const useStyles = makeStyles({
  pad: {
    width: `${CANVAS_WIDTH}px`,
    maxWidth: '100%',
    height: `${CANVAS_HEIGHT}px`,
    display: 'block',
    marginTop: tokens.spacingVerticalM,
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    backgroundColor: '#ffffff',
    touchAction: 'none',
    cursor: 'crosshair'
  },
  row: { display: 'flex', gap: tokens.spacingHorizontalS, alignItems: 'center', marginTop: tokens.spacingVerticalS, flexWrap: 'wrap' },
  fontChoice: { fontSize: '26px', padding: `0 ${tokens.spacingHorizontalS}` }
})

type SignatureTab = 'draw' | 'type' | 'image'

/** Crops a canvas to the pixels that have ink in them. Returns null if it is blank. */
function trim(canvas: HTMLCanvasElement): { dataUrl: string; width: number; height: number } | null {
  const ctx = canvas.getContext('2d')!
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  }
  if (right < left || bottom < top) return null
  const pad = 4
  const w = right - left + 1 + pad * 2
  const h = bottom - top + 1 + pad * 2
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  out.getContext('2d')!.drawImage(canvas, left - pad, top - pad, w, h, 0, 0, w, h)
  return { dataUrl: out.toDataURL('image/png'), width: w, height: h }
}

export function SignatureDialog(): React.JSX.Element {
  const styles = useStyles()
  const open = useSignatures((s) => s.dialogOpen)
  const kind = useSignatures((s) => s.dialogKind)
  const noun = kind === 'initials' ? 'initials' : 'signature'
  const openDialog = useSignatures((s) => s.openDialog)
  const add = useSignatures((s) => s.add)
  const notify = useWorkspace((s) => s.notify)
  const [tab, setTab] = useState<SignatureTab>('draw')
  const [typed, setTyped] = useState('')
  const [font, setFont] = useState(FONTS[0])
  const [removeBackground, setRemoveBackground] = useState(true)
  const [imageName, setImageName] = useState('')
  const drawRef = useRef<HTMLCanvasElement>(null)
  const typedRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLCanvasElement>(null)
  const imageSource = useRef<HTMLImageElement | null>(null)
  const drawing = useRef<{ x: number; y: number } | null>(null)
  const [hasInk, setHasInk] = useState(false)

  const reset = (): void => {
    setTyped('')
    setImageName('')
    setHasInk(false)
    imageSource.current = null
    for (const ref of [drawRef, typedRef, imageRef]) {
      const canvas = ref.current
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    }
  }

  useEffect(() => {
    if (open) reset()
  }, [open])

  // The typed signature is redrawn whenever the text or font changes.
  useEffect(() => {
    const canvas = typedRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!typed) return
    ctx.fillStyle = INK
    ctx.textBaseline = 'middle'
    let size = 96
    ctx.font = `${size}px "${font}", cursive`
    while (ctx.measureText(typed).width > canvas.width - 40 && size > 20) {
      size -= 4
      ctx.font = `${size}px "${font}", cursive`
    }
    ctx.fillText(typed, 20, canvas.height / 2)
  }, [typed, font, tab, open])

  const drawImage = (): void => {
    const canvas = imageRef.current
    const image = imageSource.current
    if (!canvas || !image) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const ratio = Math.min((canvas.width - 20) / image.width, (canvas.height - 20) / image.height, 1)
    const w = image.width * ratio
    const h = image.height * ratio
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    if (removeBackground) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < pixels.data.length; i += 4) {
        const brightness = (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3
        // White and near-white paper becomes transparent; ink keeps its darkness.
        if (brightness > 215) pixels.data[i + 3] = 0
        else if (brightness > 150) pixels.data[i + 3] = Math.round(pixels.data[i + 3] * ((215 - brightness) / 65))
      }
      ctx.putImageData(pixels, 0, 0)
    }
  }

  useEffect(drawImage, [removeBackground, imageName]) // eslint-disable-line react-hooks/exhaustive-deps

  const canvasPoint = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * CANVAS_WIDTH,
      y: ((event.clientY - bounds.top) / bounds.height) * CANVAS_HEIGHT
    }
  }

  const onDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = canvasPoint(event)
    const ctx = event.currentTarget.getContext('2d')!
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(drawing.current.x, drawing.current.y, 1.6, 0, Math.PI * 2)
    ctx.fill()
    setHasInk(true)
  }
  const onMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!drawing.current) return
    const next = canvasPoint(event)
    const ctx = event.currentTarget.getContext('2d')!
    ctx.strokeStyle = INK
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(drawing.current.x, drawing.current.y)
    ctx.lineTo(next.x, next.y)
    ctx.stroke()
    drawing.current = next
  }
  const onUp = (): void => {
    drawing.current = null
  }

  const currentCanvas = (): HTMLCanvasElement | null =>
    tab === 'draw' ? drawRef.current : tab === 'type' ? typedRef.current : imageRef.current

  const apply = (): void => {
    const canvas = currentCanvas()
    const result = canvas ? trim(canvas) : null
    if (!result) {
      notify('warning', `Add your ${noun} first.`)
      return
    }
    add(result, kind)
    openDialog(false)
  }

  const ready = tab === 'draw' ? hasInk : tab === 'type' ? typed.trim().length > 0 : imageName.length > 0

  return (
    <Dialog open={open} onOpenChange={(_event, data) => openDialog(data.open)}>
      <DialogSurface style={{ maxWidth: '600px' }}>
        <DialogBody>
          <DialogTitle>{kind === 'initials' ? 'Create your initials' : 'Create your signature'}</DialogTitle>
          <DialogContent>
            <TabList selectedValue={tab} onTabSelect={(_event, data) => setTab(data.value as SignatureTab)}>
              <Tab value="draw">Draw</Tab>
              <Tab value="type">Type</Tab>
              <Tab value="image">Image</Tab>
            </TabList>

            <div style={{ display: tab === 'draw' ? 'block' : 'none' }}>
              <canvas
                ref={drawRef}
                className={styles.pad}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                aria-label={`Draw your ${noun} here`}
              />
              <div className={styles.row}>
                <Text size={200}>Draw with your mouse, pen or finger.</Text>
                <Button size="small" onClick={reset}>
                  Clear
                </Button>
              </div>
            </div>

            <div style={{ display: tab === 'type' ? 'block' : 'none' }}>
              <div className={styles.row}>
                <Input
                  value={typed}
                  placeholder={`Type your ${kind === 'initials' ? 'initials' : 'name'}`}
                  aria-label={`Type your ${kind === 'initials' ? 'initials' : 'name'}`}
                  onChange={(_event, data) => setTyped(data.value)}
                  style={{ flex: 1 }}
                />
              </div>
              <div className={styles.row}>
                {FONTS.map((name) => (
                  <Button
                    key={name}
                    size="small"
                    appearance={font === name ? 'primary' : 'secondary'}
                    className={styles.fontChoice}
                    style={{ fontFamily: `"${name}", cursive` }}
                    onClick={() => setFont(name)}
                  >
                    {typed || 'Signature'}
                  </Button>
                ))}
              </div>
              <canvas ref={typedRef} className={styles.pad} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} aria-label="Preview" />
            </div>

            <div style={{ display: tab === 'image' ? 'block' : 'none' }}>
              <div className={styles.row}>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={kind === 'initials' ? 'Initials image' : 'Signature image'}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    const url = URL.createObjectURL(file)
                    const image = new Image()
                    image.onload = () => {
                      imageSource.current = image
                      setImageName(file.name)
                      drawImage()
                      URL.revokeObjectURL(url)
                    }
                    image.onerror = () => {
                      URL.revokeObjectURL(url)
                      notify('error', 'Couldn’t read that image. Try a PNG, JPEG or WebP file.')
                    }
                    image.src = url
                  }}
                />
                <Checkbox
                  label="Make the white background transparent"
                  checked={removeBackground}
                  onChange={(_event, data) => setRemoveBackground(data.checked === true)}
                />
              </div>
              <canvas ref={imageRef} className={styles.pad} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} aria-label="Image preview" />
            </div>
            <Text size={200} style={{ display: 'block', marginTop: tokens.spacingVerticalS, color: tokens.colorNeutralForeground3 }}>
              Your {noun} is stored on this computer only. It’s an image, not a certified digital signature.
            </Text>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => openDialog(false)}>
              Cancel
            </Button>
            <Button appearance="primary" disabled={!ready} onClick={apply}>
              {kind === 'initials' ? 'Use initials' : 'Use signature'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
