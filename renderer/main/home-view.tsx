import { SplitView } from "@glaze/core/components";
import { TopicsSidebar } from "./topics-sidebar";
import { TopicDetail } from "./topic-detail";
import { PathDetail } from "./path-detail";
import { JobDetail } from "./job-detail";
import { TopicsHub } from "./topics-hub";
import { PathsHub } from "./paths-hub";
import { JobsHub } from "./jobs-hub";
import { ExplainChat } from "./explain-chat";
import { BlogPostsHub } from "./blog-posts-hub";
import { VideosHub } from "./videos-hub";
import { ArchivedHub } from "./archived-hub";
import { useParams, useLocation } from "@tanstack/react-router";
import React from "react";
import { recordRecentItem } from "../lib/use-recent-items";

export function HomeView() {
  // topicId/lessonId/postId, pathId, and jobId from URL params (undefined on "/")
  const params = useParams({ strict: false }) as {
    topicId?: string;
    lessonId?: string;
    postId?: string;
    pathId?: string;
    jobId?: string;
  };
  const { pathname } = useLocation();

  // Record recently opened topics / learning paths for the Home "Recent" list.
  // Lesson/blog-post routes still count as opening their parent topic.
  React.useEffect(() => {
    if (params.pathId) {
      recordRecentItem({ kind: "path", id: params.pathId, at: Date.now() });
    } else if (params.topicId) {
      recordRecentItem({ kind: "topic", id: params.topicId, at: Date.now() });
    }
  }, [params.pathId, params.topicId]);

  return (
    <SplitView
      storageKey="course-notes-main"
      sidebar={<TopicsSidebar />}
      sidebarSize={{ default: 240, min: 180, max: 340 }}
    >
      {params.pathId ? (
        <PathDetail pathId={params.pathId} />
      ) : params.jobId ? (
        <JobDetail jobId={params.jobId} />
      ) : pathname === "/paths" ? (
        <PathsHub />
      ) : pathname === "/jobs" ? (
        <JobsHub />
      ) : pathname === "/explain" ? (
        <ExplainChat />
      ) : pathname === "/blog-posts" ? (
        <BlogPostsHub />
      ) : pathname === "/videos" ? (
        <VideosHub />
      ) : pathname === "/archived" ? (
        <ArchivedHub />
      ) : pathname === "/topics" ? (
        <TopicsHub />
      ) : (
        <TopicDetail
          topicId={params.topicId}
          selectedLessonId={params.lessonId}
          selectedBlogPostId={params.postId}
          notesOpen={pathname.endsWith("/notes")}
        />
      )}
    </SplitView>
  );
}
