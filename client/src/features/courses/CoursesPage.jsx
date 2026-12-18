import axios from "axios";
import { BookOpen, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { useDebounce } from "@/hooks/useDebounce";
import { extractApiError } from "@/services/api";
import { CourseCard } from "./CourseCard";
import { fetchCourses } from "./courses.api";

const LEVELS = ["beginner", "intermediate", "advanced"];

export function CoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get("search") || "";

  const [courses, setCourses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedLevel, setSelectedLevel] = useState("");
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  if (urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    setSearchInput(urlSearch);
  }

  const debouncedSearch = useDebounce(searchInput, 250);

  useEffect(() => {
    const controller = new AbortController();

    const params = {};
    if (selectedCategory) params.category = selectedCategory;
    if (selectedLevel) params.level = selectedLevel;
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

    fetchCourses(params, controller.signal)
      .then((payload) => {
        setCourses(payload.data?.courses || []);
        if (Array.isArray(payload.data?.categories)) {
          setCategories(payload.data.categories);
        }
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return;
        }
        setError(extractApiError(err, "Unable to load course catalogue").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedCategory, selectedLevel, debouncedSearch]);

  function handleCategoryChange(nextCategory) {
    setLoading(true);
    setSelectedCategory(nextCategory);
  }

  function handleLevelChange(nextLevel) {
    setLoading(true);
    setSelectedLevel(nextLevel);
  }

  function handleClearFilters() {
    setLoading(true);
    setSelectedCategory("");
    setSelectedLevel("");
    setSearchInput("");
    if (searchParams.has("search")) {
      setSearchParams({}, { replace: true });
    }
  }

  const hasFilters = Boolean(selectedCategory || selectedLevel || searchInput.trim());

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Curriculum Catalogue"
        title="Courses"
        icon={BookOpen}
        description="Structured engineering modules with resume playback, downloadable lessons, and guided discussions."
        actions={
          !loading ? (
            <Badge variant="neutral">
              {courses.length} {courses.length === 1 ? "course" : "courses"} available
            </Badge>
          ) : null
        }
      />

      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setLoading(true);
                setSearchInput(e.target.value);
              }}
              placeholder="Search courses by title, topic, or instructor..."
              aria-label="Search courses"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950/80 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-400"
            />
          </div>

          <select
            value={selectedLevel}
            onChange={(e) => handleLevelChange(e.target.value)}
            aria-label="Filter by level"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm capitalize text-slate-700 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950/80 dark:text-slate-200 dark:focus:border-indigo-400"
          >
            <option value="">All levels</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>

          {hasFilters ? (
            <Button variant="secondary" size="sm" onClick={handleClearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCategoryChange("")}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition ${
              selectedCategory === ""
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            All Categories
          </button>
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => handleCategoryChange(category)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition ${
                selectedCategory === category
                  ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                  : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </Card>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <Card className="flex min-h-[240px] items-center justify-center">
          <Spinner label="Loading courses..." />
        </Card>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses matched your filters"
          description="Try clearing your search query or choosing a different category or skill level."
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                Reset filters
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <CourseCard key={course._id} course={course} />
          ))}
        </div>
      )}
    </section>
  );
}
