"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EditableCoursePlanSchema = exports.LearningPreferencesSchema = void 0;
const zod_1 = require("zod");
exports.LearningPreferencesSchema = zod_1.z.object({
    explanationStyle: zod_1.z.enum(['balanced', 'simple', 'technical', 'practical']).default('balanced'),
    depth: zod_1.z.enum(['introductory', 'standard', 'deep']).default('standard'),
    goalType: zod_1.z.enum(['quick_understanding', 'systematic', 'project', 'exam']).default('systematic'),
    language: zod_1.z.enum(['zh-CN', 'en']).default('zh-CN'),
    includeMath: zod_1.z.boolean().default(true),
    includeCode: zod_1.z.boolean().default(true),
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
