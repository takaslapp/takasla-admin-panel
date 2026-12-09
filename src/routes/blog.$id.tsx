import { createFileRoute } from "@tanstack/react-router";
import { BlogEditorPage } from "@/components/blog/blog-editor-page";

function EditBlogPost() {
  const { id } = Route.useParams();
  return <BlogEditorPage key={id} id={id} />;
}

export const Route = createFileRoute("/blog/$id")({ component: EditBlogPost });
