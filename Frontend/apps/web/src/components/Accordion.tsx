import { useId, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export type AccordionItem = { question: ReactNode; answer: ReactNode }

/** FAQ list: one item open at a time, smooth open and close, plus/minus on the right. */
export function Accordion({ items, defaultOpen = 0 }: { items: AccordionItem[]; defaultOpen?: number | null }) {
  const [open, setOpen] = useState<number | null>(defaultOpen)
  const base = useId()

  return (
    <ul className="grid gap-3">
      {items.map((item, i) => {
        const expanded = open === i
        const buttonId = `${base}-q${i}`
        const panelId = `${base}-a${i}`
        return (
          <li
            key={i}
            className={`rounded-[20px] border bg-surface transition-[border-color,box-shadow] duration-300 ${
              expanded ? 'border-[color-mix(in_srgb,var(--brand)_45%,var(--border))] shadow-[var(--shadow-soft)]' : 'border-line'
            }`}
          >
            <h3 className="m-0 text-base">
              <button
                id={buttonId}
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setOpen(expanded ? null : i)}
                className="flex w-full items-center justify-between gap-4 rounded-[20px] px-6 py-5 text-left font-display text-[1.05rem] font-semibold text-fg max-sm:px-5"
              >
                {item.question}
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-full transition-colors duration-300 ${
                    expanded ? 'bg-brand text-on-brand' : 'bg-brand-soft text-brand'
                  }`}
                  aria-hidden="true"
                >
                  <Icon name={expanded ? 'close' : 'plus'} size={16} className="accordion-icon" />
                </span>
              </button>
            </h3>
            <div id={panelId} role="region" aria-labelledby={buttonId} className="accordion-panel" data-open={expanded} inert={!expanded}>
              <div>
                <p className="m-0 px-6 pb-6 text-[1rem] leading-[1.7] text-muted max-sm:px-5">{item.answer}</p>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
