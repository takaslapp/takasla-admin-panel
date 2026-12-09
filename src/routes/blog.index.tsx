import { createFileRoute } from "@tanstack/react-router";
import { BlogListPage } from "@/components/blog/blog-list-page";

export const Route = createFileRoute("/blog/")({ component: BlogListPage });
