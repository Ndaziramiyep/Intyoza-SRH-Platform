import type { CourseSummary } from '@intyoza/shared/learn/courses/types'
import learningCover from '../../../assets/hero/youth-learning.webp'
import periodsCover from '../../../assets/community/menstrual-reproductive.webp'
import choicesCover from '../../../assets/features/learn.webp'
import pregnancyCover from '../../../assets/community/expecting-parents.webp'
import relationshipsCover from '../../../assets/community/relationships-wellbeing.webp'
import supportCover from '../../../assets/features/services.webp'
import wellbeingCover from '../../../assets/hero/friends-talking.webp'

const CATEGORY_COVERS: Record<string, string> = {
  'puberty-periods': periodsCover,
  contraception: choicesCover,
  pregnancy: pregnancyCover,
  'sti-hiv': choicesCover,
  'consent-relationships': relationshipsCover,
  feelings: wellbeingCover,
  safety: supportCover,
}

const COURSE_COVERS: Record<string, string> = {
  'your-first-period': periodsCover,
  'puberty-changes-girls': wellbeingCover,
  'puberty-changes-boys': learningCover,
  'what-family-planning-is': choicesCover,
  'choosing-a-method': supportCover,
}

/** Prefer uploaded art unless data saving is active; every course still gets a bundled cover. */
export function courseCover(course: Pick<CourseSummary, 'cover' | 'categoryId' | 'slug'>, useUploaded = true) {
  return (useUploaded && course.cover) || COURSE_COVERS[course.slug] || CATEGORY_COVERS[course.categoryId] || learningCover
}
