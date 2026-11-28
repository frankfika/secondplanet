"use strict";
// ==================== Common Types ====================
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOTIFICATION_TYPES = exports.DEFAULT_LEARNING_PREFERENCES = exports.LEARNING_LANGUAGES = exports.LEARNING_GOAL_TYPES = exports.LEARNING_DEPTHS = exports.LEARNING_EXPLANATION_STYLES = exports.LearningPreferencesSchema = exports.EditableCoursePlanSchema = void 0;
__exportStar(require("./ai-personal-courses"), exports);
// Keep runtime schemas as explicit exports. Vite's CommonJS interop cannot
// reliably discover names that TypeScript emits through __exportStar.
var ai_personal_course_schema_1 = require("./ai-personal-course-schema");
Object.defineProperty(exports, "EditableCoursePlanSchema", { enumerable: true, get: function () { return ai_personal_course_schema_1.EditableCoursePlanSchema; } });
Object.defineProperty(exports, "LearningPreferencesSchema", { enumerable: true, get: function () { return ai_personal_course_schema_1.LearningPreferencesSchema; } });
// 学习偏好枚举 + 缺省值 —— 唯一事实源 (API DTO / service 都从这里取)
var ai_personal_course_schema_2 = require("./ai-personal-course-schema");
Object.defineProperty(exports, "LEARNING_EXPLANATION_STYLES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_EXPLANATION_STYLES; } });
Object.defineProperty(exports, "LEARNING_DEPTHS", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_DEPTHS; } });
Object.defineProperty(exports, "LEARNING_GOAL_TYPES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_GOAL_TYPES; } });
Object.defineProperty(exports, "LEARNING_LANGUAGES", { enumerable: true, get: function () { return ai_personal_course_schema_2.LEARNING_LANGUAGES; } });
Object.defineProperty(exports, "DEFAULT_LEARNING_PREFERENCES", { enumerable: true, get: function () { return ai_personal_course_schema_2.DEFAULT_LEARNING_PREFERENCES; } });
// 通知类型 —— 唯一事实源 (API 与 web 共用)
var notifications_1 = require("./notifications");
Object.defineProperty(exports, "NOTIFICATION_TYPES", { enumerable: true, get: function () { return notifications_1.NOTIFICATION_TYPES; } });
