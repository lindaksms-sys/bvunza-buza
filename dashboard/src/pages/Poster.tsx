import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { QRCodeCanvas } from 'qrcode.react'
import { fetchPublicBusiness, WHATSAPP_LINE, type PublicBusiness } from '../lib/public'
import { Button, Loading } from '../components/ui'

export function Poster() {
  const { slug = '' } = useParams()
  const [business, setBusiness] = useState<PublicBusiness | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchPublicBusiness(slug)
      .then(setBusiness)
      .catch((e: Error) => setError(e.message))
  }, [slug])

  useEffect(() => {
    document.title = business ? `${business.name} QR poster` : 'Bvunza Buza poster'
  }, [business])

  if (error) return <p className="p-6 text-red">The poster couldn’t load: {error}</p>
  if (business === undefined) return <Loading label="Preparing the poster" full />
  if (business === null) return <p className="p-6">We can’t find that business.</p>

  const chatUrl = `${location.origin}/chat/${business.slug}`
  const keyword = business.whatsapp_keyword ?? business.slug.toUpperCase()

  return (
    <div className="min-h-screen bg-sand print:bg-white py-6 print:py-0">
      <style>{`@page { size: A4 portrait; margin: 0; } @media print { .no-print { display: none !important; } }`}</style>
      <div className="no-print mx-auto max-w-[210mm] mb-4 flex justify-between items-center px-2">
        <p className="text-ink-soft text-sm">A4 portrait. Print without margins for the best fit.</p>
        <Button variant="primary" onClick={() => window.print()}>
          Print
        </Button>
      </div>

      <div
        className="mx-auto bg-cream text-ink flex flex-col overflow-hidden print:shadow-none shadow-xl"
        style={{ width: '210mm', height: '297mm' }}
      >
        <div className="bg-clay text-paper px-[14mm] pt-[10mm] pb-[8mm]">
          <p className="text-[6mm] font-semibold opacity-90">Bvunza Buza · Ask us anything</p>
          <h1 className="text-[14mm] leading-[1.05] font-extrabold mt-[2mm]">{business.name}</h1>
          {business.address && <p className="text-[5mm] mt-[3mm] opacity-90">{business.address}</p>}
        </div>

        <div className="flex-1 min-h-0 px-[14mm] py-[7mm] flex flex-col items-center text-center">
          <p className="text-[9mm] leading-[1.15] font-bold max-w-[160mm]">
            Scan to order or book in Shona, Ndebele or English
          </p>
          <div className="mt-[6mm] rounded-[6mm] bg-paper border-[1.5mm] border-green p-[5mm]">
            {/* Drawn at high resolution and scaled by CSS, so no module is lost to pixel snapping on screen or in print. */}
            <QRCodeCanvas
              value={chatUrl}
              size={1024}
              level="M"
              bgColor="#FFFBF3"
              fgColor="#1F4D3A"
              marginSize={1}
              style={{ width: '78mm', height: '78mm', display: 'block' }}
            />
          </div>
          <p className="mt-[4mm] text-[4.5mm] text-ink-soft">{chatUrl.replace(/^https?:\/\//, '')}</p>

          <div className="mt-[6mm] grid grid-cols-3 gap-[4mm] w-full max-w-[170mm] text-[4.5mm]">
            <div className="rounded-[4mm] bg-paper border border-line p-[4mm]">
              <p className="font-bold">Ndiratidzei menu</p>
              <p className="text-ink-soft">Shona</p>
            </div>
            <div className="rounded-[4mm] bg-paper border border-line p-[4mm]">
              <p className="font-bold">Ngicela imenyu</p>
              <p className="text-ink-soft">Ndebele</p>
            </div>
            <div className="rounded-[4mm] bg-paper border border-line p-[4mm]">
              <p className="font-bold">Show me the menu</p>
              <p className="text-ink-soft">English</p>
            </div>
          </div>
        </div>

        <div className="bg-green text-paper px-[14mm] py-[7mm]">
          <p className="text-[6mm] font-bold">Prefer WhatsApp?</p>
          <p className="text-[5.5mm] mt-[2mm] leading-snug">
            WhatsApp <span className="font-extrabold tabular-nums">{WHATSAPP_LINE}</span> and start your message with{' '}
            <span className="font-extrabold">{keyword}</span>
          </p>
          {business.opening_hours && <p className="text-[4.5mm] mt-[4mm] opacity-90">Open: {business.opening_hours}</p>}
          <p className="text-[3.5mm] mt-[3mm] opacity-75">Powered by Bvunza Buza on CAIMEX. Please don’t share ID numbers, card numbers or PINs in chat.</p>
        </div>
      </div>
    </div>
  )
}
