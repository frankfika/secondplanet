import { describe, expect, it } from 'vitest';
import { mapAiCourseError } from './aiCourseErrors';

describe('mapAiCourseError', () => {
  it('turns CONTENT_RESTRICTED into an editable-goal recovery with feedback', () => {
    const result = mapAiCourseError({ response: { status: 422, data: { code: 'CONTENT_RESTRICTED' } } });
    expect(result.message).toContain('修改');
    expect(result.feedbackHref).toContain('/enterprise');
  });

  it('keeps retry metadata for rate limits', () => {
    expect(mapAiCourseError({ response: { status: 429, data: { retryAfter: 12 } } })).toMatchObject({ retryAfterSeconds: 12 });
  });
});
