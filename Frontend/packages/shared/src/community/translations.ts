import type { Lang } from '../i18n/translations'
import { COMMUNITY_RULES } from './data'
import type { Community } from './types'

// Kinyarwanda and French for the built-in Safe Space groups and rules (data.ts holds the English).
// To be checked by native speakers before launch.

type GroupText = Pick<Community, 'name' | 'tagline' | 'description'>

const GROUPS: Record<Exclude<Lang, 'en'>, Record<string, GroupText>> = {
  rw: {
    'expecting-parents': {
      name: 'Urubyiruko rutegereje umwana',
      tagline: 'Gutwita, kwitegura kubyara n’ibikurikiraho',
      description:
        'Ahantu h’urubyiruko rutwite cyangwa rufite uwo bakundana utwite. Vuga uko wiyumva, ubaze ibijyanye no kwisuzumisha utwite, kandi ubone inkunga y’abandi babinyuzemo.',
    },
    'young-mothers-fathers': {
      name: 'Ababyeyi bakiri bato',
      tagline: 'Kurera ukiri muto, ishuri, akazi, umuryango nawe ubwawe',
      description:
        'Ku bamama n’abapapa bakiri bato. Muganire ku guhuza kurera n’ishuri cyangwa akazi, kurerera hamwe, uko umuryango wabyakiriye no kwiyitaho.',
    },
    'parenting-childcare': {
      name: 'Kurera no kwita ku bana',
      tagline: 'Kugaburira, gusinzira, inkingo n’ibibazo bya buri munsi',
      description:
        'Inkunga ifatika mu kurera uruhinja cyangwa umwana muto: konsa, gusinzira, inkingo, imikurire no kubona umurera.',
    },
    'living-with-hiv': {
      name: 'Urubyiruko rubana na virusi itera SIDA',
      tagline: 'Imiti, kubibwira abandi, imibanire no kubaho neza',
      description:
        'Itsinda ry’ibanga, ritarangwamo akato, ry’urubyiruko rubana na virusi itera SIDA. Muganire ku miti, kubibwira abandi (cyangwa kutabibwira), imibanire n’inzozi z’ejo hazaza.',
    },
    'gbv-survivors': {
      name: 'Abarokotse n’umutekano',
      tagline: 'Ku barokotse ihohoterwa n’abashaka umutekano',
      description:
        'Ahantu harinzwe h’abantu bahuye n’ihohoterwa rishingiye ku gitsina, iry’umubiri cyangwa iry’amarangamutima, cyangwa batumva bafite umutekano. Hano urizerwa. Buri butumwa bubanza gusuzumwa n’umujyanama wahuguwe.',
    },
    'menstrual-reproductive': {
      name: 'Imihango n’ubuzima bw’imyororokere',
      tagline: 'Imihango, ububabare, ibikoresho n’ibibazo ku mubiri',
      description:
        'Muganire mu bwisanzure ku mihango, kuribwa mu nda, cotex n’ibikombe by’imihango, imihango idahoraho n’ibindi bibazo by’ubuzima bw’imyororokere, nta pfunwe.',
    },
    'relationships-wellbeing': {
      name: 'Imibanire n’imibereho myiza',
      tagline: 'Urukundo, ubucuti, umunaniro no kumererwa neza',
      description:
        'Muganire ku mibanire, gutandukana, igitutu, umunaniro no kwita ku buzima bwo mu mutwe. Abayobora itsinda bashobora kuguhuza n’umujyanama.',
    },
  },
  fr: {
    'expecting-parents': {
      name: 'Jeunes futurs parents',
      tagline: 'La grossesse, la préparation à la naissance et la suite',
      description:
        'Un espace pour les jeunes enceintes ou dont la ou le partenaire est enceinte. Partage ce que tu ressens, pose tes questions sur les visites prénatales et reçois le soutien de celles et ceux qui sont passés par là.',
    },
    'young-mothers-fathers': {
      name: 'Jeunes mères et jeunes pères',
      tagline: 'Être parent jeune : école, travail, famille et toi',
      description:
        'Pour les jeunes mamans et papas. Parle de l’équilibre entre parentalité et école ou travail, de la coparentalité, des réactions de la famille et de prendre soin de toi.',
    },
    'parenting-childcare': {
      name: 'Parentalité et garde d’enfants',
      tagline: 'Alimentation, sommeil, vaccins et questions du quotidien',
      description:
        'Un soutien pratique pour élever un bébé ou un jeune enfant : allaitement, sommeil, vaccins, développement et trouver un mode de garde.',
    },
    'living-with-hiv': {
      name: 'Jeunes vivant avec le VIH',
      tagline: 'Traitement, annonce, relations et bien vivre',
      description:
        'Un groupe privé et sans stigmatisation pour les jeunes vivant avec le VIH. Parle du traitement, d’en parler (ou non), des relations et de tes rêves pour l’avenir.',
    },
    'gbv-survivors': {
      name: 'Survivant·es et sécurité',
      tagline: 'Pour les survivant·es de violences et toute personne qui cherche la sécurité',
      description:
        'Un espace protégé pour les personnes ayant vécu des violences sexuelles, physiques ou psychologiques, ou qui ne se sentent pas en sécurité. Ici, on te croit. Chaque message est d’abord vérifié par un·e conseiller·e formé·e.',
    },
    'menstrual-reproductive': {
      name: 'Règles et santé reproductive',
      tagline: 'Règles, douleurs, protections et questions sur le corps',
      description:
        'Parle librement des règles, des crampes, des serviettes et des coupes, des cycles irréguliers et d’autres questions de santé reproductive, sans honte.',
    },
    'relationships-wellbeing': {
      name: 'Relations et bien-être',
      tagline: 'Amour, amitié, stress et se sentir bien',
      description:
        'Parle des relations, des ruptures, de la pression, du stress et de ta santé mentale. Les modérateurs peuvent te mettre en contact avec un·e conseiller·e.',
    },
  },
}

const RULES: Record<Exclude<Lang, 'en'>, { title: string; text: string }[]> = {
  rw: [
    { title: 'Guma utazwi', text: 'Ntusangize amazina yawe yose, nimero ya telefoni, ishuri, aho utuye cyangwa amafoto yatuma umenyekana, wowe cyangwa undi muntu.' },
    {
      title: 'Gira ineza, nta guca urubanza',
      text: 'Nta gutukana, gukoza isoni cyangwa gucira abantu urubanza kubera amahitamo yabo, kubana na virusi itera SIDA, gutwita, uwo bari we cyangwa ibyo banyuzemo.',
    },
    { title: 'Nta guhohotera', text: 'Nta iterabwoba, ubutumwa bushingiye ku mibonano mpuzabitsina, cyangwa gusaba abantu guhura cyangwa kuganira mu ibanga.' },
    { title: 'Sangiza ubunararibonye, si imiti', text: 'Inkunga y’urungano si inama za muganga. Ku miti cyangwa gusuzumwa, jya ku mukozi w’ubuzima.' },
    { title: 'Ibivugiwe hano bigumira hano', text: 'Ntufotore cyangwa ngo usubiremo inkuru z’abandi hanze y’itsinda.' },
    { title: 'Menyesha uri mu kaga', text: 'Niba ubutumwa bukuteye impungenge, bumenyeshe. Abayobozi bahuguwe bashobora kumugeraho no kumuhuza n’ubufasha.' },
  ],
  fr: [
    { title: 'Reste anonyme', text: 'Ne partage pas ton nom complet, ton numéro, ton école, ton adresse ni des photos qui pourraient t’identifier, toi ou quelqu’un d’autre.' },
    {
      title: 'Sois bienveillant·e, sans jugement',
      text: 'Pas d’insultes, de honte ni de jugement sur les choix, le statut VIH, la grossesse, l’identité ou le vécu des autres.',
    },
    { title: 'Pas de harcèlement', text: 'Pas de menaces, de messages sexuels, ni de demandes de rencontre ou de discussion privée.' },
    { title: 'Partage ton vécu, pas des prescriptions', text: 'Le soutien entre pairs n’est pas un avis médical. Pour un médicament ou un diagnostic, consulte un·e soignant·e.' },
    { title: 'Ce qui se dit ici reste ici', text: 'Ne fais pas de captures d’écran et ne répète pas les histoires des autres en dehors du groupe.' },
    { title: 'Signale toute personne en danger', text: 'Si un message t’inquiète, signale-le. Des modérateurs formés peuvent contacter la personne et l’orienter vers de l’aide.' },
  ],
}

/** A built-in group in the reader's language (English and unknown groups stay as they are). */
export function localizeCommunity(community: Community, lang: Lang): Community {
  const text = lang === 'en' ? undefined : GROUPS[lang][community.id]
  return text ? { ...community, ...text } : community
}

/** The community rules in the reader's language. */
export function localizedRules(lang: Lang): { title: string; text: string }[] {
  return lang === 'en' ? COMMUNITY_RULES : RULES[lang]
}
