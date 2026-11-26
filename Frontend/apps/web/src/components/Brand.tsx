import { Link } from 'react-router-dom'
import logoDark from '../assets/logo-dark.png'
import logo from '../assets/logo.png'
import { useLanguage } from '../i18n/context'

const logoClass = 'h-9 w-auto sm:h-10'

export function Brand({ monochrome = true }: { monochrome?: boolean }) {
  const { t } = useLanguage()
  return (
    <Link to="/" aria-label={t('brand.home')} className="inline-flex shrink-0 items-center">
      {monochrome ? (
        <span
          aria-hidden="true"
          className="brand-token-logo block h-9 w-[155px] sm:h-10 sm:w-[172px]"
          style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }}
        />
      ) : (
        <>
          <img src={logo} width={861} height={200} alt="" className={`${logoClass} dark:hidden`} />
          <img src={logoDark} width={861} height={200} alt="" className={`${logoClass} hidden dark:block`} />
        </>
      )}
    </Link>
  )
}
