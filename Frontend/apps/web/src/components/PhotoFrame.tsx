/**
 * A decorated photo: rounded, with a soft blurred glow of the same picture behind it and a light
 * translucent forest-green overlay. Purely decorative, so it has no alt text.
 */
export function PhotoFrame({ src, ratio = '4 / 5', focus = '50% 50%', className = '' }: { src: string; ratio?: string; focus?: string; className?: string }) {
  return (
    <div className={`photo-frame ${className}`} style={{ aspectRatio: ratio }}>
      <img src={src} alt="" aria-hidden="true" loading="lazy" decoding="async" className="photo-frame-glow" />
      <img src={src} alt="" loading="lazy" decoding="async" className="photo-frame-img" style={{ objectPosition: focus }} />
      <span className="photo-frame-shade" aria-hidden="true" />
    </div>
  )
}
