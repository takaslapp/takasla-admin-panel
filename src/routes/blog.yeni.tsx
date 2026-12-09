import { createFileRoute } from "@tanstack/react-router";
import { BlogEditorPage } from "@/components/blog/blog-editor-page";

export const Route = createFileRoute("/blog/yeni")({ component: () => <BlogEditorPage /> });
