// Seeds the 7 starting Learning Hub categories (EN / RW / FR).
// Safe to run again: creates what is missing and never overwrites names an admin has edited.
// Run: npm run db:seed
//
// The Kinyarwanda and French names are drafts: the translator should check them in the admin screens.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CATEGORIES = [
  {
    slug: 'periods-puberty',
    icon: 'droplet',
    names: {
      EN: ['Periods & puberty', 'Your period and how your body changes as you grow.'],
      RW: ["Imihango, ubwangavu n'ubugimbi", "Imihango n'uko umubiri uhinduka uko ukura."],
      FR: ['Règles et puberté', 'Les règles et les changements du corps pendant la croissance.'],
    },
  },
  {
    slug: 'contraception-choices',
    icon: 'pill',
    names: {
      EN: ['Contraception & choices', 'Family planning methods and how to choose one.'],
      RW: ["Kuboneza urubyaro n'amahitamo", "Uburyo bwo kuboneza urubyaro n'uko wahitamo."],
      FR: ['Contraception et choix', 'Les méthodes de planification familiale et comment choisir.'],
    },
  },
  {
    slug: 'pregnancy-after-birth',
    icon: 'baby',
    names: {
      EN: ['Pregnancy & after birth', 'How pregnancy happens, what to do next, and care after birth.'],
      RW: ['Gutwita no nyuma yo kubyara', 'Uko gutwita bibaho, icyo wakora, no kwiyitaho nyuma yo kubyara.'],
      FR: ["Grossesse et après l'accouchement", "Comment survient une grossesse, que faire, et les soins après l'accouchement."],
    },
  },
  {
    slug: 'stis-hiv',
    icon: 'shield',
    names: {
      EN: ['STIs & HIV', 'How STIs and HIV spread, testing, treatment, PrEP and PEP.'],
      RW: ['Indwara zandurira mu mibonano mpuzabitsina na VIH', 'Uko zandura, kwipimisha, kwivuza, PrEP na PEP.'],
      FR: ['IST et VIH', 'Transmission des IST et du VIH, dépistage, traitement, PrEP et PEP.'],
    },
  },
  {
    slug: 'consent-relationships',
    icon: 'handshake',
    names: {
      EN: ['Consent & relationships', 'Consent, healthy relationships and saying no to pressure.'],
      RW: ["Kwemeranya n'imibanire", "Kwemeranya, imibanire myiza no kwanga igitutu."],
      FR: ['Consentement et relations', 'Le consentement, les relations saines et dire non à la pression.'],
    },
  },
  {
    slug: 'feelings-mental-health',
    icon: 'heart',
    names: {
      EN: ['Feelings & mental health', 'Stress, sadness and where to find support.'],
      RW: ["Amarangamutima n'ubuzima bwo mu mutwe", "Umunaniro, agahinda n'aho wabona ubufasha."],
      FR: ['Émotions et santé mentale', 'Le stress, la tristesse et où trouver du soutien.'],
    },
  },
  {
    slug: 'safety-getting-help',
    icon: 'life-buoy',
    names: {
      EN: ['Safety & getting help', 'Violence and abuse, help numbers and Isange One Stop Centres.'],
      RW: ['Umutekano no kubona ubufasha', "Ihohoterwa, nimero z'ubufasha na Isange One Stop Centre."],
      FR: ["Sécurité et obtenir de l'aide", "Violences et abus, numéros d'aide et centres Isange."],
    },
  },
];

async function main() {
  for (const [index, { slug, icon, names }] of CATEGORIES.entries()) {
    const category = await prisma.category.upsert({
      where: { slug },
      // Existing category: only fill the icon if it has none; keep its order and names.
      update: {},
      create: { slug, icon, order: index, nameEn: names.EN[0], nameRw: names.RW[0] },
    });
    if (!category.icon) await prisma.category.update({ where: { id: category.id }, data: { icon } });

    const existing = await prisma.categoryTranslation.findMany({
      where: { categoryId: category.id },
      select: { language: true },
    });
    const have = new Set(existing.map((t) => t.language));
    const missing = Object.entries(names).filter(([language]) => !have.has(language));
    if (missing.length) {
      await prisma.categoryTranslation.createMany({
        data: missing.map(([language, [name, description]]) => ({ categoryId: category.id, language, name, description })),
      });
    }
    console.log(`${slug}: ${missing.length ? `added ${missing.map(([l]) => l).join(', ')}` : 'already complete'}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
