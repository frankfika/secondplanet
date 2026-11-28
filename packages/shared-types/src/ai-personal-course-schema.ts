import { z } from 'zod';

/**
 * 学习偏好 (preferences) 的**唯一事实源**。
 *
 * 之前这个概念散在 3 处 (API class-validator DTO / zod schema / service 硬编码默认值),
 * 值恰好一致但改一处即漂移。现在:
 *   - 枚举取值 + 默认值只在这里定义一次
 *   - API 的 class-validator DTO 复用 LEARNING_* 常量 + DEFAULT_LEARNING_PREFERENCES
 *   - API 的 service 用 DEFAULT_LEARNING_PREFERENCES 兜底, 不再硬编码第三份
 */
export const LEARNING_EXPLANATION_STYLES = ['balanced', 'simple', 'technical', 'practical'] as const;
export const LEARNING_DEPTHS = ['introductory', 'standard', 'deep'] as const;
export const LEARNING_GOAL_TYPES = ['quick_understanding', 'systematic', 'project', 'exam'] as const;
export const LEARNING_LANGUAGES = ['zh-CN', 'en'] as const;

/** preferences 缺省值 (与下面 zod schema 的 .default() 同源) */
export const DEFAULT_LEARNING_PREFERENCES = {
  explanationStyle: 'balanced',
  depth: 'standard',
  goalType: 'systematic',
  language: 'zh-CN',
  includeMath: true,
  includeCode: true,
} as const;

export type ExplanationStyle = (typeof LEARNING_EXPLANATION_STYLES)[number];
export type LearningDepth = (typeof LEARNING_DEPTHS)[number];
export type LearningGoalType = (typeof LEARNING_GOAL_TYPES)[number];
export type LearningLanguage = (typeof LEARNING_LANGUAGES)[number];

export const LearningPreferencesSchema = z.object({
  explanationStyle: z.enum(LEARNING_EXPLANATION_STYLES).default(DEFAULT_LEARNING_PREFERENCES.explanationStyle),
  depth: z.enum(LEARNING_DEPTHS).default(DEFAULT_LEARNING_PREFERENCES.depth),
  goalType: z.enum(LEARNING_GOAL_TYPES).default(DEFAULT_LEARNING_PREFERENCES.goalType),
  language: z.enum(LEARNING_LANGUAGES).default(DEFAULT_LEARNING_PREFERENCES.language),
  includeMath: z.boolean().default(DEFAULT_LEARNING_PREFERENCES.includeMath),
  includeCode: z.boolean().default(DEFAULT_LEARNING_PREFERENCES.includeCode),
});

const CoursePlanConceptSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{2,50}$/),
  title: z.string().min(1).max(80),
  description: z.string().max(300),
});

const CoursePlanLessonSchema = z.object({
  tempKey: z.string().min(1).max(100),
  title: z.string().min(2).max(100),
  objective: z.string().min(5).max(300),
  conceptKeys: z.array(z.string()).min(1).max(8),
  estimatedMinutes: z.number().int().min(3).max(120),
  isHidden: z.boolean().default(false),
});

const CoursePlanChapterSchema = z.object({
  tempKey: z.string().min(1).max(100),
  title: z.string().min(2).max(100),
  objective: z.string().min(5).max(300),
  lessons: z.array(CoursePlanLessonSchema).min(1).max(6),
});

export const EditableCoursePlanSchema = z.object({
  title: z.string().min(4).max(80),
  description: z.string().min(20).max(500),
  learningOutcome: z.string().min(10).max(500),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
  estimatedMinutes: z.number().int().min(20).max(2400),
  prerequisites: z.array(z.string().max(100)).max(8),
  concepts: z.array(CoursePlanConceptSchema).min(3).max(40),
  chapters: z.array(CoursePlanChapterSchema).min(3).max(6),
  planVersion: z.number().int().min(1),
  preferences: LearningPreferencesSchema,
}).superRefine((plan, context) => {
  const conceptKeys = new Set(plan.concepts.map((concept) => concept.key));
  if (conceptKeys.size !== plan.concepts.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['concepts'], message: '概念键不能重复' });
  }
  const tempKeys = new Set<string>();
  let lessonCount = 0;
  let visibleLessonCount = 0;
  plan.chapters.forEach((chapter, chapterIndex) => {
    if (tempKeys.has(chapter.tempKey)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'tempKey'], message: '章节和课时标识不能重复' });
    }
    tempKeys.add(chapter.tempKey);
    chapter.lessons.forEach((lesson, lessonIndex) => {
      lessonCount += 1;
      if (!lesson.isHidden) visibleLessonCount += 1;
      if (tempKeys.has(lesson.tempKey)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'lessons', lessonIndex, 'tempKey'], message: '章节和课时标识不能重复' });
      }
      tempKeys.add(lesson.tempKey);
      lesson.conceptKeys.forEach((key, conceptIndex) => {
        if (!conceptKeys.has(key)) {
          context.addIssue({ code: z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'lessons', lessonIndex, 'conceptKeys', conceptIndex], message: `未知概念：${key}` });
        }
      });
    });
  });
  if (lessonCount > 24) context.addIssue({ code: z.ZodIssueCode.custom, path: ['chapters'], message: '一门课程最多包含 24 个课时' });
  if (visibleLessonCount === 0) context.addIssue({ code: z.ZodIssueCode.custom, path: ['chapters'], message: '请至少保留一个可见课时' });
});

export type EditableCoursePlan = z.infer<typeof EditableCoursePlanSchema>;
