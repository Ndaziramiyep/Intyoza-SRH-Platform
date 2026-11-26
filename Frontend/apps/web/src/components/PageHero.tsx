import type { ReactNode } from 'react'
import { Spot, type SpotName } from './Illustrations'

/**
 * The top of every inner page: a neutral heading with an eyebrow label, the page
 * title, one line about the page and its illustration. Children (a search box, filters, buttons)
 * sit under the text.
 */
export function PageHero({
  before,
  eyebrow,
  title,
  lede,
  spot,
  children,
  className,
}: {
  /** Shown above the eyebrow, such as a back link. */
  before?: ReactNode
  eyebrow?: string
  title: string
  lede?: string
  spot?: SpotName
  children?: ReactNode
  className?: string
}) {
  return (
    <header className={`page-hero ${className ?? ''}`}>
      <div className="container grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-10 gap-y-6 py-[clamp(32px,5vw,56px)] max-[700px]:grid-cols-1">
        <div className="stagger min-w-0">
          {before && <div className="mb-5">{before}</div>}
          {eyebrow && <p className="eyebrow m-0 mb-3">{eyebrow}</p>}
          <h1 className="m-0 font-display text-[clamp(2.1rem,4.6vw,3.4rem)] leading-[1.05] font-extrabold tracking-[-0.03em]">{title}</h1>
          {lede && <p className="lede mt-4 mb-0 max-w-[56ch]">{lede}</p>}
          {children && <div className="mt-7">{children}</div>}
        </div>
        {spot && (
          <span className="relative grid size-[clamp(120px,14vw,176px)] place-items-center max-[700px]:hidden" aria-hidden="true">
            <span className="float-slow absolute inset-0 rounded-full bg-surface shadow-(--shadow-soft)" />
            <Spot name={spot} className="float-up relative size-[64%]" />
          </span>
        )}
      </div>
    </header>
  )
}
