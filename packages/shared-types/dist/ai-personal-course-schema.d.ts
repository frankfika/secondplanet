import { z } from 'zod';
export declare const LearningPreferencesSchema: z.ZodObject<{
    explanationStyle: z.ZodDefault<z.ZodEnum<["balanced", "simple", "technical", "practical"]>>;
    depth: z.ZodDefault<z.ZodEnum<["introductory", "standard", "deep"]>>;
    goalType: z.ZodDefault<z.ZodEnum<["quick_understanding", "systematic", "project", "exam"]>>;
    language: z.ZodDefault<z.ZodEnum<["zh-CN", "en"]>>;
    includeMath: z.ZodDefault<z.ZodBoolean>;
    includeCode: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    explanationStyle: "balanced" | "simple" | "technical" | "practical";
    depth: "introductory" | "standard" | "deep";
    goalType: "quick_understanding" | "systematic" | "project" | "exam";
    language: "zh-CN" | "en";
    includeMath: boolean;
    includeCode: boolean;
}, {
    explanationStyle?: "balanced" | "simple" | "technical" | "practical" | undefined;
    depth?: "introductory" | "standard" | "deep" | undefined;
    goalType?: "quick_understanding" | "systematic" | "project" | "exam" | undefined;
    language?: "zh-CN" | "en" | undefined;
    includeMath?: boolean | undefined;
    includeCode?: boolean | undefined;
}>;
export declare const EditableCoursePlanSchema: z.ZodEffects<z.ZodObject<{
    title: z.ZodString;
    description: z.ZodString;
    learningOutcome: z.ZodString;
    level: z.ZodEnum<["Beginner", "Intermediate", "Advanced", "Expert"]>;
    estimatedMinutes: z.ZodNumber;
    prerequisites: z.ZodArray<z.ZodString, "many">;
    concepts: z.ZodArray<z.ZodObject<{
        key: z.ZodString;
        title: z.ZodString;
        description: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        key: string;
        title: string;
        description: string;
    }, {
        key: string;
        title: string;
        description: string;
    }>, "many">;
    chapters: z.ZodArray<z.ZodObject<{
        tempKey: z.ZodString;
        title: z.ZodString;
        objective: z.ZodString;
        lessons: z.ZodArray<z.ZodObject<{
            tempKey: z.ZodString;
            title: z.ZodString;
            objective: z.ZodString;
            conceptKeys: z.ZodArray<z.ZodString, "many">;
            estimatedMinutes: z.ZodNumber;
            isHidden: z.ZodDefault<z.ZodBoolean>;
        }, "strip", z.ZodTypeAny, {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden: boolean;
        }, {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden?: boolean | undefined;
        }>, "many">;
    }, "strip", z.ZodTypeAny, {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden: boolean;
        }[];
    }, {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden?: boolean | undefined;
        }[];
    }>, "many">;
    planVersion: z.ZodNumber;
    preferences: z.ZodObject<{
        explanationStyle: z.ZodDefault<z.ZodEnum<["balanced", "simple", "technical", "practical"]>>;
        depth: z.ZodDefault<z.ZodEnum<["introductory", "standard", "deep"]>>;
        goalType: z.ZodDefault<z.ZodEnum<["quick_understanding", "systematic", "project", "exam"]>>;
        language: z.ZodDefault<z.ZodEnum<["zh-CN", "en"]>>;
        includeMath: z.ZodDefault<z.ZodBoolean>;
        includeCode: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        explanationStyle: "balanced" | "simple" | "technical" | "practical";
        depth: "introductory" | "standard" | "deep";
        goalType: "quick_understanding" | "systematic" | "project" | "exam";
        language: "zh-CN" | "en";
        includeMath: boolean;
        includeCode: boolean;
    }, {
        explanationStyle?: "balanced" | "simple" | "technical" | "practical" | undefined;
        depth?: "introductory" | "standard" | "deep" | undefined;
        goalType?: "quick_understanding" | "systematic" | "project" | "exam" | undefined;
        language?: "zh-CN" | "en" | undefined;
        includeMath?: boolean | undefined;
        includeCode?: boolean | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    title: string;
    description: string;
    estimatedMinutes: number;
    learningOutcome: string;
    level: "Beginner" | "Intermediate" | "Advanced" | "Expert";
    prerequisites: string[];
    concepts: {
        key: string;
        title: string;
        description: string;
    }[];
    chapters: {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden: boolean;
        }[];
    }[];
    planVersion: number;
    preferences: {
        explanationStyle: "balanced" | "simple" | "technical" | "practical";
        depth: "introductory" | "standard" | "deep";
        goalType: "quick_understanding" | "systematic" | "project" | "exam";
        language: "zh-CN" | "en";
        includeMath: boolean;
        includeCode: boolean;
    };
}, {
    title: string;
    description: string;
    estimatedMinutes: number;
    learningOutcome: string;
    level: "Beginner" | "Intermediate" | "Advanced" | "Expert";
    prerequisites: string[];
    concepts: {
        key: string;
        title: string;
        description: string;
    }[];
    chapters: {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden?: boolean | undefined;
        }[];
    }[];
    planVersion: number;
    preferences: {
        explanationStyle?: "balanced" | "simple" | "technical" | "practical" | undefined;
        depth?: "introductory" | "standard" | "deep" | undefined;
        goalType?: "quick_understanding" | "systematic" | "project" | "exam" | undefined;
        language?: "zh-CN" | "en" | undefined;
        includeMath?: boolean | undefined;
        includeCode?: boolean | undefined;
    };
}>, {
    title: string;
    description: string;
    estimatedMinutes: number;
    learningOutcome: string;
    level: "Beginner" | "Intermediate" | "Advanced" | "Expert";
    prerequisites: string[];
    concepts: {
        key: string;
        title: string;
        description: string;
    }[];
    chapters: {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden: boolean;
        }[];
    }[];
    planVersion: number;
    preferences: {
        explanationStyle: "balanced" | "simple" | "technical" | "practical";
        depth: "introductory" | "standard" | "deep";
        goalType: "quick_understanding" | "systematic" | "project" | "exam";
        language: "zh-CN" | "en";
        includeMath: boolean;
        includeCode: boolean;
    };
}, {
    title: string;
    description: string;
    estimatedMinutes: number;
    learningOutcome: string;
    level: "Beginner" | "Intermediate" | "Advanced" | "Expert";
    prerequisites: string[];
    concepts: {
        key: string;
        title: string;
        description: string;
    }[];
    chapters: {
        title: string;
        tempKey: string;
        objective: string;
        lessons: {
            title: string;
            tempKey: string;
            objective: string;
            conceptKeys: string[];
            estimatedMinutes: number;
            isHidden?: boolean | undefined;
        }[];
    }[];
    planVersion: number;
    preferences: {
        explanationStyle?: "balanced" | "simple" | "technical" | "practical" | undefined;
        depth?: "introductory" | "standard" | "deep" | undefined;
        goalType?: "quick_understanding" | "systematic" | "project" | "exam" | undefined;
        language?: "zh-CN" | "en" | undefined;
        includeMath?: boolean | undefined;
        includeCode?: boolean | undefined;
    };
}>;
export type EditableCoursePlan = z.infer<typeof EditableCoursePlanSchema>;
//# sourceMappingURL=ai-personal-course-schema.d.ts.map