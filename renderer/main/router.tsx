import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { RootView } from "./root-view";
import { HomeView } from "./home-view";
import { QueryClient } from "@tanstack/react-query";
import { Button, Text } from "@glaze/core/components";

/** Shown when a screen fails to render: what went wrong, and a way back. (Glaze's own view offers its agent instead.) */
function ErrorView({ error }: { error: unknown }) {
  return (
    <div className="flex flex-col items-center justify-center h-screen gap-2 p-8 text-center">
      <div className="drag-region fixed top-0 left-0 right-0 h-13" />
      <Text as="h1" variant="heading1">
        Something went wrong
      </Text>
      <Text color="secondary" className="max-w-[80vw] whitespace-pre-wrap">
        {error instanceof Error ? error.message : String(error)}
      </Text>
      <Button variant="filled" className="mt-4" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </div>
  );
}

const rootRoute = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  component: RootView,
  errorComponent: ErrorView,
  notFoundComponent: () => {
    return (
      <div className="flex flex-col items-center justify-center h-screen">
        <div className="drag-region fixed top-0 left-0 right-0 h-13" />
        <p className="text-secondary">Route not found</p>
      </div>
    );
  },
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomeView,
  staticData: {
    title: "Course Notes",
  },
});

const topicsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/topics",
  component: HomeView,
  staticData: {
    title: "Topics",
  },
});

const topicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/topic/$topicId",
  component: HomeView,
  staticData: {
    title: "Topic",
  },
});

const lessonRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/topic/$topicId/lesson/$lessonId",
  component: HomeView,
  staticData: {
    title: "Lesson",
  },
});

const lessonNotesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/topic/$topicId/lesson/$lessonId/notes",
  component: HomeView,
  staticData: {
    title: "Lesson Notes",
  },
});

const blogPostRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/topic/$topicId/blogpost/$postId",
  component: HomeView,
  staticData: {
    title: "Blog Post",
  },
});

const pathsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/paths",
  component: HomeView,
  staticData: {
    title: "Learning Paths",
  },
});

const pathRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/path/$pathId",
  component: HomeView,
  staticData: {
    title: "Learning Path",
  },
});

const jobsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/jobs",
  component: HomeView,
  staticData: {
    title: "Job Board",
  },
});

const jobRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId",
  component: HomeView,
  staticData: {
    title: "Job Posting",
  },
});

const jobPlanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply",
  component: HomeView,
  staticData: {
    title: "Apply",
  },
});

const jobReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply/report",
  component: HomeView,
  staticData: {
    title: "Report",
  },
});

const jobBulletsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply/bullets",
  component: HomeView,
  staticData: {
    title: "Improve Your Bullets",
  },
});

const jobLetterRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply/letter",
  component: HomeView,
  staticData: {
    title: "Write Your Cover Letter",
  },
});

const jobOutreachRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply/outreach",
  component: HomeView,
  staticData: {
    title: "Outreach",
  },
});

const jobQuestionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/apply/questions",
  component: HomeView,
  staticData: {
    title: "Fill the Gaps",
  },
});

const jobDraftsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/job/$jobId/drafts",
  component: HomeView,
  validateSearch: (search: Record<string, unknown>): { tab?: "cv" | "coverLetter" } =>
    search.tab === "cv" || search.tab === "coverLetter" ? { tab: search.tab } : {},
  staticData: {
    title: "Drafts",
  },
});

const explainRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/explain",
  component: HomeView,
  validateSearch: (search: Record<string, unknown>): { chat?: string } =>
    typeof search.chat === "string" ? { chat: search.chat } : {},
  staticData: {
    title: "Explain",
  },
});

const blogPostsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/blog-posts",
  component: HomeView,
  staticData: {
    title: "Blog Posts",
  },
});

const videosIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/videos",
  component: HomeView,
  staticData: {
    title: "Videos",
  },
});

const archivedIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/archived",
  component: HomeView,
  staticData: {
    title: "Archived",
  },
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  topicsIndexRoute,
  topicRoute,
  lessonRoute,
  lessonNotesRoute,
  blogPostRoute,
  pathsIndexRoute,
  pathRoute,
  jobsIndexRoute,
  jobRoute,
  jobPlanRoute,
  jobReportRoute,
  jobBulletsRoute,
  jobLetterRoute,
  jobOutreachRoute,
  jobQuestionsRoute,
  jobDraftsRoute,
  explainRoute,
  blogPostsIndexRoute,
  videosIndexRoute,
  archivedIndexRoute,
]);

const queryClient = new QueryClient();

const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  context: {
    queryClient,
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    title?: string;
    component?: unknown;
  }
}

export { router, queryClient };
