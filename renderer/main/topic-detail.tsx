import React from "react";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  Button,
  Text,
  Separator,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@glaze/core/components";

import {
  PlusIcon,
  MoreHorizontalIcon,
  LayersIcon,
  FileTextIcon,
  LinkIcon,
  CalendarIcon,
  PlayIcon,
  RotateCcwIcon,
  SparklesIcon,
  GraduationCapIcon,
  NewspaperIcon,
  ChevronDownIcon,
  LibraryIcon,
  ChevronLeftIcon,
} from "lucide-react";
import { useTopic, useReorderChapters, useArchiveTopic } from "../lib/use-courses";
import { useDragReorder } from "../lib/use-drag-reorder";
import { findSnippet, findSnippetInFields } from "../lib/search-snippet";
import { ChapterSection } from "./chapter-section";
import { LooseLessonsSection } from "./loose-lessons-section";
import { CoursesSection } from "./courses-section";
import { BlogPostsSection } from "./blog-posts-section";
import { TopicPathsSection } from "./topic-paths-section";
import { SkillsSummarySection } from "./skills-summary-section";
import { HubListRow } from "./hub-list-row";
import { LessonPane } from "./lesson-pane";
import { LessonNotesPane } from "./lesson-notes-pane";
import { BlogPostPane } from "./blog-post-pane";
import { HomeWelcome } from "./home-welcome";
import { EditTopicDialog } from "./edit-topic-dialog";
import { DeleteTopicDialog } from "./delete-topic-dialog";
import { AddChapterDialog } from "./add-chapter-dialog";
import { AddLessonDialog } from "./add-lesson-dialog";
import { AddCourseDialog } from "./add-course-dialog";
import { InBackground, useLaunchDialog } from "../lib/background-dialogs";
import { ImportCoursesDialog } from "./import-courses-dialog";
import { revealAndScrollTo } from "../lib/use-collapsed-courses";
import { AddBlogPostDialog } from "./add-blog-post-dialog";
import { ImportPlanDialog } from "./import-plan-dialog";
import { SummarizeTopicDialog } from "./summarize-topic-dialog";
import { GenerateVideoButton } from "./video-explainer-dialog";
import { useNavigate } from "@tanstack/react-router";

interface TopicDetailProps {
  topicId?: string;
  selectedLessonId?: string;
  selectedBlogPostId?: string;
  notesOpen?: boolean;
}

export function TopicDetail({
  topicId,
  selectedLessonId,
  selectedBlogPostId,
  notesOpen,
}: TopicDetailProps) {
  const [editTopicOpen, setEditTopicOpen] = React.useState(false);
  const [deleteTopicOpen, setDeleteTopicOpen] = React.useState(false);
  const [addChapterOpen, setAddChapterOpen] = React.useState(false);
  const [addLessonOpen, setAddLessonOpen] = React.useState(false);
  const [addLessonChapterId, setAddLessonChapterId] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [addCourseOpen, setAddCourseOpen] = React.useState(false);
  const launchDialog = useLaunchDialog();
  const courseImport = {
    openFor: (topicId: string) =>
      launchDialog({
        id: `import-courses-${topicId}`,
        title: "Import courses",
        render: (p) => <ImportCoursesDialog topicId={topicId} {...p} />,
      }),
  };
  const [addBlogPostOpen, setAddBlogPostOpen] = React.useState(false);
  const [summarizeOpen, setSummarizeOpen] = React.useState(false);
  const [searchValue, setSearchValue] = React.useState("");

  const navigate = useNavigate();
  const { data: tree, isLoading } = useTopic(topicId ?? "");
  const reorderChapters = useReorderChapters(topicId ?? "");
  const archiveTopic = useArchiveTopic();
  const chapterDrag = useDragReorder(
    tree ? tree.chapters.filter((c) => c.courseId === null).map((c) => c.id) : [],
    (orderedIds) => void reorderChapters.mutateAsync(orderedIds),
  );

  React.useEffect(() => {
    if (!tree) return;
    if (selectedLessonId && !tree.lessons.some((l) => l.id === selectedLessonId)) {
      void navigate({ to: "/topic/$topicId", params: { topicId: tree.topic.id } });
    }
  }, [tree, selectedLessonId, navigate]);

  React.useEffect(() => {
    if (!tree) return;
    if (selectedBlogPostId && !tree.blogPosts.some((p) => p.id === selectedBlogPostId)) {
      void navigate({ to: "/topic/$topicId", params: { topicId: tree.topic.id } });
    }
  }, [tree, selectedBlogPostId, navigate]);

  if (!topicId) {
    return <HomeWelcome />;
  }

  if (isLoading || !tree) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-13 shrink-0" />
        <div className="flex flex-col gap-3 px-5 py-4">
          <div className="h-7 w-48 rounded-control bg-well animate-pulse" />
          <div className="h-4 w-96 rounded-control bg-well animate-pulse" />
          <div className="h-4 w-72 rounded-control bg-well animate-pulse" />
        </div>
      </div>
    );
  }

  const { topic, chapters, lessons, courses, blogPosts } = tree;

  // Compute overall progress
  const totalLessons = lessons.length;
  const completedLessons = lessons.filter((l) => l.completed).length;
  const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  function openAddLesson(chapterId: string | null) {
    setAddLessonChapterId(chapterId);
    setAddLessonOpen(true);
  }

  function handleSelectLesson(lessonId: string) {
    void navigate({
      to: "/topic/$topicId/lesson/$lessonId",
      params: { topicId: topic.id, lessonId },
    });
  }

  function handleDeselectLesson() {
    void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } });
  }

  function handleOpenNotes() {
    if (!selectedLessonId) return;
    void navigate({
      to: "/topic/$topicId/lesson/$lessonId/notes",
      params: { topicId: topic.id, lessonId: selectedLessonId },
    });
  }

  function handleCloseNotes() {
    if (!selectedLessonId) return;
    void navigate({
      to: "/topic/$topicId/lesson/$lessonId",
      params: { topicId: topic.id, lessonId: selectedLessonId },
    });
  }

  function handleSelectBlogPost(postId: string) {
    void navigate({
      to: "/topic/$topicId/blogpost/$postId",
      params: { topicId: topic.id, postId },
    });
  }

  function handleDeselectBlogPost() {
    void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } });
  }

  function handleArchiveTopic() {
    archiveTopic.mutate(topic.id, {
      onSuccess: () => void navigate({ to: "/" }),
    });
  }

  function handleSelectSearchLesson(lessonId: string) {
    setSearchValue("");
    handleSelectLesson(lessonId);
  }

  function handleSelectSearchBlogPost(postId: string) {
    setSearchValue("");
    handleSelectBlogPost(postId);
  }

  function handleJumpTo(elementId: string) {
    setSearchValue("");
    requestAnimationFrame(() => revealAndScrollTo(elementId));
  }

  // Chapters/lessons owned by a course render nested inside that course's card instead of here.
  const topLevelChapters = chapters.filter((c) => c.courseId === null);
  const looseLessons = lessons.filter((l) => l.chapterId === null && l.courseId === null);

  const searchQuery = searchValue.trim().toLowerCase();
  const searchResults = React.useMemo(() => {
    if (!searchQuery) return [];
    const results: Array<{
      key: string;
      icon: React.ReactNode;
      title: string;
      subtitle: string;
      onClick: () => void;
    }> = [];

    for (const course of courses) {
      const nameHit = course.name.toLowerCase().includes(searchQuery);
      const hit = nameHit
        ? "Course"
        : findSnippetInFields(searchQuery, [
            ["Notes", course.notes],
            ["Provider", course.provider],
          ]);
      if (hit) {
        results.push({
          key: `course-result-${course.id}`,
          icon: <GraduationCapIcon className="size-4 text-tertiary" />,
          title: course.name,
          subtitle: hit,
          onClick: () => handleJumpTo(`course-${course.id}`),
        });
      }
    }
    for (const chapter of chapters) {
      const nameHit = chapter.name.toLowerCase().includes(searchQuery);
      const hit = nameHit ? "Chapter" : findSnippet(searchQuery, "Notes", chapter.notes);
      if (hit) {
        results.push({
          key: `chapter-result-${chapter.id}`,
          icon: <LayersIcon className="size-4 text-tertiary" />,
          title: chapter.name,
          subtitle: hit,
          onClick: () => handleJumpTo(`chapter-${chapter.id}`),
        });
      }
    }
    for (const lesson of lessons) {
      const nameHit = lesson.name.toLowerCase().includes(searchQuery);
      const bodyHit = nameHit
        ? null
        : findSnippetInFields(searchQuery, [
            ["Notes", lesson.notes],
            [lesson.type === "markdown" ? "Content" : "Link", lesson.content],
            ["Tags", lesson.tags.join(" ")],
          ]);
      if (nameHit || bodyHit) {
        const course = lesson.courseId ? courses.find((c) => c.id === lesson.courseId) : null;
        const chapter = lesson.chapterId ? chapters.find((c) => c.id === lesson.chapterId) : null;
        results.push({
          key: `lesson-result-${lesson.id}`,
          icon:
            lesson.type === "markdown" ? (
              <FileTextIcon className="size-4 text-tertiary" />
            ) : (
              <LinkIcon className="size-4 text-tertiary" />
            ),
          title: lesson.name,
          subtitle:
            bodyHit ??
            (course ? `Course: ${course.name}` : chapter ? `Chapter: ${chapter.name}` : "Note"),
          onClick: () => handleSelectSearchLesson(lesson.id),
        });
      }
    }
    for (const post of blogPosts) {
      const nameHit = post.title.toLowerCase().includes(searchQuery);
      const hit = nameHit
        ? "Blog Post"
        : findSnippetInFields(searchQuery, [
            ["Content", post.content],
            ["Categories", post.categories],
          ]);
      if (hit) {
        results.push({
          key: `blogpost-result-${post.id}`,
          icon: <NewspaperIcon className="size-4 text-tertiary" />,
          title: post.title,
          subtitle: hit,
          onClick: () => handleSelectSearchBlogPost(post.id),
        });
      }
    }
    return results;
  }, [searchQuery, courses, chapters, lessons, blogPosts]);

  const orderedLessons = [
    ...chapters.flatMap((chapter) => lessons.filter((l) => l.chapterId === chapter.id)),
    ...lessons.filter((l) => l.chapterId === null && l.courseId !== null),
    ...looseLessons,
  ];
  const nextLesson = orderedLessons.find((l) => !l.completed) ?? orderedLessons[0] ?? null;
  const createdLabel = new Date(topic.createdAt).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });

  // A selected blog post takes over the whole window (with its own back button) instead of
  // splitting the window into a topic list panel + a blog post panel.
  if (selectedBlogPostId) {
    return (
      <div className="h-full flex flex-col">
        <BlogPostPane
          postId={selectedBlogPostId}
          topicId={topic.id}
          onClose={handleDeselectBlogPost}
        />
      </div>
    );
  }

  return (
    <div className="h-full flex">
      {/* Main content */}
      <div className="flex-1 min-w-0 h-full flex flex-col">
        <ScrollArea
          className="h-full"
          toolbar={
            <Toolbar>
              <ToolbarContent>
                <Button
                  variant="glass"
                  size="large"
                  iconOnly
                  aria-label="Back to Topics"
                  title="Back to Topics"
                  onClick={() => void navigate({ to: "/topics" })}
                >
                  <ChevronLeftIcon className="size-4.5" />
                </Button>
                <ToolbarTitle>{topic.name}</ToolbarTitle>
              </ToolbarContent>
              <ToolbarActions>
                <ToolbarSearchButton value={searchValue} onChange={setSearchValue} size="large" />
                <GenerateVideoButton entityType="topic" entityId={topic.id} />
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Topic options"
                    className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 p-0 w-9 h-9 rounded-pill"
                  >
                    <MoreHorizontalIcon className="size-4.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem icon="pencil" onSelect={() => setEditTopicOpen(true)}>
                      Edit Topic
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="sparkles" onSelect={() => setSummarizeOpen(true)}>
                      Summarize Skills
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="archivebox" onSelect={handleArchiveTopic}>
                      Archive Topic
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon="trash"
                      color="red"
                      onSelect={() => setDeleteTopicOpen(true)}
                    >
                      Delete Topic
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Import chapters and lessons"
                  onClick={() => setImportOpen(true)}
                >
                  <SparklesIcon className="size-4.5" />
                  Import
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Add content"
                    className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                  >
                    <PlusIcon className="size-4.5" />
                    Add
                    <ChevronDownIcon className="size-3.5 text-secondary" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem icon="doc.text" onSelect={() => openAddLesson(null)}>
                      Add Lesson
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="square.stack" onSelect={() => setAddChapterOpen(true)}>
                      Add Chapter
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="book.closed" onSelect={() => setAddCourseOpen(true)}>
                      Add Course
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon="books.vertical"
                      onSelect={() => courseImport.openFor(topic.id)}
                    >
                      Import Courses from Page…
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="newspaper" onSelect={() => setAddBlogPostOpen(true)}>
                      Add Blog Post
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ToolbarActions>
            </Toolbar>
          }
        >
          <div className="px-5 py-4 flex flex-col gap-1">
            {/* Hero */}
            <div className="flex flex-col items-center text-center gap-3 pt-4 pb-7">
              <Text as="h1" variant="heading1" align="center">
                {topic.name}
              </Text>

              <div className="flex items-center gap-4 flex-wrap justify-center">
                {courses.length > 0 && (
                  <StatItem
                    icon={<GraduationCapIcon className="size-3.5" />}
                    label={`${courses.length} ${courses.length === 1 ? "course" : "courses"}`}
                  />
                )}
                {chapters.length > 0 && (
                  <StatItem
                    icon={<LayersIcon className="size-3.5" />}
                    label={`${chapters.length} ${chapters.length === 1 ? "chapter" : "chapters"}`}
                  />
                )}
                {blogPosts.length > 0 && (
                  <StatItem
                    icon={<NewspaperIcon className="size-3.5" />}
                    label={`${blogPosts.length} ${blogPosts.length === 1 ? "post" : "posts"}`}
                  />
                )}
                <StatItem
                  icon={<FileTextIcon className="size-3.5" />}
                  label={`${totalLessons} ${totalLessons === 1 ? "lesson" : "lessons"}`}
                />
                <StatItem icon={<CalendarIcon className="size-3.5" />} label={createdLabel} />
              </div>

              {topic.description && (
                <Text color="secondary" align="center" className="max-w-lg">
                  {topic.description}
                </Text>
              )}

              {nextLesson && (
                <Button
                  variant="accent"
                  size="large"
                  onClick={() => handleSelectLesson(nextLesson.id)}
                  className="mt-1"
                >
                  {completedLessons === 0 ? (
                    <PlayIcon className="size-4.5" />
                  ) : (
                    <RotateCcwIcon className="size-4.5" />
                  )}
                  {completedLessons === 0
                    ? "Start Course"
                    : progressPct === 100
                      ? "Review Course"
                      : "Resume Course"}
                </Button>
              )}

              {totalLessons > 0 && (
                <Text variant="small-strong" color={progressPct === 100 ? "green" : "yellow"}>
                  {progressPct}% completed
                </Text>
              )}
            </div>

            {(courses.length > 0 ||
              chapters.length > 0 ||
              looseLessons.length > 0 ||
              blogPosts.length > 0) && <Separator className="mb-4" />}

            {searchQuery ? (
              /* Search results */
              <div className="flex flex-col gap-0.5">
                {searchResults.length === 0 ? (
                  <EmptyState placement="inline">
                    <EmptyStateTitle>No matches for "{searchValue.trim()}"</EmptyStateTitle>
                  </EmptyState>
                ) : (
                  searchResults.map((result) => (
                    <HubListRow
                      key={result.key}
                      icon={result.icon}
                      title={result.title}
                      subtitle={result.subtitle}
                      onClick={result.onClick}
                    />
                  ))
                )}
              </div>
            ) : (
              <>
                {/* Empty state */}
                {courses.length === 0 &&
                  chapters.length === 0 &&
                  looseLessons.length === 0 &&
                  blogPosts.length === 0 && (
                    <EmptyState placement="inline">
                      <EmptyStateTitle>No lessons yet</EmptyStateTitle>
                      <EmptyStateDescription>
                        Add a course link, chapters to organize your lessons, a lesson directly, or
                        a blog post.
                      </EmptyStateDescription>
                      <EmptyStateActions>
                        <Button variant="filled" size="small" onClick={() => setImportOpen(true)}>
                          <SparklesIcon className="size-4" />
                          Import
                        </Button>
                        <Button
                          variant="filled"
                          size="small"
                          onClick={() => setAddCourseOpen(true)}
                        >
                          <PlusIcon className="size-4" />
                          Add Course
                        </Button>
                        <Button
                          variant="filled"
                          size="small"
                          onClick={() => courseImport.openFor(topic.id)}
                        >
                          <LibraryIcon className="size-4" />
                          Import Courses from Page
                        </Button>
                        <Button
                          variant="filled"
                          size="small"
                          onClick={() => setAddChapterOpen(true)}
                        >
                          <PlusIcon className="size-4" />
                          Add Chapter
                        </Button>
                        <Button variant="filled" size="small" onClick={() => openAddLesson(null)}>
                          <PlusIcon className="size-4" />
                          Add Lesson
                        </Button>
                        <Button
                          variant="filled"
                          size="small"
                          onClick={() => setAddBlogPostOpen(true)}
                        >
                          <PlusIcon className="size-4" />
                          Add Blog Post
                        </Button>
                      </EmptyStateActions>
                    </EmptyState>
                  )}

                {/* Learning paths tagged with this topic */}
                <TopicPathsSection topicId={topic.id} />

                {/* Courses */}
                {courses.length > 0 && (
                  <CoursesSection
                    courses={courses}
                    chapters={chapters}
                    lessons={lessons}
                    topicId={topic.id}
                    selectedLessonId={selectedLessonId}
                    onSelectLesson={handleSelectLesson}
                    onAddCourse={() => setAddCourseOpen(true)}
                  />
                )}

                {/* Chapters (topic-level only — course-owned chapters render inside their CourseCard) */}
                {topLevelChapters.map((chapter, idx) => {
                  const chapterLessons = lessons.filter((l) => l.chapterId === chapter.id);
                  return (
                    <ChapterSection
                      key={chapter.id}
                      chapter={chapter}
                      lessons={chapterLessons}
                      topicId={topic.id}
                      isFirst={idx === 0}
                      isLast={idx === topLevelChapters.length - 1}
                      selectedLessonId={selectedLessonId}
                      onSelectLesson={handleSelectLesson}
                      onAddLesson={() => openAddLesson(chapter.id)}
                      dragHandleProps={chapterDrag.getHandleProps(chapter.id)}
                      dropZoneProps={chapterDrag.getDropZoneProps(chapter.id)}
                      isDragging={chapterDrag.isDragging(chapter.id)}
                      isOver={chapterDrag.isOver(chapter.id)}
                      planContext={{ label: "Topic", name: topic.name }}
                    />
                  );
                })}

                {/* Loose lessons (no chapter) */}
                {looseLessons.length > 0 && (
                  <LooseLessonsSection
                    lessons={looseLessons}
                    topicId={topic.id}
                    selectedLessonId={selectedLessonId}
                    onSelectLesson={handleSelectLesson}
                    onAddLesson={() => openAddLesson(null)}
                  />
                )}

                {/* Blog posts */}
                {blogPosts.length > 0 && (
                  <BlogPostsSection
                    posts={blogPosts}
                    topicId={topic.id}
                    selectedPostId={selectedBlogPostId}
                    onSelectPost={handleSelectBlogPost}
                    onAddPost={() => setAddBlogPostOpen(true)}
                  />
                )}

                {/* Skills summary (generated, persisted, copyable) */}
                {topic.skillsSummary.trim() !== "" && (
                  <SkillsSummarySection
                    summary={topic.skillsSummary}
                    onRegenerate={() => setSummarizeOpen(true)}
                  />
                )}
              </>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Lesson reader pane */}
      {selectedLessonId && (
        <>
          <Separator orientation="vertical" />
          <div className="w-[480px] shrink-0 h-full flex flex-col">
            <LessonPane
              lessonId={selectedLessonId}
              topicId={topic.id}
              onClose={handleDeselectLesson}
              onOpenNotes={handleOpenNotes}
              notesOpen={notesOpen}
            />
          </div>
        </>
      )}

      {/* Lesson notes editor pane */}
      {selectedLessonId && notesOpen && (
        <>
          <Separator orientation="vertical" />
          <div className="w-[420px] shrink-0 h-full flex flex-col">
            <LessonNotesPane
              lessonId={selectedLessonId}
              topicId={topic.id}
              onClose={handleCloseNotes}
            />
          </div>
        </>
      )}

      {/* Dialogs */}
      {editTopicOpen && (
        <EditTopicDialog topic={topic} open={editTopicOpen} onOpenChange={setEditTopicOpen} />
      )}
      {deleteTopicOpen && (
        <DeleteTopicDialog topic={topic} open={deleteTopicOpen} onOpenChange={setDeleteTopicOpen} />
      )}
      {addChapterOpen && (
        <AddChapterDialog
          topicId={topic.id}
          open={addChapterOpen}
          onOpenChange={setAddChapterOpen}
        />
      )}
      {addLessonOpen && (
        <AddLessonDialog
          topicId={topic.id}
          chapters={topLevelChapters}
          defaultChapterId={addLessonChapterId}
          open={addLessonOpen}
          onOpenChange={setAddLessonOpen}
        />
      )}
      <InBackground
        id={`import-plan-topic-${topic.id}`}
        title={`Import into ${topic.name}`}
        open={importOpen}
        onOpenChange={setImportOpen}
      >
        <ImportPlanDialog
          open={false}
          onOpenChange={() => undefined}
          targetTopic={{ id: topic.id, name: topic.name }}
        />
      </InBackground>
      {addCourseOpen && (
        <AddCourseDialog topicId={topic.id} open={addCourseOpen} onOpenChange={setAddCourseOpen} />
      )}
      {addBlogPostOpen && (
        <AddBlogPostDialog
          topicId={topic.id}
          open={addBlogPostOpen}
          onOpenChange={setAddBlogPostOpen}
        />
      )}
      <InBackground
        id={`summarize-topic-${topic.id}`}
        title={`Skills summary · ${topic.name}`}
        open={summarizeOpen}
        onOpenChange={setSummarizeOpen}
      >
        <SummarizeTopicDialog tree={tree} open={false} onOpenChange={() => undefined} />
      </InBackground>
    </div>
  );
}

function StatItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-tertiary">{icon}</span>
      <Text variant="small" color="secondary">
        {label}
      </Text>
    </div>
  );
}
