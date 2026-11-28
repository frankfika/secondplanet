"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EditableCoursePlanSchema = exports.LearningPreferencesSchema = exports.DEFAULT_LEARNING_PREFERENCES = exports.LEARNING_LANGUAGES = exports.LEARNING_GOAL_TYPES = exports.LEARNING_DEPTHS = exports.LEARNING_EXPLANATION_STYLES = void 0;
const zod_1 = require("zod");
/**
 * 学习偏好 (preferences) 的**唯一事实源**。
 *
 * 之前这个概念散在 3 处 (API class-validator DTO / zod schema / service 硬编码默认值),
 * 值恰好一致但改一处即漂移。现在:
 *   - 枚举取值 + 默认值只在这里定义一次
 *   - API 的 class-validator DTO 复用 LEARNING_* 常量 + DEFAULT_LEARNING_PREFERENCES
 *   - API 的 service 用 DEFAULT_LEARNING_PREFERENCES 兜底, 不再硬编码第三份
 */
exports.LEARNING_EXPLANATION_STYLES = ['balanced', 'simple', 'technical', 'practical'];
exports.LEARNING_DEPTHS = ['introductory', 'standard', 'deep'];
exports.LEARNING_GOAL_TYPES = ['quick_understanding', 'systematic', 'project', 'exam'];
exports.LEARNING_LANGUAGES = ['zh-CN', 'en'];
/** preferences 缺省值 (与下面 zod schema 的 .default() 同源) */
exports.DEFAULT_LEARNING_PREFERENCES = {
    explanationStyle: 'balanced',
    depth: 'standard',
    goalType: 'systematic',
    language: 'zh-CN',
    includeMath: true,
    includeCode: true,
};
exports.LearningPreferencesSchema = zod_1.z.object({
    explanationStyle: zod_1.z.enum(exports.LEARNING_EXPLANATION_STYLES).default(exports.DEFAULT_LEARNING_PREFERENCES.explanationStyle),
    depth: zod_1.z.enum(exports.LEARNING_DEPTHS).default(exports.DEFAULT_LEARNING_PREFERENCES.depth),
    goalType: zod_1.z.enum(exports.LEARNING_GOAL_TYPES).default(exports.DEFAULT_LEARNING_PREFERENCES.goalType),
    language: zod_1.z.enum(exports.LEARNING_LANGUAGES).default(exports.DEFAULT_LEARNING_PREFERENCES.language),
    includeMath: zod_1.z.boolean().default(exports.DEFAULT_LEARNING_PREFERENCES.includeMath),
    includeCode: zod_1.z.boolean().default(exports.DEFAULT_LEARNING_PREFERENCES.includeCode),
});
const CoursePlanConceptSchema = zod_1.z.object({
    key: zod_1.z.string().regex(/^[a-z0-9-]{2,50}$/),
    title: zod_1.z.string().min(1).max(80),
    description: zod_1.z.string().max(300),
});
const CoursePlanLessonSchema = zod_1.z.object({
    tempKey: zod_1.z.string().min(1).max(100),
    title: zod_1.z.string().min(2).max(100),
    objective: zod_1.z.string().min(5).max(300),
    conceptKeys: zod_1.z.array(zod_1.z.string()).min(1).max(8),
    estimatedMinutes: zod_1.z.number().int().min(3).max(120),
    isHidden: zod_1.z.boolean().default(false),
});
const CoursePlanChapterSchema = zod_1.z.object({
    tempKey: zod_1.z.string().min(1).max(100),
    title: zod_1.z.string().min(2).max(100),
    objective: zod_1.z.string().min(5).max(300),
    lessons: zod_1.z.array(CoursePlanLessonSchema).min(1).max(6),
});
exports.EditableCoursePlanSchema = zod_1.z.object({
    title: zod_1.z.string().min(4).max(80),
    description: zod_1.z.string().min(20).max(500),
    learningOutcome: zod_1.z.string().min(10).max(500),
    level: zod_1.z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
    estimatedMinutes: zod_1.z.number().int().min(20).max(2400),
    prerequisites: zod_1.z.array(zod_1.z.string().max(100)).max(8),
    concepts: zod_1.z.array(CoursePlanConceptSchema).min(3).max(40),
    chapters: zod_1.z.array(CoursePlanChapterSchema).min(3).max(6),
    planVersion: zod_1.z.number().int().min(1),
    preferences: exports.LearningPreferencesSchema,
}).superRefine((plan, context) => {
    const conceptKeys = new Set(plan.concepts.map((concept) => concept.key));
    if (conceptKeys.size !== plan.concepts.length) {
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['concepts'], message: '概念键不能重复' });
    }
    const tempKeys = new Set();
    let lessonCount = 0;
    let visibleLessonCount = 0;
    plan.chapters.forEach((chapter, chapterIndex) => {
        if (tempKeys.has(chapter.tempKey)) {
            context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'tempKey'], message: '章节和课时标识不能重复' });
        }
        tempKeys.add(chapter.tempKey);
        chapter.lessons.forEach((lesson, lessonIndex) => {
            lessonCount += 1;
            if (!lesson.isHidden)
                visibleLessonCount += 1;
            if (tempKeys.has(lesson.tempKey)) {
                context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'lessons', lessonIndex, 'tempKey'], message: '章节和课时标识不能重复' });
            }
            tempKeys.add(lesson.tempKey);
            lesson.conceptKeys.forEach((key, conceptIndex) => {
                if (!conceptKeys.has(key)) {
                    context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['chapters', chapterIndex, 'lessons', lessonIndex, 'conceptKeys', conceptIndex], message: `未知概念：${key}` });
                }
            });
        });
    });
    if (lessonCount > 24)
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['chapters'], message: '一门课程最多包含 24 个课时' });
    if (visibleLessonCount === 0)
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['chapters'], message: '请至少保留一个可见课时' });
});
