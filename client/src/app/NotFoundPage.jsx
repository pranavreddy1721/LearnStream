import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/common/Badge";
import { Card } from "@/components/common/Card";

export function NotFoundPage() {
  return (
    <section className="ls-enter mx-auto max-w-lg py-12">
      <Card className="space-y-4 p-8 text-center">
        <Badge variant="primary" className="mx-auto">
          404 Not Found
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          We couldn&apos;t find that page
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The route you requested does not exist or may have moved.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </Card>
    </section>
  );
}
