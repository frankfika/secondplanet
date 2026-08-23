import { PlatformLearningContainer } from './PlatformLearningContainer';
import { Navigate, useParams } from 'react-router-dom';

/** Canonical route wrapper. DashboardPage remains the legacy workspace pending a behavior-neutral extraction. */
export function PlatformLearningPage() {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId: string }>();
  if (!courseId || !lessonId) return <Navigate to="/dashboard/learning" replace />;
  return <PlatformLearningContainer courseId={courseId} lessonId={lessonId} />;
}
